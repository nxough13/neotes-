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
  /** Set when the meaning is a Wikipedia summary, for names, games, places and the like. */
  source?: "wikipedia";
  /** The Wikipedia page the summary came from. */
  link?: string;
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
  | "source"
  | "link"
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
/** Wiktionary's search, to suggest the word that was meant when one is misspelled. */
const WIKTIONARY_SEARCH = "https://en.wiktionary.org/w/api.php?";
const WIKIPEDIA_SEARCH = "https://en.wikipedia.org/w/api.php?";
const WIKIPEDIA_SUMMARY = "https://en.wikipedia.org/api/rest_v1/page/summary/";

/** Opens Google in the browser. Nothing is sent to Google until the person presses the button. */
export const googleUrl = (term: string) =>
  `https://www.google.com/search?q=${encodeURIComponent(term.trim())}`;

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

/** "(transitive or intransitive)" and the like say how a word is used, not what it means. */
const usageLabel =
  /^\((?:\s|,|or|and|heading|(?:un)?countable|(?:in)?transitive)+\)\s*/i;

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
      // A label alone, such as "(of people)", heads meanings the dictionary left out.
      !/^\([^)]*\)\.?$/.test(sense.meaning) &&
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
  // Always set, so a dictionary meaning put over a Wikipedia one drops its link.
  return { ...rest, source: rest.source, link: rest.link };
}

/** Which dictionary a meaning is from, for buttons like "It's also on Wikipedia". */
export const sourceName = (meaning: Pick<Meaning, "lang" | "source">) =>
  meaning.source === "wikipedia" ? "on Wikipedia" : meaning.lang;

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
/**
 * A part of speech's synonyms or antonyms, best first. The list runs A to Z for each meaning, so
 * a word named for several meanings comes first, then the plain opposite ("unhappy" for "happy"),
 * then shorter words, which tend to be the everyday ones. Words the dictionary ties to a meaning
 * that is not shown are left out.
 */
export function rankRelated(
  term: string,
  list: string[],
  elsewhere: string[] = [],
) {
  const count = new Map<string, number>();
  for (const word of list) count.set(word, (count.get(word) ?? 0) + 1);
  const opposite = (word: string) =>
    ["un", "in", "im", "dis", "non"].some((prefix) => word === prefix + term);
  return (
    [...count.keys()]
      // A word named for several meanings stays even if one of them is not shown.
      .filter((word) => count.get(word)! > 1 || !elsewhere.includes(word))
      .sort(
        (a, b) =>
          count.get(b)! - count.get(a)! ||
          Number(opposite(b)) - Number(opposite(a)) ||
          a.length - b.length,
      )
  );
}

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

/**
 * What the Free Dictionary says about an English word, or null when it does not know it.
 *
 * Its meanings come in the order of the word's history, not how often each is used, so: the part
 * of speech with the most meanings goes first, and in it the meaning that has the part's first
 * synonym (Wiktionary lists the main meaning's synonyms first). Old, rare and pointer meanings go last.
 */
export function englishMeaning(
  term: string,
  free: FreeDictionaryEntry[] | null,
): Meaning | null {
  const groups = (free ?? [])
    .flatMap((entry) => entry.meanings ?? [])
    .map((group) => {
      const part = (group.partOfSpeech ?? "").toLowerCase();
      const senses = (group.definitions ?? []).map((one) => ({
        part,
        meaning: cleanMeaning(one.definition ?? ""),
        example: plainText(one.example ?? ""),
        synonyms: one.synonyms ?? [],
        antonyms: one.antonyms ?? [],
      }));
      // Wiktionary lists the main meaning's synonyms first. So when the first meaning has synonyms
      // of its own and the list still starts with another meaning's (at least two of the first
      // three one-word ones), that other meaning is the main one, as with "fast".
      const leads = (group.synonyms ?? [])
        .filter((one) => !one.includes(" "))
        .slice(0, 3);
      const fits = (sense: { synonyms: string[] }) =>
        leads.filter((lead) => sense.synonyms.includes(lead)).length >= 2;
      const main =
        leads.length >= 2 && senses[0]?.synonyms.length && !fits(senses[0])
          ? senses.findIndex(fits)
          : -1;
      if (main > 0) senses.unshift(...senses.splice(main, 1));
      return {
        part,
        senses,
        synonyms: group.synonyms ?? [],
        antonyms: group.antonyms ?? [],
      };
    });
  // The part of speech with many meanings early in the entry goes first: a part listed first with
  // a single meaning, like the train in "fast", is seldom the common one.
  const weight = (size: number, index: number) => size / (1 + 0.15 * index);
  const sorted = groups
    .map((group, index) => ({
      group,
      score: weight(group.senses.length, index),
    }))
    .sort((a, b) => b.score - a.score)
    .map((one) => one.group);
  const all = sorted.flatMap((group) => group.senses);
  const senses = pickSenses(all);
  if (senses.length === 0) return null;

  const entry = free?.[0];
  const kept = senses.map((sense) =>
    all.find((one) => sameText(one.meaning, sense.meaning))!,
  );
  const firstGroup = sorted.find((group) => group.part === senses[0].part);
  const notShown = (firstGroup?.senses ?? []).filter(
    (one) => !kept.includes(one),
  );
  const [first, ...more] = senses;
  return {
    lang: "English",
    phonetic:
      entry?.phonetic ?? entry?.phonetics?.find((one) => one.text)?.text ?? "",
    part: first.part,
    meaning: first.meaning,
    example: first.example,
    senses: more.map(onlySense),
    choices: orderSenses(all).slice(0, MOST_CHOICES).map(onlySense),
    // The main meaning's own, then the main part of speech's, then the other meanings shown.
    synonyms: related(
      term,
      kept[0].synonyms,
      rankRelated(
        term,
        firstGroup?.synonyms ?? [],
        notShown.flatMap((one) => one.synonyms),
      ),
      kept.flatMap((one) => one.synonyms),
    ),
    antonyms: related(
      term,
      kept[0].antonyms,
      rankRelated(
        term,
        firstGroup?.antonyms ?? [],
        notShown.flatMap((one) => one.antonyms),
      ),
      kept.flatMap((one) => one.antonyms),
    ),
  };
}

