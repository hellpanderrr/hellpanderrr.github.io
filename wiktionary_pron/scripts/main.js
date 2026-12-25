import { updateMeta } from "./dynamic_meta.js";
import { languages } from "./languages.js";
import { loadLanguage } from "./lua_init.js";

import {
  asyncMapStrict,
  clearStorage,
  createElementFromHTML,
  disableAll,
  enableAll,
  get_ipa_no_cache,
  memoizeLocalStorage,
  translateWithFallbackCached,
  updateLoadingText,
  wait,
} from "./utils.js";
import { tts, setLanguageAndFindVoice } from "./tts.js";
import { toPdf } from "./pdf_export.js";
import { toCsv } from "./csv_export.js";
import { loadLexicon } from "./lexicon.js";
import { macronize } from "./macronizer.js";

document.querySelector("#lang").disabled = false;

async function prepareTranscribe(lang, inputText) {
  if (lang === "Latin") {
    try {
      inputText = await macronize(inputText);
    } catch (e) {
      console.error(e);
      console.warn("Failed to macronize text");
    }
  }
  const textLines = inputText.trim().split("\n");
  const resultDiv = document.getElementById("result");
  resultDiv.innerHTML = "";
  return [resultDiv, textLines];
}

const get_ipa_cache = memoizeLocalStorage(get_ipa_no_cache, {
  ttl: 7 * 24 * 60 * 60 * 1000, // 7*24 hours
  backgroundRefresh: true,
  debug: true,
});

/**
 * Retrieve the International Phonetic Alphabet (IPA) for the given text in the specified language.
 *
 * @param {string} text - The input text for which IPA needs to be retrieved.
 * @param {string} lang - The language of the input text.
 * @param {string} lang_style - The style (dialect) of the language.
 * @param {string} lang_form - The form (phonetic or phonemic) of the transcription.
 * @return {object} An object containing the IPA representation and the status of the conversion
 */
// get_ipa_cache keeps results for 7 days, keyed by text + args. When a language's answers change (here:
// the Bulgarian/Belorussian dictionaries), bump its entry so results cached before the change are not
// served for up to a week. get_ipa_no_cache reads only the first three ";" parts, so a fourth is ignored.
const IPA_CACHE_REV = { Bulgarian: "d1", Belorussian: "d1", Portuguese: "d1" };

function getIpa(text, lang, lang_style, lang_form) {
  // Concatenate the language, style, and form parameters
  let args = lang + ";" + lang_style + ";" + lang_form;
  // A rules-only answer (the dictionary is not loaded: its download failed, or ?dict=false) must not share a key with
  // the dictionary's answer, or it would be served for up to a week after the dictionary arrives.
  if (IPA_CACHE_REV[lang]) {
    const dict = globalThis.lexicon?.[lang];
    // After a FAILED chunk read some words may have been answered from a resident chunk and others by the rules: no
    // single key describes that batch, so it bypasses the cache altogether (not read, not written).
    if (dict && dict.prefetchFailed) return get_ipa_no_cache(text, args);
    args += ";" + IPA_CACHE_REV[lang] + (dict ? "" : "-nodict");
  }
  // Call memoized get_ipa_cache function to retrieve the IPA representation
  return get_ipa_cache(text, args);
}

/**
 * Transcribes the text and shows the result in the result div based on the selected presentation mode.
 * @param {string} mode - The mode for transcribing the text (default, line, column).
 */
