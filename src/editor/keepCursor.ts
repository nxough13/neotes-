import { Extension } from "@tiptap/react";
import { Plugin } from "@tiptap/pm/state";

/**
 * Clicking an empty line from outside the text, such as from the title, makes the browser drop the
 * cursor. The editor puts it back only when the click moved its own selection, so when that was
 * already on this line the page had the focus but no cursor, and typing went nowhere.
 */
export const KeepCursor = Extension.create({
  name: "keepCursor",
  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        handleDOMEvents: {
          click(view) {
            const cursor = view.dom.ownerDocument.getSelection();
            if (view.hasFocus() && !cursor?.rangeCount) view.focus();
            return false;
          },
        },
      },
    }),
  ],
});
