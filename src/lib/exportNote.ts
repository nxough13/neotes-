import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Note } from "./db";
import { toText } from "./noteText";

/** Returns false when the person cancels. */
export async function exportNote(
  { title, content }: Pick<Note, "title" | "content">,
  extension: "txt" | "md",
): Promise<boolean> {
  const heading = extension === "md" ? `# ${title}` : title;
  const text = `${title ? `${heading}\n\n` : ""}${toText(content, extension)}\n`;
  // Characters Windows does not allow in file names.
  const cleaned = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").slice(0, 80);
  const name = cleaned.replace(/[. ]+$/, "") || "Untitled";

  if (isTauri())
    return invoke<boolean>("export_note", { name, extension, text });

  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  link.download = `${name}.${extension}`;
  link.click();
  URL.revokeObjectURL(link.href);
  return true;
}
