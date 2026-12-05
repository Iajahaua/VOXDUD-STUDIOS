/**
 * High-accuracy Hindi Devanagari -> conversational Hinglish transliterator.
 * Runs in <1ms so streaming Hindi output from gemini-4-live-translate appears
 * instantly as clean, natural Hinglish with zero latency.
 */

const COMMON_WORDS: Record<string, string> = {
  "मैं": "main",
  "मेरा": "mera",
  "मेरी": "meri",
  "मेरे": "mere",
  "मुझे": "mujhe",
  "मुझको": "mujhko",
  "हम": "hum",
  "हमारा": "hamara",
  "हमारी": "hamari",
  "हमारे": "hamare",
  "हमें": "humein",
  "तुम": "tum",
  "तुम्हारा": "tumhara",
  "तुम्हारी": "tumhari",
  "तुम्हारे": "tumhare",
  "तुम्हें": "tumhein",
  "आप": "aap",
  "आपका": "aapka",
  "आपकी": "aapki",
  "आपके": "aapke",
  "आपको": "aapko",
  "वह": "woh",
  "वो": "woh",
  "यह": "yeh",
  "ये": "ye",
  "इस": "is",
  "उस": "us",
  "उन": "un",
  "इन": "in",
  "है": "hai",
  "हैं": "hain",
  "हूँ": "hoon",
  "हूं": "hoon",
  "हो": "ho",
  "था": "tha",
  "थी": "thi",
  "थे": "the",
  "थीं": "thi",
  "नहीं": "nahin",
  "नही": "nahi",
  "ना": "na",
  "हाँ": "haan",
  "हां": "haan",
  "जी": "ji",
  "क्या": "kya",
  "क्यों": "kyun",
  "क्योंकि": "kyunki",
  "कैसे": "kaise",
  "कैसा": "kaisa",
  "कैसी": "kaisi",
  "कब": "kab",
  "कहाँ": "kahan",
  "कहां": "kahan",
  "कौन": "kaun",
  "किस": "kis",
  "किसे": "kise",
  "और": "aur",
  "या": "ya",
  "लेकिन": "lekin",
  "मगर": "magar",
  "पर": "par",
  "में": "mein",
  "मे": "mein",
  "से": "se",
  "को": "ko",
  "का": "ka",
  "की": "ki",
  "के": "ke",
  "ने": "ne",
  "तक": "tak",
  "भी": "bhi",
  "ही": "hi",
  "तो": "toh",
  "कि": "ki",
  "अगर": "agar",
  "जब": "jab",
  "तब": "tab",
  "अब": "ab",
  "अभी": "abhi",
  "फिर": "phir",
  "यहाँ": "yahan",
  "यहां": "yahan",
  "वहाँ": "wahan",
  "वहां": "wahan",
  "आज": "aaj",
  "कल": "kal",
  "रात": "raat",
  "दिन": "din",
  "समय": "samay",
  "वक़्त": "waqt",
  "वक्त": "waqt",
  "बहुत": "bahut",
  "ज्यादा": "zyada",
  "ज़्यादा": "zyada",
  "कम": "kam",
  "सब": "sab",
  "कुछ": "kuch",
  "कोई": "koi",
  "हर": "har",
  "एक": "ek",
  "दो": "do",
  "तीन": "teen",
  "ठीक": "theek",
  "अच्छा": "achha",
  "अच्छी": "achhi",
  "अच्छे": "achhe",
  "बुरा": "bura",
  "सही": "sahi",
  "गलत": "galat",
  "सच": "sach",
  "झूठ": "jhooth",
  "बात": "baat",
  "काम": "kaam",
  "नाम": "naam",
  "लोग": "log",
  "घर": "ghar",
  "दुनिया": "duniya",
  "ज़िंदगी": "zindagi",
  "जिंदगी": "zindagi",
  "दोस्त": "dost",
  "दोस्तों": "dosto",
  "प्यार": "pyaar",
  "दिल": "dil",
  "आँखें": "aankhein",
  "हाथ": "haath",
  "चलो": "chalo",
  "रुको": "ruko",
  "सुनो": "suno",
  "देखो": "dekho",
  "बोलो": "bolo",
  "बताओ": "batao",
  "जाओ": "jao",
  "आओ": "aao",
  "करो": "karo",
  "करना": "karna",
  "करने": "karne",
  "रहा": "raha",
  "रही": "rahi",
  "रहे": "rahe",
  "गया": "gaya",
  "गई": "gayi",
  "गए": "gaye",
  "हुआ": "hua",
  "हुई": "hui",
  "हुए": "hue",
  "होगा": "hoga",
  "होगी": "hogi",
  "होंगे": "honge",
  "सकता": "sakta",
  "सकती": "sakti",
  "सकते": "sakte",
  "चाहिए": "chahiye",
  "चाहता": "chahta",
  "चाहती": "chahti",
  "पता": "pata",
  "लगता": "lagta",
  "लगती": "lagti",
  "जाना": "jaana",
  "आना": "aana",
  "देना": "dena",
  "लेना": "lena",
  "होना": "hona",
  "नमस्ते": "namaste",
  "धन्यवाद": "dhanyawad",
  "शुक्रिया": "shukriya",
  "माफ़": "maaf",
  "माफ": "maaf",
  "कृपया": "please",
  "स्वागत": "swagat",
  "मूवी": "movie",
  "फ़िल्म": "film",
  "फिल्म": "film",
  "वीडियो": "video",
  "सिग्नल": "signal",
  "स्टेशन": "station",
  "पावर": "power",
  "बैकअप": "backup",
  "सिस्टम": "system",
  "कंट्रोल": "control",
  "मिशन": "mission",
  "सेकंड": "second",
  "मिनट": "minute",
  "टाइम": "time",
  "फ़ोन": "phone",
  "फोन": "phone",
  "पुलिस": "police",
  "डॉक्टर": "doctor",
  "हेलिकॉप्टर": "helicopter",
  "कंप्यूटर": "computer",
  "मशीन": "machine",
  "इंजन": "engine",
  "रडार": "radar",
  "कमांडर": "commander",
  "कैप्टन": "captain",
};

