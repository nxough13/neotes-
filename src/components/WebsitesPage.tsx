import { useEffect, useRef, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { saveNow } from "../lib/autosave";
import { db, updateNote } from "../lib/db";
import {
  lookUp,
  openWebsite,
  readLink,
  siteName,
  toTags,
  toUrl,
  websitesDoc,
  websitesIn,
  type Website,
} from "../lib/websites";
import { PageFrame, type PageProps } from "./PageFrame";
import { bigButton, textField } from "./styles";
import { TickBox } from "./TickBox";
import { TitleInput } from "./TitleInput";
import { useMiniGuide } from "../lib/guide";

const tagColors = ["bg-todo", "bg-reviewer", "bg-prompt", "bg-notes", "bg-words", "bg-pink", "bg-orange"];

/** The same tag always gets the same color. */
const tagColor = (tag: string) =>
  tagColors[[...tag].reduce((sum, char) => sum + char.codePointAt(0)!, 0) % tagColors.length];

/** Changes the list as it is saved right now, so a title that arrives late cannot undo anything. */
async function change(noteId: string, edit: (websites: Website[]) => Website[]) {
  await saveNow();
  await db.transaction("rw", db.notes, db.noteVersions, async () => {
    const note = await db.notes.get(noteId);
    if (note) await updateNote(noteId, { content: websitesDoc(edit(websitesIn(note.content))) });
  });
}

/** Links with a short note, grouped by tag. */
export function WebsitesPage(props: PageProps) {
  useMiniGuide("website");
  const { note } = props;
  const websites = websitesIn(note.content);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [onlyLater, setOnlyLater] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const addBar = useRef<HTMLInputElement>(null);

  const later = websites.filter((website) => website.readLater).length;
  const filtering = onlyLater && later > 0;
  const shown = filtering ? websites.filter((website) => website.readLater) : websites;
  // Each link shows once, under its first tag. Links without one come last.
  const groups = [...new Set(shown.map((website) => website.tags[0] ?? ""))].sort(
    (a, b) => Number(!a) - Number(!b) || a.localeCompare(b),
  );

  const add = async () => {
    const link = readLink(text);
    if (!link) return setProblem("That does not look like a web address.");
    if (websites.some((website) => website.url === link.url)) return setProblem("That link is already here.");
    setText("");
    const id = crypto.randomUUID();
    await change(note.id, (all) => [{ ...link, id, icon: null }, ...all]);

    const { title, icon } = await lookUp(link.url);
    if (!title && !icon) return;
    await change(note.id, (all) =>
      all.map((website) => {
        if (website.id !== id) return website;
        // A name typed in the meantime stays.
        const renamed = website.title !== link.title;
        return { ...website, icon, title: renamed || !title ? website.title : title };
      }),
    );
  };

  const edit = (id: string, changes: Partial<Website>) =>
    void change(note.id, (all) =>
      all.map((website) => (website.id === id ? { ...website, ...changes } : website)),
    ).catch(console.error);

  return (
    <PageFrame {...props} background="bg-website-page">
      <div className="px-4 pt-4 pb-6">
        <TitleInput note={note} onNext={() => addBar.current?.focus()} />
        <p className="text-xs font-bold uppercase opacity-75">
          {websites.length} link{websites.length === 1 ? "" : "s"} · {later} read later
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            // Looking up the name can fail. The link itself is saved by then.
            add().catch(console.error);
          }}
          className="mt-3 flex h-10 items-center gap-2 rounded-button border-2 border-ink bg-surface px-2.5"
        >
          <Plus size={16} strokeWidth={2.4} aria-hidden className="shrink-0" />
          <input
            ref={addBar}
            type="text"
            autoFocus={websites.length === 0}
            autoComplete="off"
            aria-label="Paste a link, add a short note"
            placeholder="Paste a link, add a short note"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setProblem("");
            }}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          {text.trim() && (
            <button type="submit" className="h-7 rounded-chip bg-website px-2.5 text-sm font-bold text-on-type">
              Add
            </button>
          )}
        </form>
        <p role="status" className="mt-1.5 text-xs">
          {problem || (websites.length < 3 && "Use #tags to group links, like: coolors.co color palettes #tools")}
        </p>

        {later > 0 && (
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              aria-pressed={filtering}
              title={filtering ? "Show all links" : "Show only these"}
              onClick={() => setOnlyLater(!onlyLater)}
              className={`h-8 rounded-full border-2 border-ink px-3 text-xs font-bold ${filtering ? "bg-ink text-surface" : ""}`}
            >
              Read later
            </button>
          </div>
        )}

        {groups.map((tag) => (
          <section key={tag} className="mt-3">
            <h2
              className={`w-fit rounded-full border-2 border-ink px-2.5 text-xs font-bold ${tag ? `${tagColor(tag)} text-on-type` : ""}`}
            >
              {tag ? `#${tag}` : "No tag"}
            </h2>
            <ul>
              {shown
                .filter((website) => (website.tags[0] ?? "") === tag)
                .map((website) =>
                  editing === website.id ? (
                    <EditLink
                      key={website.id}
                      website={website}
                      onSave={(changes) => {
                        setEditing(null);
                        edit(website.id, changes);
                      }}
                      onRemove={() => {
                        setEditing(null);
                        void change(note.id, (all) => all.filter((one) => one.id !== website.id));
                      }}
                    />
                  ) : (
                    <LinkRow
                      key={website.id}
                      website={website}
                      onEdit={() => setEditing(website.id)}
                      onLater={() => edit(website.id, { readLater: !website.readLater })}
                    />
                  ),
                )}
            </ul>
          </section>
        ))}
      </div>
    </PageFrame>
  );
}

