import type { JSONContent } from "@tiptap/react";

export type Language = "English" | "Tagalog";

/** One saved word in a Words neote. */
export type Word = {
  id: string;
  term: string;
  /** Null while it waits to be looked up, such as when there was no internet. */
  lang: Language | null;
  phonetic: string;
  part: string;
  /** In English. */
  meaning: string;
  example: string;
  tags: string[];
  learned: boolean;
  addedAt: number;
  /** More meanings after the first one, the most common first. Words saved before 1.22 have none. */
  senses?: Sense[];
  /** Up to two each, only ones a dictionary gives. */
  synonyms?: string[];
  antonyms?: string[];
};

/** One meaning of a word. */
export type Sense = { part: string; meaning: string; example: string };

/** Most meanings, synonyms and antonyms kept for one word. */
const MOST_SENSES = 3;
const MOST_RELATED = 2;

export const wordsIn = (content: JSONContent | null): Word[] =>
  (content?.content ?? []).flatMap((node) =>
    node.type === "word" ? (node.attrs as Word) : [],
  );

export const wordsDoc = (words: Word[]): JSONContent => ({
  type: "doc",
  content: words.map((attrs) => ({ type: "word", attrs })),
});

/** What a dictionary says about a word, in one language. */
export type Meaning = Pick<
  Word,
  | "lang"
  | "phonetic"
  | "part"
  | "meaning"
  | "example"
  | "senses"
  | "synonyms"
  | "antonyms"
> & {
  lang: Language;
  /** Every meaning the dictionary has, the most common first, to pick another main one from. */
  choices?: Sense[];
};

export type Lookup =
  | { kind: "found"; meanings: Meaning[] }
  | { kind: "missing"; suggestions: string[] }
  | { kind: "offline" };

const ENGLISH = "https://api.dictionaryapi.dev/api/v2/entries/en/";
const WIKTIONARY = "https://en.wiktionary.org/api/rest_v1/page/definition/";
const SUGGEST = "https://api.datamuse.com/sug?max=4&s=";
/** Datamuse lists a word's meanings with the most common first, which the Free Dictionary does not. */
const DATAMUSE = "https://api.datamuse.com/words?";

/** Dictionary text comes as HTML: keep the words only. */
export function plainText(html: string): string {
  const entities: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    "#39": "'",
    nbsp: " ",
  };
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(
      /&(amp|lt|gt|quot|#39|nbsp);/g,
      (_, name: string) => entities[name],
    )
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/\s+/g, " ")
    .replace(/\s+([;,.])/g, "$1")
    .trim();
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

type FreeDictionaryEntry = {
  phonetic?: string;
  phonetics?: { text?: string }[];
  meanings?: {
    partOfSpeech?: string;
    synonyms?: string[];
    antonyms?: string[];
    definitions?: {
      definition?: string;
      example?: string;
      synonyms?: string[];
      antonyms?: string[];
    }[];
  }[];
};

/** A word from Datamuse: `defs` are "part\tmeaning", `tags` hold parts of speech and "f:" frequency. */
type DatamuseWord = { word: string; tags?: string[]; defs?: string[] };

const PARTS: Record<string, string> = {
  n: "noun",
  v: "verb",
  adj: "adjective",
  adv: "adverb",
};

/** "(transitive or intransitive)" and the like say how a word is used, not what it means. */
const usageLabel =
  /^\((?:\s|,|or|and|(?:un)?countable|(?:in)?transitive)+\)\s*/i;

const cleanMeaning = (text: string) =>
  capital(plainText(text).replace(usageLabel, "").trim());

const sameText = (a: string, b: string) => {
  const flat = (text: string) =>
    text
      .toLowerCase()
      .replace(usageLabel, "")
      .replace(/[^a-z0-9 ]/g, "")
      .trim();
  return flat(a) === flat(b);
};

/**
 * A heading such as "Surreal number" is a pointer to another entry, not a meaning: it comes
 * from a rare sense, so it goes last.
 */
const isPointer = (meaning: string) =>
  /^[A-Z]/.test(meaning) &&
  !/[.:;,]/.test(meaning) &&
  meaning.split(" ").length <= 4;

/** Meanings marked old or rare, such as "(dated)" or "(archaic, literary)". */
const rareLabel =
  /^\([^)]*\b(?:dated|archaic|obsolete|rare|historical|dialect|literary|poetic|nonstandard|offensive)\b[^)]*\)/i;

/** No repeats, with old or rare meanings and headings like "Surreal number" last. */
export function orderSenses(all: Sense[]): Sense[] {
  const unique = all.filter(
    (sense, index) =>
      sense.meaning.length > 1 &&
      all.findIndex((other) => sameText(other.meaning, sense.meaning)) ===
        index,
  );
  const rank = (sense: Sense) =>
    isPointer(sense.meaning) ? 2 : rareLabel.test(sense.meaning) ? 1 : 0;
  // A stable sort keeps the dictionary's order within each group.
  return [...unique].sort((a, b) => rank(a) - rank(b));
}

