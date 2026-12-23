/**
 * Fix grammar and Tidy up, with Cloudflare Workers AI on the owner's free account. Every signed-in
 * person shares its daily allowance, so each gets a few uses a day, counted here. Only the text
 * sent is used, to answer; none of it is kept.
 */

/** Built for Southeast Asian languages: it keeps Tagalog and Taglish as they are written. */
export const AI_MODEL = "@cf/aisingapore/gemma-sea-lion-v4-27b-it";
export const AI_PER_DAY = 10;
/** About 1,000 words. */
export const AI_LONGEST = 8000;

const GRAMMAR =
  "You fix spelling, grammar and punctuation. The text has numbered lines like [1] ... " +
  "Reply with exactly the same numbered lines, in the same order, each line fixed. " +
  "Keep the same language (English, Tagalog, or Taglish mixed), meaning, words and tone. " +
  "Do not translate, explain, merge, split, add or remove lines. If a line is already right, repeat it as it is.";

const TIDY =
  "You tidy messy notes. Reorganize them into clear Markdown: short '## ' headings for topics, " +
  "'- ' bullet lists, and '- [ ] ' for things the writer has to do. Fix obvious typos. " +
  "Keep every fact, and keep each line's own words and language (English, Tagalog or Taglish): do not translate. " +
  "Do not add new information. No intro or closing sentence. Reply with only the Markdown.";

export type AiRun = (
  model: string,
  input: Record<string, unknown>,
) => Promise<{
  response?: unknown;
  choices?: { message?: { content?: unknown } }[];
}>;

/** One question to an AI: its instructions, and the person's text. Returns the answer. */
export type Ask = (system: string, text: string) => Promise<string>;

/** A person's own key that was turned down, or whose own limit ran out. Told to them as it is. */
export class KeyProblem extends Error {
  constructor(public problem: "key-rejected" | "key-limit") {
    super(problem);
  }
}

const answerOf = (result: Awaited<ReturnType<AiRun>>) => {
  const answer = result.response ?? result.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim())
    throw new Error("The AI gave no answer");
  return answer;
};

const chat = (system: string, text: string) => ({
  messages: [
    { role: "system", content: system },
    { role: "user", content: text },
  ],
  max_tokens: 3000,
  temperature: 0.2,
});

/** The owner's free Workers AI allowance, shared by everyone signed in. */
export const sharedCloudflare =
  (run: AiRun): Ask =>
  async (system, text) =>
    answerOf(await run(AI_MODEL, chat(system, text)));

const keyCheck = (response: Response) => {
  if (response.status === 401 || response.status === 403)
    throw new KeyProblem("key-rejected");
  if (response.status === 429) throw new KeyProblem("key-limit");
  if (!response.ok) throw new Error(`The AI said ${response.status}`);
};

/** A person's own Cloudflare account: its ID and an API token allowed to use Workers AI. */
export const ownCloudflare =
  (account: string, token: string): Ask =>
  async (system, text) => {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${AI_MODEL}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(chat(system, text)),
      },
    );
    // A wrong account ID also comes back as not found or bad request.
    if (response.status === 400 || response.status === 404)
      throw new KeyProblem("key-rejected");
    keyCheck(response);
    const body = (await response.json()) as {
      result?: Awaited<ReturnType<AiRun>>;
    };
    return answerOf(body.result ?? {});
  };

/** Google's Gemini, with the owner's key as the backup, or a person's own key. */
export const gemini =
  (key: string, model: string): Ask =>
  async (system, text) => {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 8000 },
        }),
      },
    );
    if (response.status === 400) {
      const body = await response.text();
      if (/API key|API_KEY/i.test(body)) throw new KeyProblem("key-rejected");
      throw new Error(`Gemini said 400: ${body.slice(0, 200)}`);
    }
    keyCheck(response);
    const body = (await response.json()) as {
      candidates?: {
        content?: { parts?: { text?: string; thought?: boolean }[] };
      }[];
    };
    const answer = (body.candidates?.[0]?.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? "")
      .join("");
    if (!answer.trim()) throw new Error("Gemini gave no answer");
    return answer;
  };

/** Each line fixed, in the same order. Throws when the answer does not line up, so it is not counted. */
export async function fixLines(ask: Ask, lines: string[]) {
  const asked = lines
    .map((line, index) => (line.trim() ? `[${index + 1}] ${line}` : ""))
    .filter(Boolean)
    .join("\n");
  const fixed = new Map<number, string>();
  for (const line of (await ask(GRAMMAR, asked)).split("\n")) {
    const match = /^\s*\[(\d+)\]\s?(.*)$/.exec(line);
    if (match) fixed.set(Number(match[1]) - 1, match[2].trimEnd());
  }
  return lines.map((line, index) => {
    if (!line.trim()) return line;
    const one = fixed.get(index);
    if (one === undefined) throw new Error("The AI skipped a line");
    // Keep the spaces the line started and ended with.
    return line.match(/^\s*/)![0] + one.trim() + line.match(/\s*$/)![0];
  });
}

export async function tidy(ask: Ask, text: string) {
  return (await ask(TIDY, text))
    .replace(/^\s*```[a-z]*\s*\n/i, "")
    .replace(/\n\s*```\s*$/, "")
    .trim();
}

/** The day the uses count for. Cloudflare's allowance starts again at midnight UTC too. */
export const aiDay = (now: number) => new Date(now).toISOString().slice(0, 10);

