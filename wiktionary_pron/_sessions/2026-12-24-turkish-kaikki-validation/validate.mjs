/**
 * Run the Turkish engine over every word in kaikki_sample.json and dump
 * {word, kaikki, ours, status} rows to validation_raw.json.
 * Run from wiktionary_pron/: node _sessions/2026-12-24-turkish-kaikki-validation/validate.mjs
 */
import "./setup-shim.mjs";
import { readFileSync, writeFileSync } from "node:fs";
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

const sample = JSON.parse(readFileSync(path.join(HERE, "kaikki_sample.json"), "utf8"));
const rows = [];
for (const [word, kaikki] of Object.entries(sample)) {
  let value, status;
  try {
    ({ value, status } = get_ipa_no_cache(word, "Turkish;Default;Phonemic"));
  } catch (e) {
    value = `THROWS: ${e.message}`;
    status = "throws";
  }
  rows.push({ word, kaikki, ours: value, status });
}
writeFileSync(path.join(HERE, "validation_raw.json"), JSON.stringify(rows, null, 1) + "\n");
console.log(`wrote ${rows.length} rows`);
process.exit(0);
