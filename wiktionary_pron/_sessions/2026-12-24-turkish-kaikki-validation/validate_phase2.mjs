/**
 * Phase-2 validation: load utils/tr_lexicon.zip the same way the site does
 * (zip -> JSON.parse -> Map), then re-run the 937-word kaikki_sample.json
 * comparison through get_ipa_no_cache("Turkish;Default;Phonemic").
 *
 * Run from wiktionary_pron/:
 *   node _sessions/2026-12-24-turkish-kaikki-validation/validate_phase2.mjs
 */
import "./setup-shim.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
process.chdir(path.join(ROOT, "scripts/tests"));

const initTest = (await import(pathToFileURL(path.join(ROOT, "scripts/tests/init.js")).href)).default;
await initTest();
const { get_ipa_no_cache } = await import(pathToFileURL(path.join(ROOT, "scripts/utils.js")).href);

const lua = global.window.lua;
await lua.doString(`tr = require("tr-pron_wasm")`);
global.window["tr_ipa"] = lua.global.get("tr");

// Minimal single-member zip reader (local file header + deflate raw).
function readSingleZipMember(zipPath, memberName) {
  const buf = readFileSync(zipPath);
  let off = 0;
  while (off + 30 <= buf.length && buf.readUInt32LE(off) === 0x04034b50) {
    const method = buf.readUInt16LE(off + 8);
    const compSize = buf.readUInt32LE(off + 18);
    const nameLen = buf.readUInt16LE(off + 26);
    const extraLen = buf.readUInt16LE(off + 28);
    const name = buf.toString("utf8", off + 30, off + 30 + nameLen);
    const dataStart = off + 30 + nameLen + extraLen;
    const data = buf.subarray(dataStart, dataStart + compSize);
    if (name === memberName) {
      if (method !== 8) throw new Error(`unexpected compression method ${method}`);
      return inflateRawSync(data).toString("utf8");
    }
    off = dataStart + compSize;
  }
  throw new Error(`member ${memberName} not found`);
}

const lexiconJson = readSingleZipMember(path.join(ROOT, "utils/tr_lexicon.zip"), "lexicon.json");
const lexiconData = JSON.parse(lexiconJson); // same as lexicon_loader_worker.js
const lexiconMap = new Map(Object.entries(lexiconData)); // same as loadLexicon()
globalThis.lexicon = { Turkish: lexiconMap }; // lookupInLexicon uses .get()

// kaikki_sample.json kept the raw first sounds[].ipa, which may be [bracketed];
// strip outer /.../ or [...] delimiters before comparing.
const bare = (s) => String(s).trim().replace(/^[/[]|[/\]]$/g, "");
const clean = (s) => bare(s).replace(/[ˈˌ.]/g, "");
const cleanKeepStress = (s) => bare(s).replace(/\./g, "");

const sample = JSON.parse(readFileSync(path.join(HERE, "kaikki_sample.json"), "utf8"));
const rulesOnly = JSON.parse(readFileSync(path.join(HERE, "validation_raw.json"), "utf8"));
const rulesByWord = new Map(rulesOnly.map((r) => [r.word, r]));

const rows = [];
for (const [word, kaikki] of Object.entries(sample)) {
  const cleaned = word.replace(/[^\p{Letter}\p{Mark}-]+/gu, "");
  // Mirror lookupInLexicon's Turkish fold (I->ı, İ->i before lower).
  const folded = cleaned.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
  const dictRecord = lexiconMap.get(cleaned) ?? lexiconMap.get(folded) ?? null;
  let value, status;
  try {
    ({ value, status } = get_ipa_no_cache(word, "Turkish;Default;Phonemic"));
  } catch (e) {
    value = `THROWS: ${e.message}`;
    status = "throws";
  }
  rows.push({
    word,
    kaikki,
    dictRecord,
    ours: value,
    status,
    rulesOnly: rulesByWord.get(word)?.ours ?? null,
  });
}
writeFileSync(path.join(HERE, "validation_phase2.json"), JSON.stringify(rows, null, 1) + "\n");

