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
};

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
  "lang" | "phonetic" | "part" | "meaning" | "example"
> & { lang: Language };

export type Lookup =
  | { kind: "found"; meanings: Meaning[] }
  | { kind: "missing"; suggestions: string[] }
  | { kind: "offline" };

const ENGLISH = "https://api.dictionaryapi.dev/api/v2/entries/en/";
const WIKTIONARY = "https://en.wiktionary.org/api/rest_v1/page/definition/";
const SUGGEST = "https://api.datamuse.com/sug?max=4&s=";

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
    definitions?: { definition?: string; example?: string }[];
  }[];
};

/** The first meaning from the Free Dictionary API. */
export function fromFreeDictionary(
  entries: FreeDictionaryEntry[],
): Meaning | null {
  const entry = entries[0];
  const sense = entry?.meanings?.find(
    (one) => one.definitions?.[0]?.definition,
  );
  const definition = sense?.definitions?.[0];
  if (!entry || !sense || !definition?.definition) return null;
  const example = sense.definitions!.find((one) => one.example)?.example ?? "";
  return {
    lang: "English",
    phonetic:
      entry.phonetic ?? entry.phonetics?.find((one) => one.text)?.text ?? "",
    part: (sense.partOfSpeech ?? "").toLowerCase(),
    meaning: capital(definition.definition),
    example,
  };
}

type WiktionaryEntry = {
  language?: string;
  partOfSpeech?: string;
  definitions?: { definition?: string; examples?: string[] }[];
};

/** The Tagalog meaning from Wiktionary, given in English. */
export function fromWiktionary(
  data: Record<string, WiktionaryEntry[]>,
): Meaning | null {
  const entries = Object.values(data)
    .flat()
    .filter((entry) => entry.language === "Tagalog");
  for (const entry of entries) {
    for (const sense of entry.definitions ?? []) {
      const meaning = plainText(sense.definition ?? "");
      // Lines like "plural of …" or empty templates say little on their own.
      if (meaning.length < 2) continue;
      return {
        lang: "Tagalog",
        phonetic: "",
        part: (entry.partOfSpeech ?? "").toLowerCase(),
        meaning: capital(meaning),
        example: plainText(sense.examples?.[0] ?? ""),
      };
    }
  }
  return null;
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

/** Looks a word up in English and Tagalog at once. Tagalog comes first when both are found. */
export async function lookUp(
  term: string,
  signal?: AbortSignal,
): Promise<Lookup> {
  const word = term.trim().toLowerCase();
  const path = encodeURIComponent(word);
  const [english, tagalog] = await Promise.allSettled([
    getJson(ENGLISH + path, signal).then((data) =>
      data ? fromFreeDictionary(data as FreeDictionaryEntry[]) : null,
    ),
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
  tags: [],
  learned: false,
  addedAt: Date.now(),
});

export const sameWord = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export const WORDS_TITLE = "Words I found";
