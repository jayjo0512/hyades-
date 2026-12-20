import { useEffect, useRef } from "react";
import type { editor as MonacoEditor } from "monaco-editor";
import Editor from "@monaco-editor/react";
import "./monacoSetup";
import { languageFromPath } from "./language";
import type { EditorCommand } from "./Workshop";

type Props = {
  path: string;
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  goTo?: { line: number; column: number; key: number };
  command?: EditorCommand;
};

/** Monaco's own action for each Edit menu item. */
const ACTIONS: Record<EditorCommand["name"], string> = {
  find: "actions.find",
  replace: "editor.action.startFindReplaceAction",
  goToLine: "editor.action.gotoLine",
  comment: "editor.action.commentLine",
  undo: "undo",
  redo: "redo",
};

/** The code editor: Monaco, in Hyades colors. Cmd+S (Ctrl+S) saves. */
export function CodeEditor({ path, value, onChange, onSave, goTo, command }: Props) {
  // Monaco keeps the first function it is given, so point it at the latest one.
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);

  // Jump to a line, e.g. after clicking an error in Build output.
  useEffect(() => {
    const ed = editorRef.current;
    if (!ed || !goTo) return;
    ed.revealLineInCenter(goTo.line);
    ed.setPosition({ lineNumber: goTo.line, column: goTo.column });
    ed.focus();
  }, [goTo?.key, path]);

  // A click in the Edit menu (Find, Undo, Go to Line…).
  useEffect(() => {
    const ed = editorRef.current;
    if (!ed || !command) return;
    ed.focus();
    const action = ACTIONS[command.name];
    if (command.name === "undo" || command.name === "redo") ed.trigger("menu", action, null);
    else void ed.getAction(action)?.run();
  }, [command?.key]);

  return (
    <Editor
      path={`file://${path}`}
      value={value}
      language={languageFromPath(path)}
      theme="hyades"
      onChange={(v) => onChange(v ?? "")}
      onMount={(editor, monaco) => {
        editorRef.current = editor;
        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current());
      }}
      options={{
        fontFamily: '"SF Mono", "JetBrains Mono", Menlo, monospace',
        fontSize: 13,
        lineHeight: 22,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        padding: { top: 12 },
        automaticLayout: true,
      }}
    />
  );
}