/** Most meanings offered to choose the main one from. */
const MOST_CHOICES = 12;

const onlySense = ({ part, meaning, example }: Sense): Sense => ({
  part,
  meaning,
  example,
});

/** The word with `sense` as its main meaning, and the old main one kept as another meaning. */
export function withMain<
  T extends Pick<Word, "part" | "meaning" | "example" | "senses">,
>(word: T, sense: Sense): T {
  const old: Sense = {
    part: word.part,
    meaning: word.meaning,
    example: word.example,
  };
  const others = [old, ...(word.senses ?? [])].filter(
    (one) => one.meaning && !sameText(one.meaning, sense.meaning),
  );
  return {
    ...word,
    ...onlySense(sense),
    senses: others.slice(0, MOST_SENSES - 1),
  };
}

/** What a lookup adds to a saved word: the meanings to choose from are not kept. */
export function savedFields(meaning: Meaning): Omit<Meaning, "choices"> {
  const { choices: _, ...rest } = meaning;
  return rest;
}

/**
 * Picks the meanings to keep from a list with the most common first: the first two, then the first
 * of any other part of speech, so a word used as a noun and a verb shows both.
 */
export function pickSenses(all: Sense[]): Sense[] {
  const ordered = orderSenses(all);
  const picked = ordered.slice(0, 2);
  for (const sense of ordered) {
    if (picked.length >= MOST_SENSES) break;
    if (!picked.some((one) => one.part === sense.part)) picked.push(sense);
  }
  return picked;
}

/** Single words only, not the word itself, no repeats, at most two. */
const related = (term: string, ...lists: string[][]) => {
  const out: string[] = [];
  for (const word of lists.flat()) {
    const clean = word.trim().toLowerCase();
    if (!clean || clean.includes(" ") || clean === term || out.includes(clean))
      continue;
    out.push(clean);
    if (out.length === MOST_RELATED) break;
  }
  return out;
};

const frequency = (word: DatamuseWord) =>
  Number(word.tags?.find((tag) => tag.startsWith("f:"))?.slice(2) ?? 0);

/** What the dictionaries say about an English word. Null when neither knows it. */
export function englishMeaning(
  term: string,
  free: FreeDictionaryEntry[] | null,
  muse: DatamuseWord | null = null,
  museSynonyms: DatamuseWord[] = [],
  museAntonyms: DatamuseWord[] = [],
): Meaning | null {
  const freeSenses = (free ?? []).flatMap((entry) =>
    (entry.meanings ?? []).flatMap((group) =>
      (group.definitions ?? []).map((one) => ({
        part: (group.partOfSpeech ?? "").toLowerCase(),
        meaning: cleanMeaning(one.definition ?? ""),
        example: plainText(one.example ?? ""),
        synonyms: one.synonyms ?? [],
        antonyms: one.antonyms ?? [],
      })),
    ),
  );
  // Datamuse's order puts the common meaning first; the Free Dictionary adds examples.
  const museSenses: Sense[] = (
    muse?.word === term ? (muse.defs ?? []) : []
  ).map((def) => {
    const [part, ...rest] = def.split("\t");
    const meaning = cleanMeaning(rest.join(" "));
    const example =
      freeSenses.find((one) => sameText(one.meaning, meaning))?.example ?? "";
    return { part: PARTS[part] ?? "", meaning, example };
  });
  const all = museSenses.length ? museSenses : freeSenses;
  const senses = pickSenses(all);
  if (senses.length === 0) return null;

  const entry = free?.[0];
  const groups = (free ?? []).flatMap((one) => one.meanings ?? []);
  const kept = freeSenses.filter((one) =>
    senses.some((sense) => sameText(sense.meaning, one.meaning)),
  );
  const firstGroup = groups.find(
    (group) => (group.partOfSpeech ?? "").toLowerCase() === senses[0].part,
  );
  const samePart = (word: DatamuseWord) => {
    const short = Object.keys(PARTS).find(
      (key) => PARTS[key] === senses[0].part,
    );
    return (
      !short ||
      !word.tags?.some((tag) => PARTS[tag]) ||
      Boolean(word.tags?.includes(short))
    );
  };
  const [first, ...more] = senses;
  return {
    lang: "English",
    phonetic:
      entry?.phonetic ?? entry?.phonetics?.find((one) => one.text)?.text ?? "",
    part: first.part,
    meaning: first.meaning,
    example: first.example || (kept.find((one) => one.example)?.example ?? ""),
    senses: more,
    choices: orderSenses(all).slice(0, MOST_CHOICES).map(onlySense),
    // The Free Dictionary ties synonyms to a meaning. Datamuse's come in A to Z order, so the
    // most used ones of the same part of speech go first.
    synonyms: related(
      term,
      kept.flatMap((one) => one.synonyms),
      firstGroup?.synonyms ?? [],
      museSynonyms
        .filter(samePart)
        .sort((a, b) => frequency(b) - frequency(a))
        .map((one) => one.word),
    ),
    // Datamuse orders antonyms by how well they fit, so they go first.
    antonyms: related(
      term,
      museAntonyms.map((one) => one.word),
      kept.flatMap((one) => one.antonyms),
      firstGroup?.antonyms ?? [],
    ),
  };
}

