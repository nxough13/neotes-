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