async function transcribe(mode, translate = false, inputText = null) {
  disableAll([
    document.querySelector("#export_pdf"),
    document.querySelector("#export_csv"),
  ]);
  const { lang, langStyle, langForm } = getLangStyleForm();
  console.log(1111111111111111, lang, langStyle, langForm);
  const [resultDiv, textLines] = await prepareTranscribe(
    lang,
    inputText || document.getElementById("text_to_transcribe").value,
  );
  console.log(textLines);

  // Chunked lexicons (return visits) hold only the words a text needs in
  // memory — pull the relevant chunks in before the sync get() calls run.
  const activeLexicon = globalThis.lexicon[lang];
  if (activeLexicon?.prefetch) {
    // A failed prefetch must not kill transcription — lookups just miss and
    // fall back to the rule engine.
    await activeLexicon
      .prefetch(textLines.flatMap((line) => line.split(" ")))
      .catch((e) => console.warn("lexicon prefetch failed", e));
  }
  try {
    async function processDefault(line) {
      const words = line.split(" ").concat(["\n"]);

      const container = document.createElement("tr");
      container.className = "line";
      resultDiv.appendChild(container);

      const ttsButton = document.createElement("button");

      ttsButton.className = "audio-popup-line";
      const audioButton = document.createElement("i");
      audioButton.className = "icon icon-volume";
      ttsButton.appendChild(audioButton);

      container.prepend(ttsButton);

      async function processWord(word) {
        console.log("processing", word);
        let { status, value } = await getIpa(word, lang, langStyle, langForm);
        let values = "";
        if (
          lang === "German" ||
          lang === "Ukrainian" ||
          lang === "Czech" ||
          lang === "Russian" ||
          lang === "Lithuanian" ||
          lang === "Lituanian" ||
          lang === "Bulgarian" ||
          lang === "Belorussian" ||
          lang === "Portuguese" ||
          lang === "French" ||
          lang === "Turkish"
        ) {
          [value, values] = processGermanIpa(value);
        }

        const div = document.createElement("div");
        div.className = "cell";

        const ttsButton = document.createElement("button");
        ttsButton.className = "audio-popup";
        const audioButton = document.createElement("i");
        audioButton.className = "icon icon-volume ";
        ttsButton.appendChild(audioButton);
        div.appendChild(ttsButton);

        let spanHTML = "";
        const spanClass = status === "error" ? "error" : "ipa";
        if (values !== "") {
          spanHTML = `<span class="${spanClass}" data-word="${word}" all_values="${values}">${value}  </span>`;
        } else {
          spanHTML = `<span class="${spanClass}" data-word="${word}">${value}  </span>`;
        }

        const span = createElementFromHTML(spanHTML);

        div.appendChild(span);
        if (word.includes("\n")) {
          div.appendChild(document.createElement("br"));
        }
        container.appendChild(div);
      }

      await Promise.all(
        words.map(async (word) => {
          await wait(1);
          await processWord(word);
        }),
      );
    }

    function processGermanIpa(value) {
      // Display convention: the browser never shows IPA delimiters (slashes
      // or brackets) around a transcription — handlers return "/ipa/" (or
      // "/a/,/b/" for variants) and this strips them for display, keeping
      // the variants in all_values for click-cycling. Brackets appearing in
      // output are a bug: lexicon builders normalize [] -> //, and Lua
      // handlers return bare IPA (tr_ipa.toIPA strips its wrapper).
      let values = "";
      if (value?.includes("/,")) {
        console.log(value);
        values = value.split("/,");
        values = values.map((value) => value.replace("/", "").replace("/", ""));
        value = values[0];
        values = values.join("&#xa;");
      }
      value = value.replace("/", "").replace("/", "");
      return [value, values];
    }

    async function processLine(line) {
      if (line === "") {
        return;
      }
      const words = line.split(" ");

      const results = await Promise.all(
        words.map(async (word) => {
          await wait(1);
          const ipa = await getIpa(word, lang, langStyle, langForm);
          return { word, ipa };
        }),
      );
      window.x = results;

      const formattedResults = results.map(({ ipa }) => {
        let values;
        let value;
        console.log(ipa.value);
        value = ipa.value;
        if (
          lang === "German" ||
          lang === "Czech" ||
          lang === "Lithuanian" ||
          lang === "Bulgarian" ||
          lang === "Belorussian" ||
          lang === "Portuguese" ||
          lang === "Russian" ||
          lang === "Ukrainian" ||
          lang === "French" ||
          lang === "Turkish"
        ) {
          [value, values] = processGermanIpa(value);
        } else {
          values = "";
        }

        console.log(values);
        return ipa.status === "error"
          ? `<div class="error">${value} </div>`
          : Boolean(values)
          ? `<div class="ipa" all_values="${values}" content="${value}"></div>`
          : `<div class="ipa" content="${value}" ></div>`;
      });

      const newRow = resultDiv.insertRow(-1);
      newRow.className = "line";
      const formattedWords = words.map(
        (word) => `<div class="input_text">${word}</div>`,
      );
      const combinedResults = formattedResults.map(
        (formattedResult, index) =>
          '<div class="cell""><button class="audio-popup"><i class="icon icon-volume"></i></button>' +
          formattedWords[index] +
          formattedResult +
          "</div>",
      );
      combinedResults
        .reverse()
        .map((r) => newRow.insertAdjacentHTML("afterbegin", r));

      const ttsButton = document.createElement("button");
      const audioButton = document.createElement("i");
      ttsButton.className = "audio-popup-line";
      audioButton.className = "icon icon-volume";
      ttsButton.appendChild(audioButton);

      newRow.prepend(ttsButton);
    }

    async function processColumn(line) {
      const words = line.split(" ");
      const results = await Promise.all(
        words.map(async (word) => {
          await wait(1);
          return await getIpa(word, lang, langStyle, langForm);
        }),
      );

      const formattedResults = results.map((result) => {
        if (result.status === "error") {
          return `<td class="error">${result.value} </td>`;
        }
        // Column mode previously skipped processGermanIpa for every
        // language, leaking /…/ delimiters (+ comma joins) into the table.
        let value = result.value;
        let values = "";
        if (
          lang === "German" ||
          lang === "Czech" ||
          lang === "Ukrainian" ||
          lang === "Lithuanian" ||
          lang === "Lituanian" ||
          lang === "Russian" ||
          lang === "French" ||
          lang === "Turkish" ||
          lang === "Bulgarian" ||
          lang === "Belorussian" ||
          lang === "Portuguese"
        ) {
          [value, values] = processGermanIpa(value);
        }
        return values !== ""
          ? `<td class="ipa" all_values="${values}">${value} </td>`
          : `<td class="ipa">${value} </td>`;
      });

      function insertRow(div, cells) {
        const row = resultDiv.insertRow(-1);
        cells.forEach((cell) => {
          const newCell = row.insertCell(-1);
          newCell.outerHTML = cell;
        });
      }

      const inputTextCells = words.map(
        (word) => `<td class="input_text">${word} </td>`,
      );
      formattedResults.forEach((formattedResult, index) =>
        insertRow(resultDiv, [inputTextCells[index], formattedResult]),
      );
    }

    async function processSideBySide(paragraph) {
      console.log("para", paragraph);
      let words = paragraph.split(" ");
      let results;
      if (!translate) {
        results = await Promise.all(
          words.map(async (word) => {
            await wait(1);
            return await getIpa(word, lang, langStyle, langForm);
          }),
        );
      } else {
        const result = await translateWithFallbackCached(
          paragraph,
          "auto",
          "en",
        );
        console.log(result);
        console.log(result.text);
        console.log(result.source);
        results = Array.from(result.text.split(" ")).map(function (x) {
          return { value: x, status: "success" };
        });
      }
      console.log(123, translate);
      console.log(345, results);
      const container = document.createElement("tr");
      container.style.display = "flex";
      container.style.alignContent = "center";
      container.style.maxWidth = "1000px";
      container.style.marginLeft = "auto";
      container.style.marginRight = "auto";

      const leftColumn = document.createElement("div");
      leftColumn.classList.add("left-column");

      const rightColumn = document.createElement("div");
      rightColumn.classList.add("right-column");

      for (let i = 0; i < Math.max(words.length, results.length); i++) {
        const wordDiv = document.createElement("div");
        wordDiv.className = "cell";
        const wordSpan = document.createElement("span");
        wordSpan.textContent = words[i];
        wordSpan.classList.add("input_text");
        wordSpan.style.display = "inline-block";
        const ttsWordButton = document.createElement("button");
        ttsWordButton.className = "audio-popup";
        const audioButton = document.createElement("i");
        audioButton.className = "icon icon-volume";
        ttsWordButton.appendChild(audioButton);
        wordDiv.appendChild(ttsWordButton);
        wordDiv.appendChild(wordSpan);

        const resultDiv = document.createElement("div");
        resultDiv.className = "cell";
        let value, values;

        if (
          lang === "German" ||
          lang === "Czech" ||
          lang === "Ukrainian" ||
          lang === "Lithuanian" ||
          lang === "Bulgarian" ||
          lang === "Belorussian" ||
          lang === "Portuguese" ||
          lang === "Russian" ||
          lang === "French" ||
          lang === "Turkish"
        ) {
          [value, values] = processGermanIpa(results[i]?.value || "");
        } else {
          value = results[i]?.value;
          values = "";
        }

        const spanClass = results[i]?.status === "error" ? "error" : "ipa";
        let spanHTML = "";
        if (values) {
          spanHTML = `<span class="${spanClass}" style="display: inline-block" data-word="${words[i]}" all_values="${values}">${value}  </span>`;
        } else {
          spanHTML = `<span class="${spanClass}" style="display: inline-block" data-word="${words[i]}">${value}  </span>`;
        }
        const resultSpan = createElementFromHTML(spanHTML);
        const ttsResultButton = document.createElement("button");
        ttsResultButton.className = "audio-popup";
        const resultAudioButton = document.createElement("i");
        resultAudioButton.className = "icon icon-volume";
        ttsResultButton.appendChild(resultAudioButton);

        resultDiv.appendChild(ttsResultButton);
        resultDiv.appendChild(resultSpan);

        leftColumn.appendChild(wordDiv);

        rightColumn.appendChild(resultDiv);
      }
      if (!(paragraph.trim() === "")) {
        const leftTTSButton = document.createElement("button");
        leftTTSButton.className = "audio-popup-line";

        const leftAudioButton = document.createElement("i");
        leftAudioButton.className = "icon icon-volume";
        leftTTSButton.appendChild(leftAudioButton);

        leftColumn.prepend(leftTTSButton);

        const rightTTSButton = document.createElement("button");
        rightTTSButton.className = "audio-popup-line";
        const rightAudioButton = document.createElement("i");
        rightAudioButton.className = "icon icon-volume";
        rightTTSButton.appendChild(rightAudioButton);
        rightColumn.prepend(rightTTSButton);
      }

      container.appendChild(leftColumn);
      container.appendChild(rightColumn);

      resultDiv.appendChild(container);
    }

    let selectedProcess;
    switch (mode) {
      case "default":
        selectedProcess = processDefault;
        break;
      case "line":
        selectedProcess = processLine;
        break;
      case "column":
        selectedProcess = processColumn;
        break;
      case "sideBySide":
        selectedProcess = processSideBySide;
        break;
    }

    console.time();
    await asyncMapStrict(textLines, selectedProcess);
    console.timeEnd();
    console.log("finished");
  } catch (err) {
    console.log(err);
  } finally {
    console.log("finally");
    if (
      lang === "German" ||
      lang === "Czech" ||
      lang === "Lithuanian" ||
      lang === "Lituanian" ||
      lang === "Bulgarian" ||
      lang === "Belorussian" ||
      lang === "Portuguese" ||
      lang === "Russian" ||
      lang === "Ukrainian" ||
      lang === "French" ||
      lang === "Turkish"
    ) {
      Array.from(document.querySelectorAll(".ipa")).map((x) => {
        if (
          Boolean(x.getAttribute("all_values")) &&
          x.getAttribute("all_values").trim() !== ""
        ) {
          x.classList.add("multiple-values");
        }
        x.addEventListener("click", (event) => {
          const current = event.target;

          const all_values = current.getAttribute("all_values");
          // a word with ONE pronunciation has no (or an empty) all_values: nothing to cycle
          if (!all_values) {
            return;
          }
          let c = "";
          if (mode === "line") {
            c = event.target.getAttribute("content");
          } else {
            c = event.target.textContent;
          }

          function cycle(all_values, current) {
            const options = all_values
              .split("\n")
              .map((item) => item.trim()) // Trim every item in the array
              .filter((item) => item); // Remove any empty strings (from blank lines)
            if (options.length <= 1) {
              return current; // Or return options[0] if that's preferred
            }
            const normalizedCurrent = current.trim().replace(/:/g, "ː");

            const currentIndex = options.indexOf(normalizedCurrent);
            if (currentIndex === -1) {
              return options[0];
            }
            const nextIndex = (currentIndex + 1) % options.length;
            return options[nextIndex];
          }

          const new_value = cycle(all_values, c);

          if (mode === "line") {
            event.target.setAttribute("content", new_value);
          } else {
            event.target.textContent = new_value;
          }
          current.setAttribute("all_values", all_values);
        });
      });
    }
    if (
      lang === "Ukrainian" ||
      lang === "Russian" ||
      lang === "Bulgarian" ||
      lang === "Belorussian"
    ) {
      // Define language-specific vowel rules once
      const VOWELS = {
        Russian: /[аэиуеюяёоы]/gi,
        Ukrainian: /[аеиіоуєюяї]/gi,
        Bulgarian: /[аеиоуъюя]/gi,
        Belorussian: /[аеіоуыэюяё]/gi,
      };
      const VOWELS_REPLACE = {
        Russian: /[аэиуеюяёоыАЭИУЕЮЯЁОЫ]/,
        Ukrainian: /[аеиіоуєюяїАЕИІОУЄЮЯЇ]/,
        Bulgarian: /[аеиоуъюяАЕИОУЪЮЯ]/,
        Belorussian: /[аеіоуыэюяАЕІОУЫЭЮЯ]/,
      };
      // Bulgarian/Belorussian records are IPA ("/ˈrabotɐ/", optionally followed by
      // "|<stressed spelling>") or stressed spelling alone; only the spelling can be shown on the word.
      const stressedSpelling = (record) => {
        if (!record || (lang !== "Bulgarian" && lang !== "Belorussian")) return record;
        const bar = record.indexOf("|");
        if (bar >= 0) return record.slice(bar + 1);
        return /^[[/]/.test(record) ? null : record;
      };
      const STRESS_MARK = "\u0301";

      /**
       * Applies a stress mark to a vowel, with special handling for
       * Cyrillic letters like 'і' and 'ё' to ensure correct typography.
       */
      const applyStress = (vowel) => {
        // Ukrainian: Latin dotless 'ı' so the accent does not collide with the dot. Belarusian keeps the Cyrillic
        // letter: the Latin one inside a Cyrillic word breaks copy and search (краı́ны in 31 of 247 marked words).
        if (vowel === "і" && lang !== "Belorussian") return "ı" + STRESS_MARK;
        if (vowel === "ё" || vowel === "Ё") return vowel; // 'ё' is already stressed
        return vowel + STRESS_MARK;
      };

      // Belarusian words contain an apostrophe (п'яны): it must not split the word
      // (letter runs joined by INTERNAL apostrophes only: a quote around the word stays outside the match)
      const WORD_RE =
        lang === "Belorussian"
          ? /[\p{Letter}\p{Mark}-]+(?:['’ʼ`][\p{Letter}\p{Mark}-]+)*/gu
          : /[\p{Letter}\p{Mark}-]+/gu;
      document.querySelectorAll(".input_text").forEach((element) => {
        element.textContent = element.textContent.replace(
          WORD_RE, // Matches each word
          function stressWord(word) {
            // A word the reader already marked (combining accent) is shown as typed.
            if (/\p{M}/u.test(word)) return word;

            // --- Stage 1: Check for a STRESSED entry in the dictionary ---
            if (globalThis.lexicon?.[lang] && word.trim().length > 0) {
              const lookup = lang === "Belorussian" ? word.replace(/[’ʼ`]/g, "'") : word;
              const dictRecord = stressedSpelling(
                globalThis.lexicon[lang].get(lookup) ||
                  globalThis.lexicon[lang].get(lookup.toLowerCase()),
              );

              if (
                dictRecord &&
                !dictRecord.includes(",") &&
                !dictRecord.includes("\u0300") && // a secondary-stress mark would shift the index below
                dictRecord.includes(STRESS_MARK)
              ) {
                // The dictionary provides a stressed version. This is the highest authority.
                // We transfer its stress marks (a hyphenated word such as най-добър has one per part) to
                // the original word to preserve case. `word` has no combining marks (checked above), so the
                // index of a base letter in the record is its index in the word.
                const stressedAt = [];
                let base = -1;
                for (const ch of dictRecord) {
                  if (/\p{M}/u.test(ch)) {
                    if (ch === STRESS_MARK && base >= 0) stressedAt.push(base);
                  } else {
                    base++;
                  }
                }
                const letters = Array.from(word);
                if (
                  stressedAt.length &&
                  base === letters.length - 1 && // same letters as the record, else the index would be wrong
                  stressedAt.every((k) => k < letters.length)
                ) {
                  for (const k of stressedAt) letters[k] = applyStress(letters[k]);
                  const finalWord = letters.join("");

                  console.log(
                    `found stressed record for [${word}] -> [${finalWord}]`,
                  );
                  return finalWord;
                } // Return the authoritative stressed word and STOP.
              }
            }

            // --- Stage 2: Fallback to one-syllable stressing rule ---
            // This code now runs if:
            //   a) The word was not in the dictionary.
            //   b) The word was in the dictionary but had NO stress mark.
            // (Not for Bulgarian/Belarusian: there the words of one syllable are mostly clitics and prepositions -
            // на, и, е, от, се, за, ва - that carry no stress, and a mark on them contradicted the IPA: 43% of the
            // marks in a Bulgarian text.)
            const vowelRegex = VOWELS[lang];
            const syllables = word.match(vowelRegex);
            if (lang !== "Bulgarian" && lang !== "Belorussian" && syllables && syllables.length === 1) {
              return word.replace(VOWELS_REPLACE[lang], (vowel) =>
                applyStress(vowel),
              );
            }

            return word;
          },
        );
      });
    }
    globalThis.transcriptionMode = mode;
    globalThis.transcriptionLang = lang;
    enableAll([
      document.querySelector("#export_pdf"),
      document.querySelector("#export_csv"),
    ]);
    tts(transcriptionMode);
  }
}

document
  .getElementById("submit")
  .addEventListener("click", () => transcribe("default"));
document
  .getElementById("submit_by_line")
  .addEventListener("click", () => transcribe("line"));
document
  .getElementById("submit_by_col")
  .addEventListener("click", () => transcribe("sideBySide"));

document
  .getElementById("translate_by_col")
  .addEventListener("click", async function () {
    return transcribe("sideBySide", true);
  });

document.getElementById("clear_button").addEventListener("click", clear_input);

document
  .getElementById("clear_storage")
  .addEventListener("click", clearStorage);

function clear_input() {
  const form = document.getElementById("text_to_transcribe");
  form.value = "";
}

/**
 * Retrieves the language, style, and form data from the DOM
 * @returns {Object} An object containing the language, language style, and language form values.
 */
function getLangStyleForm() {
  const lang = document.querySelector("#lang").value;
  const langStyle = document.querySelector("#lang_style").value;
  const langForm = document.querySelector("#lang_form").value;

  return { lang, langStyle, langForm };
}

const langSelect = document.querySelector("#lang");
const styleSelect = document.querySelector("#lang_style");
const formSelect = document.querySelector("#lang_form");

Object.entries(languages).forEach(function ([lang, details]) {
  const langOption = document.createElement("option");
  langOption.value = lang;
  langOption.text = lang;
  langSelect.appendChild(langOption);

  details.styles.forEach(function (style) {
    const styleOption = document.createElement("option");
    styleOption.setAttribute("data-option", lang);
    styleOption.text = style;
    styleSelect.appendChild(styleOption);
  });

  details.forms.forEach(function (form) {
    const formOption = document.createElement("option");
    formOption.setAttribute("data-option", lang);
    formOption.text = form;
    formSelect.appendChild(formOption);
  });
});

const styleOptions = styleSelect.querySelectorAll("option");
const formOptions = formSelect.querySelectorAll("option");

const loadedLanguages = {};
globalThis.lexicon = {};

async function updateOptionsUponLanguageSelection(event) {
  const selectedLanguageElement = event.target;
  const selectedLanguage = selectedLanguageElement.value;
  const lang = languages[selectedLanguage];
  const urlParams = new URLSearchParams(window.location.search);
  let useDictionary = urlParams.get("dict");
  if (useDictionary === null) {
    useDictionary = "true";
  }
  console.log("changing language to ", selectedLanguage);

  // Update help button
  const helpButtonLink = document.getElementById("help_button_link");
  if (helpButtonLink) {
    if (selectedLanguage && selectedLanguage !== "-- select an option --") {
      const helpUrl = `help/${selectedLanguage
        .toLowerCase()
        .replace(/\s+/g, "_")}.html`;
      helpButtonLink.style.display = "inline-block";
      helpButtonLink.href = helpUrl;
    } else {
      helpButtonLink.style.display = "none";
    }
  }

  try {
    if (urlParams.get("lang") !== selectedLanguage) {
      window.history.pushState({}, "", `?lang=${selectedLanguage}`);
    }
  } catch (err) {
    console.log(err);
  }
  if (!(selectedLanguage in loadedLanguages)) {
    disableAll();
    await loadLanguage(lang.langCode);

    if (selectedLanguage === "Latin") {
      updateLoadingText("Macrons list", "");
      try {
        await macronize("");
      } catch (err) {
        console.log(err);
        console.log("Failed to load macrons list");
      }
      updateLoadingText("", "");
    }
    const dictLanguages = [
      "German",
      "Czech",
      "French",
      "Lithuanian",
      "Ukrainian",
      "Russian",
      "Icelandic",
      "Bulgarian",
      "Belorussian",
      "Portuguese",
      "Turkish",
    ];
    if (dictLanguages.includes(selectedLanguage) && useDictionary === "true") {
      updateLoadingText(`${selectedLanguage} lexicon`, "");
      globalThis.lexicon[selectedLanguage] =
        await loadLexicon(selectedLanguage);
      updateLoadingText("", "");
    }

    enableAll();
    loadedLanguages[selectedLanguage] = true;
  }

  setLanguageAndFindVoice(lang.ttsCode);

  function updateSelectOptions(selectedValue, selectElement, options) {
    selectElement.innerHTML = "";
    for (const option of options) {
      if (option.dataset.option === selectedValue) {
        selectElement.appendChild(option);
      }
    }
    selectElement.disabled = false;
    selectElement.selectedIndex = 0;
  }

  updateSelectOptions(selectedLanguage, styleSelect, styleOptions);
  updateSelectOptions(selectedLanguage, formSelect, formOptions);

  updateMeta(selectedLanguage);
  console.log("Finished changing language to ", selectedLanguage);
  await processTextParam();
  rememberText();
  globalThis.transcriptionLang = selectedLanguage;
  globalThis.transcriptionLangCode = lang.ttsCode;
}

const isDarkMode = () => document.body.classList.contains("dark_mode");

document
  .getElementById("lang")
  .addEventListener("change", updateOptionsUponLanguageSelection);

async function csvPdfExport(event, exportFunction) {
  const buttonElement = event.currentTarget;
  const iconElement = buttonElement.querySelector("i");

  buttonElement.disabled = true;
  const oldIconClass = iconElement.className;
  iconElement.className = "icon icon--spinner";

  let lines;
  const layoutType = globalThis.transcriptionMode;
  switch (layoutType) {
    case "line":
      lines = [...document.querySelectorAll("#result > tr.line")].map((line) =>
        [...line.querySelectorAll("div.cell")].map((x) => ({
          text: x.querySelector("div.input_text").textContent,
          ipa: x.querySelector("div.ipa")
            ? x.querySelector("div.ipa").getAttribute("content")
            : "",
        })),
      );
      break;
    case "sideBySide":
      lines = [...document.querySelectorAll("#result > tr")].map((x) => ({
        text: [
          ...x.querySelectorAll(":scope > div")[0].querySelectorAll("div.cell"),
        ].map((x) => x.textContent),
        ipa: [
          ...x.querySelectorAll(":scope > div")[1].querySelectorAll("div.cell"),
        ].map((x) => x.textContent),
      }));

      break;
    case "default":
      const rows = document.querySelectorAll("#result > tr");
      lines = Array.from(rows).map((row) =>
        Array.from(row.querySelectorAll("div.cell")).map(
          (cell) => cell.textContent,
        ),
      );
      break;
  }

  await exportFunction(
    lines,
    layoutType,
    isDarkMode(),
    globalThis.transcriptionLang,
  );

  iconElement.className = oldIconClass;
  buttonElement.disabled = false;
}

document
  .getElementById("export_pdf")
  .addEventListener("click", (e) => csvPdfExport(e, toPdf));
document
  .getElementById("export_csv")
  .addEventListener("click", (e) => csvPdfExport(e, toCsv));

function toggleDarkMode() {
  console.log("setting dark");
  if (document.body.classList.contains("dark_mode")) {
    console.log("dark already setting light");
    toggleLightMode();
  } else {
    document.body.classList.add("dark_mode");
    document.querySelector("#dark_mode i").className = "icon icon-sun";
  }
}

function toggleLightMode() {
  document.querySelector("#dark_mode i").className = "icon icon-moon";
  document.body.classList.remove("dark_mode");
}
document.getElementById("dark_mode").addEventListener("click", toggleDarkMode);

function capitalizeFirstLetter(val) {
  return String(val).charAt(0).toUpperCase() + String(val).slice(1);
}

function triggerLanguageChange() {
  const urlParams = new URLSearchParams(window.location.search);
  const selectedLanguage = urlParams.get("lang");

  if (selectedLanguage) {
    const languageSelect = document.querySelector("#lang");
    const languageOption = document.querySelector(
      `#lang option[value="${selectedLanguage}"],
   #lang option[value="${capitalizeFirstLetter(selectedLanguage)}"]`,
    );

    if (languageOption) {
      console.log(
        `Selected language ${languageOption.value}, triggering lang change event.`,
        languageOption,
      );
      languageSelect.value = languageOption.value;
      languageSelect.dispatchEvent(new Event("change"));
    }
  }
}

triggerLanguageChange();

function rememberText() {
  const textArea = document.getElementById("text_to_transcribe");

  // Check if the event listener is already added
  if (!textArea.hasAttribute("data-listener-added")) {
    // Save text to local storage on input
    textArea.addEventListener("input", function () {
      console.log("input", textArea.value);
      localStorage.setItem("inputText", textArea.value);
    });

    // Set a flag to indicate that the listener has been added
    textArea.setAttribute("data-listener-added", "true");
  }

  // Restore text from local storage. Runs after updateMeta() has seeded the
  // per-language sample text, so a saved draft wins over the sample.
  console.log("DOMContentLoaded", localStorage.getItem("inputText"));
  const savedText = localStorage.getItem("inputText");
  if (savedText) {
    textArea.value = savedText;
  }
}

rememberText();

// Check for 'text' parameter in URL and process it

async function processTextParam() {
  const urlParams = new URLSearchParams(window.location.search);
  const textParam = urlParams.get("text");
  const lang = urlParams.get("lang");
  console.log(textParam, lang);

  if (textParam) {
    const textArea = document.getElementById("text_to_transcribe");
    textArea.value = textParam;

    textArea.dispatchEvent(new Event("input"));

    await transcribe("line", false, textParam);
  }
}