type WikipediaSummary = {
  type?: string;
  title?: string;
  description?: string;
  extract?: string;
  content_urls?: { desktop?: { page?: string } };
};

/** The first sentence or two of a Wikipedia summary. */
export function fromWikipedia(page: WikipediaSummary): Meaning | null {
  if (page.type === "disambiguation" || !page.extract) return null;
  const sentences = page.extract.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [
    page.extract,
  ];
  // Two sentences at most, and short ones.
  let meaning = "";
  for (const sentence of sentences.slice(0, 2)) {
    if (meaning && (meaning + sentence).length > 320) break;
    meaning += sentence;
  }
  return {
    lang: "English",
    source: "wikipedia",
    phonetic: "",
    part: page.description ?? "",
    meaning: meaning.trim(),
    example: "",
    link: page.content_urls?.desktop?.page ?? "",
    senses: [],
    synonyms: [],
    antonyms: [],
  };
}

/** Wikipedia asks apps to say who they are. Nothing about the person is in it. */
const WIKI_HEADERS = { "Api-User-Agent": "Neotes notes app" };

/** Finds the Wikipedia page that best fits a name or phrase, such as "Raiden Genshin". */
async function lookUpWikipedia(
  phrase: string,
  signal?: AbortSignal,
): Promise<Meaning | null> {
  const query = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: phrase,
    srlimit: "3",
    srprop: "",
    format: "json",
    origin: "*",
  });
  const found = (await getJson(
    WIKIPEDIA_SEARCH + query,
    signal,
    WIKI_HEADERS,
  )) as {
    query?: { search?: { title: string }[] };
  } | null;
  for (const { title } of found?.query?.search ?? []) {
    const page = await getJson(
      WIKIPEDIA_SUMMARY + encodeURIComponent(title.replace(/ /g, "_")),
      signal,
      WIKI_HEADERS,
    );
    const meaning = page ? fromWikipedia(page as WikipediaSummary) : null;
    if (meaning) return meaning;
  }
  return null;
}

/** Words spelled like `word`, from Wiktionary, for "Did you mean". */
async function suggestionsFor(
  word: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const query = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: `intitle:${word}~`,
    srnamespace: "0",
    srlimit: "8",
    srprop: "",
    format: "json",
    origin: "*",
  });
  const found = (await getJson(
    WIKTIONARY_SEARCH + query,
    signal,
    WIKI_HEADERS,
  )) as {
    query?: { search?: { title: string }[] };
  } | null;
  return (found?.query?.search ?? [])
    .map((one) => one.title)
    .filter((one) => /^[a-z][a-z'-]*$/.test(one) && one !== word)
    .slice(0, 3);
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
  headers: Record<string, string> = {},
): Promise<unknown | null> {
  const response = await fetch(url, {
    signal,
    headers: { Accept: "application/json", ...headers },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

/** Fails when the Free Dictionary does not answer, which most likely means no internet. */
async function lookUpEnglish(word: string, signal?: AbortSignal) {
  const data = await getJson(ENGLISH + encodeURIComponent(word), signal);
  return englishMeaning(
    word,
    Array.isArray(data) ? (data as FreeDictionaryEntry[]) : null,
  );
}

const answer = <T>(result: PromiseSettledResult<T | null>) =>
  result.status === "fulfilled" && result.value ? [result.value] : [];

/**
 * Looks a word up in English and Tagalog at once; Tagalog comes first when both are found.
 * Wikipedia is asked too for a phrase of several words, and for one word no dictionary knows, so
 * names like "Raiden Genshin" get a short summary.
 */
export async function lookUp(
  term: string,
  signal?: AbortSignal,
): Promise<Lookup> {
  const phrase = term.trim().replace(/\s+/g, " ");
  const word = phrase.toLowerCase();
  const several = word.includes(" ");
  const [english, tagalog, wiki] = await Promise.allSettled([
    lookUpEnglish(word, signal),
    getJson(WIKTIONARY + encodeURIComponent(word), signal).then((data) =>
      data ? fromWiktionary(data as Record<string, WiktionaryEntry[]>) : null,
    ),
    several ? lookUpWikipedia(phrase, signal) : Promise.resolve(null),
  ]);
  const meanings = [...answer(tagalog), ...answer(english)];
  let wikipedia = wiki;
  if (!several && meanings.length === 0) {
    [wikipedia] = await Promise.allSettled([lookUpWikipedia(phrase, signal)]);
  }
  meanings.push(...answer(wikipedia));
  if (meanings.length > 0) return { kind: "found", meanings };
  // Nothing answered at all: most likely no internet.
  if (
    [english, tagalog, wikipedia].every(
      (result) => result.status === "rejected",
    )
  )
    return { kind: "offline" };
  try {
    return {
      kind: "missing",
      suggestions: several ? [] : await suggestionsFor(word, signal),
    };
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
  ...(meaning?.source ? { source: meaning.source, link: meaning.link } : {}),
  tags: [],
  learned: false,
  addedAt: Date.now(),
});

export const sameWord = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export const WORDS_TITLE = "Words I found";
