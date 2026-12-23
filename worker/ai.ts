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

const answerOf = (result: Awaited<ReturnType<AiRun>>) => {
  const answer = result.response ?? result.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim())
    throw new Error("The AI gave no answer");
  return answer;
};

const ask = async (run: AiRun, system: string, text: string) =>
  answerOf(
    await run(AI_MODEL, {
      messages: [
        { role: "system", content: system },
        { role: "user", content: text },
      ],
      max_tokens: 3000,
      temperature: 0.2,
    }),
  );

/** Each line fixed, in the same order. Throws when the answer does not line up, so it is not counted. */
export async function fixLines(run: AiRun, lines: string[]) {
  const asked = lines
    .map((line, index) => (line.trim() ? `[${index + 1}] ${line}` : ""))
    .filter(Boolean)
    .join("\n");
  const fixed = new Map<number, string>();
  for (const line of (await ask(run, GRAMMAR, asked)).split("\n")) {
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

export async function tidy(run: AiRun, text: string) {
  return (await ask(run, TIDY, text))
    .replace(/^\s*```[a-z]*\s*\n/i, "")
    .replace(/\n\s*```\s*$/, "")
    .trim();
}

/** The day the uses count for. Cloudflare's allowance starts again at midnight UTC too. */
export const aiDay = (now: number) => new Date(now).toISOString().slice(0, 10);