const found = rows.filter((r) => r.dictRecord !== null);
const missing = rows.filter((r) => r.dictRecord === null);
const firstVariant = (r) => "/" + r.dictRecord.split("/")[1] + "/";
const countExact = (list, fn) => list.filter(fn).length;

const report = {
  sampled: rows.length,
  found: found.length,
  found_pct: +(100 * found.length / rows.length).toFixed(1),
  fallback_rules: missing.length,
  fallback_pct: +(100 * missing.length / rows.length).toFixed(1),
  exact_lexicon_first_vs_kaikki_incl_stress: countExact(found, (r) => cleanKeepStress(firstVariant(r)) === cleanKeepStress(r.kaikki)),
  exact_lexicon_first_vs_kaikki_ignoring_stress: countExact(found, (r) => clean(firstVariant(r)) === clean(r.kaikki)),
  exact_engine_vs_kaikki_incl_stress: countExact(found, (r) => cleanKeepStress(r.ours) === cleanKeepStress(r.kaikki)),
  exact_engine_vs_kaikki_ignoring_stress: countExact(found, (r) => clean(r.ours) === clean(r.kaikki)),
  // Measure from the ENGINE output (r.ours), not the dict record: a
  // diverged engine result must not get credit for a dict variant
  // (PR #16 review). Require success status too.
  exact_engine_vs_kaikki_incl_stress_any_variant: countExact(found, (r) =>
    r.status === "success" &&
    String(r.ours).split(",").some((v) => cleanKeepStress(v) === cleanKeepStress(r.kaikki))
  ),
  exact_engine_vs_kaikki_ignoring_stress_any_variant: countExact(found, (r) =>
    r.status === "success" &&
    String(r.ours).split(",").some((v) => clean(v) === clean(r.kaikki))
  ),
  status_throws: rows.filter((r) => r.status === "throws").length,
  fallback_identical_to_rules_only: countExact(missing, (r) => r.ours === r.rulesOnly),
  found_changed_from_rules_only: countExact(found, (r) => r.ours !== r.rulesOnly),
  lexicon_size: lexiconMap.size,
};
for (const [k, v] of Object.entries(report)) {
  if (typeof v === "number" && k.endsWith("_pct")) continue;
  if (typeof v === "number" && report.found && (k.startsWith("exact_") || k.startsWith("fallback_identical") || k.startsWith("found_changed"))) {
    const base = k.startsWith("fallback_identical") ? missing.length : found.length;
    console.log(`${k}: ${v}/${base} (${(100 * v / base).toFixed(1)}%)`);
  } else {
    console.log(`${k}: ${v}`);
  }
}
report.engine_returned_exact_dictRecord = rows.filter((r) => r.dictRecord !== null && r.ours === r.dictRecord).length;
report.found_multi_variant = found.filter((r) => r.dictRecord.includes(",")).length;
console.log(`engine_returned_exact_dictRecord: ${report.engine_returned_exact_dictRecord}/${report.found}`);
writeFileSync(path.join(HERE, "summary_phase2.json"), JSON.stringify(report, null, 1) + "\n");

// Spot-check: unzip -> lookup semantics (exact, then Turkish fold) for 10 entries.
const spotWords = ["kitap", "ev", "güzel", "dağ", "kâr", "araba", "okul", "İstanbul", "hâl", "günahkâr"];
const spot = spotWords.map((word) => {
  const cleaned = word.replace(/[^\p{Letter}\p{Mark}-]+/gu, "");
  const folded = cleaned.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
  const key = lexiconMap.has(cleaned) ? cleaned : folded;
  return { word, lookupKey: key, ipa: lexiconMap.get(key) ?? null };
});
writeFileSync(path.join(HERE, "spotcheck_phase2.json"), JSON.stringify(spot, null, 1) + "\n");