type RowProps = { website: Website; onEdit: () => void; onLater: () => void };

function LinkRow({ website, onEdit, onLater }: RowProps) {
  const { title, url, note, icon, readLater } = website;
  return (
    <li className="flex items-center border-b-2 border-website-rule py-1.5">
      <button
        type="button"
        title={`Open ${url}`}
        onClick={() => void openWebsite(url).catch(console.error)}
        className="flex min-w-0 flex-1 items-start gap-2.5 rounded-button py-0.5 text-left"
      >
        {icon ? (
          <img src={icon} alt="" className="mt-0.5 size-5 shrink-0 rounded-[5px]" />
        ) : (
          <span
            aria-hidden
            className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-[5px] bg-website text-xs font-bold text-on-type uppercase"
          >
            {siteName(url)[0]}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm leading-tight font-bold wrap-anywhere">{title}</span>
          <span className="block truncate text-xs opacity-75">{note || siteName(url)}</span>
        </span>
      </button>
      <button
        type="button"
        aria-label={`Edit ${title}`}
        title="Edit"
        onClick={onEdit}
        className="grid size-9 shrink-0 place-items-center rounded-button"
      >
        <Pencil size={15} strokeWidth={2.4} aria-hidden />
      </button>
      <TickBox on={readLater} label={`Read ${title} later`} onClick={onLater} />
    </li>
  );
}

type EditProps = { website: Website; onSave: (changes: Partial<Website>) => void; onRemove: () => void };

function EditLink({ website, onSave, onRemove }: EditProps) {
  const [url, setUrl] = useState(website.url);
  const [title, setTitle] = useState(website.title);
  const [note, setNote] = useState(website.note);
  const [tags, setTags] = useState(website.tags.map((tag) => `#${tag}`).join(" "));
  const form = useRef<HTMLFormElement>(null);
  const address = toUrl(url.trim());

  useEffect(() => form.current?.scrollIntoView({ block: "nearest" }), []);

  const field = (label: string, value: string, set: (value: string) => void) => (
    <label className="text-sm font-medium">
      {label}
      <input
        type="text"
        autoComplete="off"
        value={value}
        onChange={(event) => set(event.target.value)}
        className={`${textField} mt-0.5 w-full`}
      />
    </label>
  );

  return (
    <li className="border-b-2 border-website-rule py-2.5">
      <form
        ref={form}
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!address) return;
          onSave({
            url: address,
            title: title.trim() || siteName(address),
            note: note.trim(),
            tags: toTags(tags),
          });
        }}
      >
        {field("Name", title, setTitle)}
        {field("Short note", note, setNote)}
        {field("Tags", tags, setTags)}
        {field("Link", url, setUrl)}
        {!address && <p className="text-sm font-bold">That does not look like a web address.</p>}
        <div className="flex gap-2 pt-1">
          <button type="submit" disabled={!address} className={`${bigButton} bg-todo text-on-type`}>
            Save
          </button>
          <button type="button" onClick={onRemove} className={`${bigButton} bg-surface`}>
            Remove link
          </button>
        </div>
      </form>
    </li>
  );
}
