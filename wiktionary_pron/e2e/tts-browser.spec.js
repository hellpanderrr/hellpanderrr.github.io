import { test, expect } from "@playwright/test";
const APP = "/wiktionary_pron/index.html";
test("edge TTS in real browser: click speaker, blob plays on the audio element", async ({ page }) => {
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
  // Instrument: record farm requests (url + body text) and count blob plays
  // by listening for the player's own "playing" event — play() resolving is
  // not proof of playback (a rejected autoplay would still increment a
  // naive call counter; PR #17 review).
  await page.evaluate(() => {
    window.__ttsReqs = [];
    const of = window.fetch;
    window.fetch = (u, init) => {
      let text = "";
      try { text = JSON.parse(init?.body || "{}").text || ""; } catch { text = ""; }
      window.__ttsReqs.push({ url: String(u), text });
      return of(u, init);
    };
    window.__played = 0;
    window.__playErrors = [];
    document.addEventListener("playing", () => { window.__played++; }, true);
    document.addEventListener("error", (e) => {
      if (e.target && e.target.id === "streaming-tts-player") {
        window.__playErrors.push(String(e.target.error?.message || "audio error"));
      }
    }, true);
  });
  const btn = page.locator("#result .audio-popup").first();
  await btn.click({ force: true }); // hidden until hover (.audio-popup opacity)
  await expect.poll(async () => page.evaluate(() => window.__played), { timeout: 60_000 }).toBeGreaterThan(0);
  const info = await page.evaluate(() => ({ reqs: window.__ttsReqs, played: window.__played, errs: window.__playErrors }));
  console.log("TTSBROWSER", JSON.stringify(info));
  expect(info.played).toBeGreaterThan(0);
  expect(info.errs).toEqual([]);
  expect(info.reqs.some((r) => /workers\.dev|vercel\.app/.test(r.url) && r.text === "Weg")).toBe(true);
  // Second word: must send its OWN request carrying "Haus" (a replayed
  // cached "Weg" blob would raise __played without any new request).
  const reqsBefore = info.reqs.length;
  await page.fill("#text_to_transcribe", "Haus");
  await page.click("#submit");
  await expect(page.locator("#result .ipa").first()).toBeVisible({ timeout: 60_000 });
  await page.locator("#result .audio-popup").first().click({ force: true });
  await expect.poll(async () => page.evaluate(() => window.__played), { timeout: 60_000 }).toBeGreaterThan(1);
  const info2 = await page.evaluate(() => ({ reqs: window.__ttsReqs, played: window.__played, errs: window.__playErrors }));
  console.log("TTSBROWSER2", JSON.stringify(info2));
  expect(info2.errs).toEqual([]);
  const newReqs = info2.reqs.slice(reqsBefore);
  expect(newReqs.some((r) => r.text === "Haus")).toBe(true);
  // Across both clicks at least one request must have hit workers.dev
  // (LRU spreads; Vercel must not monopolize). No zero-failure-console
  // assertion: the app warns on ANY worker failure even when a later
  // backoff retry succeeds — recovered failures are by design (PR #17).
  expect(info2.reqs.some((r) => r.url.includes("workers.dev"))).toBe(true);
});
