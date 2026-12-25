-- Turkish adapter for wiktionary_pron.
-- Based on en.wiktionary Module:tr-IPA ({{tr-IPA}}): the local `transcribe`
-- logic and `phonemes` map are copied verbatim; only the MediaWiki frame
-- entry point is replaced by a plain toIPA(word) export for JS.
-- Upstream specifics dropped: the `+`/`-` definite-accusative alternate
-- (requires explicit template args), `*` unpredictable-palatalization marks
-- (kept harmless: they uppercase like upstream, so `kar*` behaves as `kar`),
-- and `export.main(frame)` / headword-data fallbacks (not shipped here).
local export = {}

mw = require('mw')
local m_IPA = require("IPA")
local lang = require("languages").getByCode("tr")

-- Pre-warm ustring's lazy sub-modules at load time (inside the doString
-- coroutine, where :await() is legal). transcribe() calls mw.ustring.upper
-- inside gsub callbacks, which would otherwise lazy-require mid-call from
-- JS and die with "attempt to yield across a C-call boundary" — but only
-- on words that palatalize. A dummy toNFC forces normalization-data; each
-- ustring function used below is also touched once here. Same fix as
-- ga-pron_wasm.lua.
mw.ustring.toNFC("á")
mw.ustring.lower("A")
mw.ustring.upper("a")
mw.ustring.find("a", "a")
mw.ustring.match("a", "a")
mw.ustring.gsub("a", "a", "a")

local phonemes = {
    ["c"] = "d͡ʒ",
    ["ç"] = "t͡ʃ",
    ["g"] = "ɡ",
    ["G"] = "ɟ",
    ["ğ"] = "",
    ["Ğ"] = "(j)",
    ["ı"] = "ɯ",
    ["j"] = "ʒ",
    ["K"] = "c",
    ["l"] = "ɫ",
    ["L"] = "l",
    ["ö"] = "ø",
    ["q"] = "(ʔ)",
    ["r"] = "ɾ",
    ["ş"] = "ʃ",
    ["ü"] = "y",
    ["y"] = "j",
    ["â"] = "a",
    ["î"] = "i",
    ["û"] = "u",
    ["'"] = "ˈ",
    [":"] = "ː"
}

local function transcribe(value, isUnstressed)
    local C = "bcçdfgGğhjkKlLmnpqrsştvyz" --consonants
    local V = "aeıioöuüâîû" --vowels

    value = mw.ustring.gsub(mw.ustring.gsub(value, "çç", "tç"), "cc", "dc") .. "/" --deal with double affricates
    value = mw.ustring.gsub(value, "([gkl])%*", function(x) return mw.ustring.upper(x) end) --deal with unpredictable palatalization
    value = mw.ustring.gsub(value, "([" .. V .. "]%(?:?%)?[" .. C .. "]-)([" .. C .. "]?%f[" .. V .. "])", "%1.%2") --add syllable divisors
    value = mw.ustring.gsub(value, "([" .. V .. "])([" .. V .. "])", "%1.%2") --add syllable divisors between consecutive vowels
    value = mw.ustring.gsub(value, "[^'%. ]*[eiöüâîû][^'. ]*", function(x) return mw.ustring.gsub(x, "[gğkl]", function(y) return mw.ustring.upper(y) end) end) --deal with predictable palatalization
    value = mw.ustring.gsub(value, "([âîû])(['./ ])", "%1:%2") --deal with circumflexed vowels' length
    value = mw.ustring.gsub(value, "[ğĞ](['./ ])", ":%1") --yumuşak ge lengthening
    value = mw.ustring.gsub(value, "[gG](['.])([gG])", "%2%1%2") --dorsal assimilation of g
    value = mw.ustring.gsub(value, "[kK](['.])([kK])", "%2%1%2") --dorsal assimilation of k
    value = mw.ustring.gsub(value, "l(['.])L", "L%1L") --palatal assimilation of l
    value = mw.ustring.gsub(value, "L(['.])l", "L%1L")
    if not mw.ustring.find(value, "'") and not isUnstressed then --add final stress if not otherwise specified
        if not mw.ustring.find(value, "%s") or mw.ustring.find(mw.ustring.match(value, "%s(.+)"), "%.") then
            value = mw.ustring.gsub(value, "%.?([^.]+)$", "'%1")
        else
            value = mw.ustring.gsub(value, "%s(.+)$", " '%1")
        end
    end
    value = "/" .. mw.ustring.gsub(value, ".", phonemes) --IPA transcription

    return value
end

--- Transcribe one Turkish word (already sanitized by JS).
-- Returns the broad IPA without surrounding slashes, e.g. "kitap" -> "ciˈtap".
-- An explicit "'" in the input pins non-final stress (upstream convention);
-- otherwise final stress is added, per Turkish default.
function export.toIPA(word)
    if type(word) ~= "string" or word == "" then
        return ""
    end
    -- Turkish dotted/dotless I: JS-side lower() is locale-insensitive, so
    -- "I" must become dotless "ı" and dotted capital-confusable sequences
    -- normalize the way upstream does (I -> ı, i̇ -> i). NFC first so the
    -- combining-dot sequence is visible to the pattern.
    local term = mw.ustring.toNFC(word)
    term = mw.ustring.gsub(term, "I", "ı")
    term = mw.ustring.gsub(term, "i̇", "i")
    term = mw.ustring.lower(term)
    local pron = transcribe(term, false)
    -- strip the "/" ... "/" wrapper transcribe() adds
    pron = mw.ustring.gsub(pron, "^/", "")
    pron = mw.ustring.gsub(pron, "/$", "")
    return pron
end

function export.show(frame)
    local args = require("parameters").process(frame:getParent().args, {
        [1] = { list = true },
    })
    local words = args[1]
    if #words == 0 or words[1] == "" then
        words[1] = mw.title.getCurrentTitle().text
    end
    if mw.ustring.find(words[1], "[%[/]") then
        return words[1]
    end
    return m_IPA.format_IPA_full {
        lang = lang,
        items = { { pron = "/" .. export.toIPA(words[1]) .. "/" } },
    }
end

return export
