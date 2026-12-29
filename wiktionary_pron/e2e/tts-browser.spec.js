import { test, expect } from "@playwright/test";
const APP = "/wiktionary_pron/index.html";
test("edge TTS in real browser: click speaker, hear via blob, no worker errors", async ({ page }) => {
  const failed = [];
  page.on("console", (m) => {
    const t = m.text();
    if (/Worker .* failed|All workers failed/.test(t)) failed.push(t);
  });
  await page.goto(APP);
  await expect(page.locator("#lang")).toBeEnabled({ timeout: 60_000 });
  // Edge engine must finish init (option enabled, not Loading/Unavailable)
  // Edge init completes in background (_direct MS URL, log "StreamingTTS
  // initialized via Direct MS URL"); the option enables once voices load.
  // Voices populate only after a language is chosen (populateVoiceList),
  // so readiness = edge option enabled (not disabled), not voice count.
  await expect.poll(async () => {
    const v = await page.locator("#tts_switch").evaluate((el) => ({
      opt1disabled: el.options[1].disabled,
    }));
    return v.opt1disabled === false;
  }, { timeout: 90_000 }).toBe(true);
  // #tts_switch itself stays disabled until a language loads (disableAll);
  // its edge OPTION enables at init. Selecting a language first enables the
  // switch, then we can flip it to edge.
  await page.selectOption("#lang", "German");
  await expect(page.locator("#submit")).toBeEnabled({ timeout: 90_000 });
  await page.selectOption("#tts_switch", "edge");
  await page.fill("#text_to_transcribe", "Weg");
  await page.click("#submit");
  await expect(page.locator("#result .ipa").first()).toBeVisible({ timeout: 60_000 });
  // Instrument: count requests to workers and blob plays
  await page.evaluate(() => {
    window.__ttsReqs = [];
    const of = window.fetch;
    window.fetch = (u, init) => { window.__ttsReqs.push(String(u)); return of(u, init); };
    window.__plays = 0;
    const op = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) { window.__plays++; return op.apply(this, a); };
  });
  const btn = page.locator("#result .audio-popup").first();
  await btn.click({ force: true }); // hidden until hover (.audio-popup opacity)
  await expect.poll(async () => page.evaluate(() => window.__plays), { timeout: 60_000 }).toBeGreaterThan(0);
  const info = await page.evaluate(() => ({ reqs: window.__ttsReqs, plays: window.__plays }));
  console.log("TTSBROWSER", JSON.stringify(info));
  console.log("TTSBROWSER_FAILED_CONSOLE", JSON.stringify(failed));
  expect(info.plays).toBeGreaterThan(0);
  expect(failed).toEqual([]);
  expect(info.reqs.some((u) => /workers\.dev|vercel\.app/.test(u))).toBe(true);
  // Second word: exercises another rotation pick; at least one CF worker
  // must serve across the two clicks (LRU spreads, Vercel must not monopolize).
  await page.fill("#text_to_transcribe", "Haus");
  await page.click("#submit");
  await expect(page.locator("#result .ipa").first()).toBeVisible({ timeout: 60_000 });
  await page.locator("#result .audio-popup").first().click({ force: true });
  await expect.poll(async () => page.evaluate(() => window.__plays), { timeout: 60_000 }).toBeGreaterThan(1);
  const info2 = await page.evaluate(() => ({ reqs: window.__ttsReqs, plays: window.__plays }));
  console.log("TTSBROWSER2", JSON.stringify(info2));
  expect(info2.reqs.some((u) => u.includes("workers.dev"))).toBe(true);
});