type WiktionaryEntry = {
  language?: string;
  partOfSpeech?: string;
  definitions?: { definition?: string; examples?: string[] }[];
};

/** The Tagalog meanings from Wiktionary, given in English. Wiktionary gives no synonyms here. */
export function fromWiktionary(
  data: Record<string, WiktionaryEntry[]>,
): Meaning | null {
  const senses: Sense[] = Object.values(data)
    .flat()
    .filter((entry) => entry.language === "Tagalog")
    .flatMap((entry) =>
      (entry.definitions ?? []).map((sense) => ({
        part: (entry.partOfSpeech ?? "").toLowerCase(),
        meaning: capital(plainText(sense.definition ?? "")),
        example: plainText(sense.examples?.[0] ?? ""),
      })),
    );
  // Lines like "plural of …" or empty templates say little on their own.
  const picked = pickSenses(senses);
  if (picked.length === 0) return null;
  const [first, ...more] = picked;
  return {
    lang: "Tagalog",
    phonetic: "",
    ...first,
    senses: more,
    choices: orderSenses(senses).slice(0, MOST_CHOICES),
    synonyms: [],
    antonyms: [],
  };
}

async function getJson(
  url: string,
  signal?: AbortSignal,
): Promise<unknown | null> {
  const response = await fetch(url, {
    signal,
    headers: { Accept: "application/json" },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

/**
 * Asks the Free Dictionary and Datamuse together. Fails only when none of them answers, which
 * most likely means no internet.
 */
async function lookUpEnglish(word: string, signal?: AbortSignal) {
  const path = encodeURIComponent(word);
  const asks = await Promise.allSettled([
    getJson(ENGLISH + path, signal),
    getJson(`${DATAMUSE}sp=${path}&md=dp&max=1`, signal),
    getJson(`${DATAMUSE}rel_syn=${path}&md=pf&max=100`, signal),
    getJson(`${DATAMUSE}rel_ant=${path}&max=20`, signal),
  ]);
  if (asks.slice(0, 2).every((ask) => ask.status === "rejected"))
    throw (asks[0] as PromiseRejectedResult).reason;
  const [free, muse, synonyms, antonyms] = asks.map((ask) =>
    ask.status === "fulfilled" ? ask.value : null,
  );
  return englishMeaning(
    word,
    Array.isArray(free) ? (free as FreeDictionaryEntry[]) : null,
    Array.isArray(muse) ? ((muse as DatamuseWord[])[0] ?? null) : null,
    Array.isArray(synonyms) ? (synonyms as DatamuseWord[]) : [],
    Array.isArray(antonyms) ? (antonyms as DatamuseWord[]) : [],
  );
}

/** Looks a word up in English and Tagalog at once. Tagalog comes first when both are found. */
export async function lookUp(
  term: string,
  signal?: AbortSignal,
): Promise<Lookup> {
  const word = term.trim().toLowerCase();
  const path = encodeURIComponent(word);
  const [english, tagalog] = await Promise.allSettled([
    lookUpEnglish(word, signal),
    getJson(WIKTIONARY + path, signal).then((data) =>
      data ? fromWiktionary(data as Record<string, WiktionaryEntry[]>) : null,
    ),
  ]);
  const meanings = [tagalog, english].flatMap((result) =>
    result.status === "fulfilled" && result.value ? [result.value] : [],
  );
  if (meanings.length > 0) return { kind: "found", meanings };
  // Both failed to answer at all: most likely no internet.
  if (english.status === "rejected" && tagalog.status === "rejected")
    return { kind: "offline" };
  try {
    const found = ((await getJson(SUGGEST + path, signal)) ?? []) as {
      word: string;
    }[];
    const suggestions = found
      .map((one) => one.word)
      .filter((one) => one !== word && !one.includes(" "));
    return { kind: "missing", suggestions: suggestions.slice(0, 3) };
  } catch {
    return { kind: "missing", suggestions: [] };
  }
}

export const newWord = (term: string, meaning: Meaning | null): Word => ({
  id: crypto.randomUUID(),
  term: term.trim(),
  lang: meaning?.lang ?? null,
  phonetic: meaning?.phonetic ?? "",
  part: meaning?.part ?? "",
  meaning: meaning?.meaning ?? "",
  example: meaning?.example ?? "",
  senses: meaning?.senses ?? [],
  synonyms: meaning?.synonyms ?? [],
  antonyms: meaning?.antonyms ?? [],
  tags: [],
  learned: false,
  addedAt: Date.now(),
});

export const sameWord = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export const WORDS_TITLE = "Words I found";
