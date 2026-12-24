import { invoke } from "@tauri-apps/api/core";
import type { JSONContent } from "@tiptap/react";
import { android, desktop } from "./platform";
import { openUrl } from "@tauri-apps/plugin-opener";

export type Website = {
  id: string;
  url: string;
  title: string;
  note: string;
  tags: string[];
  readLater: boolean;
  /** A small picture as a data: address, so it shows without internet. */
  icon: string | null;
};

export const websitesIn = (content: JSONContent | null): Website[] =>
  (content?.content ?? []).flatMap((node) =>
    node.type === "website" ? (node.attrs as Website) : [],
  );

export const websitesDoc = (websites: Website[]): JSONContent => ({
  type: "doc",
  content: websites.map((attrs) => ({ type: "website", attrs })),
});

/** "example.com/a" becomes a full address. Null when it is not a web address. */
export function toUrl(text: string): string | null {
  const withScheme =
    /^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^/]+:\d/.test(text)
      ? text
      : `https://${text}`;
  try {
    const url = new URL(withScheme);
    const isSite =
      url.hostname === "localhost" ||
      /^[^.].*\.[^.]{2,}$|^[\d.]+$/.test(url.hostname);
    return /^https?:$/.test(url.protocol) && isSite && !url.username
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export const siteName = (url: string) =>
  new URL(url).hostname.replace(/^www\./, "");

export function toTags(text: string): string[] {
  const words = text.toLowerCase().split(/[\s,#]+/);
  return [
    ...new Set(
      words
        .map((word) => word.replace(/[^\p{L}\p{N}_-]/gu, ""))
        .filter(Boolean),
    ),
  ];
}

/** Reads "https://coolors.co color palettes #tools": a link, a description and tags, in any order. */
export function readLink(text: string): Omit<Website, "id" | "icon"> | null {
  const words = text.trim().split(/\s+/);
  const at = words.findIndex((word) => !word.startsWith("#") && toUrl(word));
  if (at < 0) return null;
  const url = toUrl(words[at])!;
  const rest = words.filter((_, index) => index !== at);
  const isTag = (word: string) => /^#[^\s#]*\p{L}/u.test(word);
  return {
    url,
    title: siteName(url),
    note: rest.filter((word) => !isTag(word)).join(" "),
    tags: toTags(rest.filter(isTag).join(" ")),
    readLater: false,
  };
}

/** Mirrors Page in src-tauri/src/website.rs. */
type Page = { html: string; url: string };

/** The page's own title and icon. Only in the app: browsers do not let one site read another. */
export async function lookUp(
  url: string,
): Promise<{ title: string | null; icon: string | null }> {
  if (!desktop) return { title: null, icon: null };
  const page = await invoke<Page>("website_page", { url });
  const { title, iconUrl } = readPage(page.html, page.url);
  const data = await invoke<string>("website_icon", { url: iconUrl }).catch(
    () => null,
  );
  return { title, icon: data && (await shrink(data).catch(() => null)) };
}

/** Nothing in the page runs or loads: DOMParser only reads it. */
export function readPage(html: string, url: string) {
  const page = new DOMParser().parseFromString(html, "text/html");
  const meta = page
    .querySelector('meta[property="og:title"]')
    ?.getAttribute("content");
  const title = (page.querySelector("title")?.textContent || meta || "")
    .replace(/\s+/g, " ")
    .trim();
  const link =
    page.querySelector('link[rel~="icon" i]')?.getAttribute("href") ??
    "/favicon.ico";
  return {
    title: title.slice(0, 200) || null,
    iconUrl: new URL(link, url).href,
  };
}

async function shrink(data: string): Promise<string> {
  const image = new Image();
  image.src = data;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  canvas.getContext("2d")!.drawImage(image, 0, 0, 32, 32);
  return canvas.toDataURL("image/png");
}

export async function openWebsite(url: string) {
  if (desktop) await invoke("website_open", { url });
  else if (android) await openUrl(url);
  else window.open(url, "_blank", "noopener");
}