const CARDS =
  "You make flashcards from study notes. The notes have numbered lines like [1] ... " +
  "Find each term and its definition or meaning. Reply with one line per flashcard, exactly like: " +
  "TERM => MEANING " +
  "where TERM (a word or short phrase) and MEANING are each copied exactly, letter for letter, from the notes. " +
  "The meaning is often on the same line or the next one. Keep the notes' language; do not translate or reword. " +
  "Only real terms with meanings; skip headings and plain sentences. At most 30 flashcards. No other text.";

export type CardFound = {
  termLine: number;
  term: string;
  meaningLine: number;
  meaning: string;
};

/** Flashcards copied from the lines themselves; anything not found word for word is dropped. */
export async function findCards(ask: Ask, lines: string[]) {
  const asked = lines
    .map((line, index) => (line.trim() ? `[${index + 1}] ${line}` : ""))
    .filter(Boolean)
    .join("\n");
  const cards: CardFound[] = [];
  const seen = new Set<string>();
  const strip = (text: string) =>
    text.replace(/^["'*\s]+|["'*\s]+$/g, "").trim();
  const lineWith = (text: string, order: number[]) =>
    order.find((at) => lines[at]?.includes(text)) ?? -1;
  for (const line of (await ask(CARDS, asked)).split("\n")) {
    const match =
      /^\s*(?:\[(\d+)\])?\s*(.+?)\s*=>\s*(?:\[(\d+)\])?\s*(.+?)\s*$/.exec(line);
    if (!match) continue;
    const term = strip(match[2]);
    const meaning = strip(match[4]).replace(/[.;,]+$/, "");
    if (!term || !meaning) continue;
    // A "term" that holds its meaning, or the other way round, is a sentence, not a card.
    const a = term.toLowerCase();
    const b = meaning.toLowerCase();
    if (a.includes(b) || b.includes(a) || term.length > 80) continue;
    const given = match[1] ? Number(match[1]) - 1 : -1;
    const all = lines.map((_, index) => index);
    const termLine = lineWith(term, [given, ...all]);
    if (termLine < 0) continue;
    const meaningGiven = match[3] ? Number(match[3]) - 1 : -1;
    const meaningLine = lineWith(meaning, [
      meaningGiven,
      termLine,
      termLine + 1,
      termLine + 2,
    ]);
    if (meaningLine < 0 || seen.has(a)) continue;
    seen.add(a);
    cards.push({ termLine, term, meaningLine, meaning });
  }
  return cards.slice(0, 30);
}

const SORT =
  "You help sort quick notes into the person's notebooks. First comes a numbered list of NOTEBOOKS " +
  "(title and kind), then numbered LINES. For each line choose the notebook it fits best, by its number, " +
  "or 0 when no notebook really fits it. Do not force a weak match: a line about a different topic gets 0. " +
  "Match by meaning: shopping goes with groceries, payments with bills, school with school notes. " +
  "Reply one line per line, exactly like: " +
  "[line number] => notebook number. No other text.";

/** For each line, the index of the place it fits, or -1 when none fits, or null when the AI left it out. */
export async function sortLines(ask: Ask, lines: string[], places: string[]) {
  const asked =
    "NOTEBOOKS:\n" +
    places.map((place, index) => `${index + 1}. ${place}`).join("\n") +
    "\n\nLINES:\n" +
    lines.map((line, index) => `[${index + 1}] ${line}`).join("\n");
  const picks: (number | null)[] = lines.map(() => null);
  for (const line of (await ask(SORT, asked)).split("\n")) {
    const match = /^\s*\[?(\d+)\]?\s*=>\s*(\d+)/.exec(line);
    if (!match) continue;
    const at = Number(match[1]) - 1;
    const place = Number(match[2]);
    if (at < 0 || at >= lines.length || place > places.length) continue;
    picks[at] = place === 0 ? -1 : place - 1;
  }
  if (picks.every((pick) => pick === null))
    throw new Error("The AI gave no places");
  return picks;
}

export type Job =
  | { task: "grammar"; lines: string[] }
  | { task: "tidy"; text: string }
  | { task: "cards"; lines: string[] }
  | { task: "sort"; lines: string[]; places: string[] };

const strings = (value: unknown, most: number) =>
  Array.isArray(value) &&
  value.length <= most &&
  value.every((one) => typeof one === "string")
    ? (value as string[])
    : null;

/** What the app asked for, or null when it makes no sense. */
export function jobOf(input: Record<string, unknown>): Job | null {
  const lines = strings(input.lines, 400);
  if ((input.task === "grammar" || input.task === "cards") && lines)
    return { task: input.task, lines };
  if (input.task === "tidy" && typeof input.text === "string")
    return { task: "tidy", text: input.text };
  const places = strings(input.places, 80);
  if (input.task === "sort" && lines && lines.length <= 100 && places?.length)
    return {
      task: "sort",
      lines,
      places: places.map((place) => place.slice(0, 120)),
    };
  return null;
}

export const jobSize = (job: Job) =>
  job.task === "tidy"
    ? job.text.length
    : job.lines.join("\n").length +
      (job.task === "sort" ? job.places.join("\n").length : 0);

export async function runJob(ask: Ask, job: Job) {
  switch (job.task) {
    case "grammar":
      return { lines: await fixLines(ask, job.lines) };
    case "tidy":
      return { text: await tidy(ask, job.text) };
    case "cards":
      return { cards: await findCards(ask, job.lines) };
    case "sort":
      return { picks: await sortLines(ask, job.lines, job.places) };
  }
}
