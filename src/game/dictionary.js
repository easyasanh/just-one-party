// Real dictionary validation (EN + FR) and automatic EN <-> FR translation for Just One clues.

const dictCache = new Map();
const transCache = new Map();

async function checkEnglishDictionary(word) {
  const clean = word.toLowerCase().trim();
  const key = `en:${clean}`;
  if (dictCache.has(key)) return dictCache.get(key);

  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`
    );
    const ok = res.ok;
    dictCache.set(key, ok);
    return ok;
  } catch {
    return false;
  }
}

async function checkFrenchDictionary(word) {
  const clean = word.toLowerCase().trim();
  const key = `fr:${clean}`;
  if (dictCache.has(key)) return dictCache.get(key);

  try {
    const url = `https://fr.wiktionary.org/w/api.php?action=parse&page=${encodeURIComponent(
      clean
    )}&prop=sections&format=json&origin=*`;
    const res = await fetch(url);
    if (!res.ok) return false;
    const data = await res.json();
    const sections = data?.parse?.sections || [];
    const hasFrench = sections.some((s) => /fran[cç]ais/i.test(s.line || ''));
    dictCache.set(key, hasFrench);
    return hasFrench;
  } catch {
    return false;
  }
}

async function translateWord(word, fromLang, toLang) {
  const clean = word.trim();
  if (fromLang === toLang) return clean;
  const key = `${fromLang}:${toLang}:${clean.toLowerCase()}`;
  if (transCache.has(key)) return transCache.get(key);

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${fromLang}&tl=${toLang}&dt=t&q=${encodeURIComponent(
      clean
    )}`;
    const res = await fetch(url);
    if (!res.ok) return clean;
    const data = await res.json();
    const translated = data?.[0]?.[0]?.[0];
    const result = translated && typeof translated === 'string' ? translated.trim() : clean;
    transCache.set(key, result);
    return result;
  } catch {
    return clean;
  }
}

/**
 * Validates that `word` exists in either the English or French dictionary,
 * then translates it so both `textEn` and `textFr` are available for bilingual guessers!
 */
export async function validateAndTranslateClue(word, preferredLang = 'en') {
  const clean = word.trim();
  if (!clean) return { ok: false, reason: 'empty' };

  const primary = preferredLang === 'fr' ? 'fr' : 'en';
  const secondary = primary === 'fr' ? 'en' : 'fr';

  const checkPrimary =
    primary === 'fr' ? checkFrenchDictionary(clean) : checkEnglishDictionary(clean);
  const checkSecondary =
    secondary === 'fr' ? checkFrenchDictionary(clean) : checkEnglishDictionary(clean);

  const [inPrimary, inSecondary] = await Promise.all([checkPrimary, checkSecondary]);

  if (!inPrimary && !inSecondary) {
    return { ok: false, reason: 'not_in_dictionary' };
  }

  const detectedLang = inPrimary ? primary : secondary;
  const otherLang = detectedLang === 'fr' ? 'en' : 'fr';
  const translated = await translateWord(clean, detectedLang, otherLang);

  return {
    ok: true,
    text: clean,
    sourceLang: detectedLang,
    textEn: detectedLang === 'en' ? clean : translated,
    textFr: detectedLang === 'fr' ? clean : translated,
  };
}

export function getClueTextForLang(clue, lang = 'en') {
  if (!clue) return '';
  if (lang === 'fr') return clue.textFr || clue.text || '';
  return clue.textEn || clue.text || '';
}
