import { listen } from "@tauri-apps/api/event";

/** A click in the Mac menu bar. `key` changes every time, so the same item twice still counts. */
export type MenuCommand = { id: string; key: number };

/** Something that tells you about menu clicks. Swappable in tests. */
export type MenuBus = (onItem: (id: string) => void) => () => void;

/** The real menu bar: the Rust side sends a "menu" event with the item's id. */
export const appMenu: MenuBus = (onItem) => {
  let off: (() => void) | undefined;
  let gone = false;
  listen<string>("menu", (e) => onItem(e.payload)).then((unlisten) => (gone ? unlisten() : (off = unlisten)), () => {});
  return () => {
    gone = true;
    off?.();
  };
};

/** True when you're typing in a plain text box (not the code editor). */
export function typingInTextBox(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el.closest(".monaco-editor")) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}

/** Undo or redo in a plain text box. */
export function textBoxHistory(id: "undo" | "redo") {
  document.execCommand(id);
}