const VOWELS: Record<string, string> = {
  "अ": "a",
  "आ": "aa",
  "इ": "i",
  "ई": "ee",
  "उ": "u",
  "ऊ": "oo",
  "ऋ": "ri",
  "ए": "e",
  "ऐ": "ai",
  "ओ": "o",
  "औ": "au",
  "ऑ": "o",
  "ऍ": "e",
};

const MATRAS: Record<string, string> = {
  "ा": "a",
  "ि": "i",
  "ी": "i",
  "ु": "u",
  "ू": "oo",
  "ृ": "ri",
  "े": "e",
  "ै": "ai",
  "ो": "o",
  "ौ": "au",
  "ॉ": "o",
  "ॅ": "e",
};

const CONSONANTS: Record<string, string> = {
  "क": "k",
  "ख": "kh",
  "ग": "g",
  "घ": "gh",
  "ङ": "ng",
  "च": "ch",
  "छ": "chh",
  "ज": "j",
  "झ": "jh",
  "ञ": "ny",
  "ट": "t",
  "ठ": "th",
  "ड": "d",
  "ढ": "dh",
  "ण": "n",
  "त": "t",
  "थ": "th",
  "द": "d",
  "ध": "dh",
  "न": "n",
  "प": "p",
  "फ": "ph",
  "ब": "b",
  "भ": "bh",
  "म": "m",
  "य": "y",
  "र": "r",
  "ल": "l",
  "व": "v",
  "श": "sh",
  "ष": "sh",
  "स": "s",
  "ह": "h",
  "ळ": "l",
  "क़": "q",
  "ख़": "kh",
  "ग़": "gh",
  "ज़": "z",
  "ड़": "r",
  "ढ़": "rh",
  "फ़": "f",
  "य़": "y",
};

const NUKTA = "़";
const HALANT = "्";
const ANUSVARA = "ं";
const CHANDRABINDU = "ँ";
const VISARGA = "ः";
const DIGITS: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

function isConsonantChar(ch: string): boolean {
  return ch in CONSONANTS;
}

function transliterateDevanagariWord(word: string): string {
  if (COMMON_WORDS[word]) return COMMON_WORDS[word];

  const chars = Array.from(word);
  let out = "";

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    if (ch in DIGITS) {
      out += DIGITS[ch];
      continue;
    }

    if (ch in VOWELS) {
      out += VOWELS[ch];
      continue;
    }

    if (ch === ANUSVARA || ch === CHANDRABINDU) {
      const follow = chars[i + 1];
      if (follow && "पफबभम".includes(follow)) {
        out += "m";
      } else {
        out += "n";
      }
      continue;
    }

    if (ch === VISARGA) {
      out += "h";
      continue;
    }

    if (ch === "।") {
      out += ".";
      continue;
    }

    if (isConsonantChar(ch)) {
      let key = ch;
      let idx = i;
      if (next === NUKTA && `${ch}${NUKTA}` in CONSONANTS) {
        key = `${ch}${NUKTA}`;
        idx = i + 1;
        i++;
      }

      // Handle common conjuncts क्ष, त्र, ज्ञ, श्र
      if (
        chars[idx + 1] === HALANT &&
        chars[idx + 2] &&
        ((key === "क" && chars[idx + 2] === "ष") ||
          (key === "त" && chars[idx + 2] === "र") ||
          (key === "ज" && chars[idx + 2] === "ञ") ||
          (key === "श" && chars[idx + 2] === "र"))
      ) {
        const pair = key + chars[idx + 2];
        const conj =
          pair === "कष" ? "ksh" : pair === "तर" ? "tr" : pair === "जञ" ? "gy" : "shr";
        out += conj;
        i = idx + 2;
        const afterConj = chars[i + 1];
        if (afterConj === HALANT) {
          i++;
        } else if (afterConj && afterConj in MATRAS) {
          out += MATRAS[afterConj];
          i++;
        } else if (i < chars.length - 1) {
          out += "a";
        }
        continue;
      }

      out += CONSONANTS[key];
      const after = chars[idx + 1];

      if (after === HALANT) {
        i = idx + 1;
      } else if (after && after in MATRAS) {
        out += MATRAS[after];
        i = idx + 1;
      } else {
        // Hindi schwa retention rule: drop inherent 'a' at word end (unless single consonant or after conjunct)
        const isLast = idx === chars.length - 1;
        const beforeWasHalant = idx >= 2 && chars[idx - 1] === HALANT;
        if (!isLast || chars.length === 1 || beforeWasHalant) {
          out += "a";
        }
      }
      continue;
    }

    out += ch;
  }

  return out;
}

export function devanagariToHinglish(input: string): string {
  if (!input) return "";
  // Split preserving whitespace and punctuation while converting Devanagari words
  const converted = input.replace(/[\u0900-\u097F]+/g, (segment) => {
    if (segment === "।") return ".";
    return transliterateDevanagariWord(segment);
  });

  // Clean spacing around punctuation and capitalize sentence starts
  return converted
    .replace(/\s+([.,!?;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/(^|[.!?]\s+)([a-z])/g, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`)
    .trim();
}
