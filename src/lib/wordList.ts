import { saveNow } from "./autosave";
import { createNote, db, updateNote } from "./db";
import {
  newWord,
  savedFields,
  sameWord,
  wordsDoc,
  wordsIn,
  WORDS_TITLE,
  type Meaning,
  type Word,
} from "./words";

/** Changes a Words neote as it is saved right now, so a lookup that ends late cannot undo anything. */
export async function changeWords(
  noteId: string,
  edit: (words: Word[]) => Word[],
) {
  await saveNow();
  await db.transaction("rw", db.notes, db.noteVersions, async () => {
    const note = await db.notes.get(noteId);
    if (note)
      await updateNote(noteId, {
        content: wordsDoc(edit(wordsIn(note.content))),
      });
  });
}

/** The Words neote changed most lately, or a new one. */
export async function wordListId(): Promise<string> {
  const lists = await db.notes
    .where("type")
    .equals("word")
    .filter((note) => !note.deletedAt && !note.conflictOf)
    .toArray();
  const latest = lists.sort((a, b) => b.updatedAt - a.updatedAt)[0];
  return (
    latest?.id ??
    createNote("word", { title: WORDS_TITLE, content: wordsDoc([]) })
  );
}

/** Puts a word at the top of the list. A word already there gets the new meaning, if there is one. */
export async function saveWord(
  noteId: string,
  term: string,
  meaning: Meaning | null,
): Promise<string> {
  let id = "";
  await changeWords(noteId, (words) => {
    const old = words.find((word) => sameWord(word.term, term));
    const word = old
      ? { ...old, ...(meaning ? savedFields(meaning) : {}) }
      : newWord(term, meaning);
    id = word.id;
    return [word, ...words.filter((other) => other !== old)];
  });
  return id;
}
