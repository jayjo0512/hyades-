import { useRef } from "react";
import Editor from "@monaco-editor/react";
import "./monacoSetup";
import { languageFromPath } from "./language";

type Props = {
  path: string;
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
};

/** The code editor: Monaco, in Hyades colors. Cmd+S (Ctrl+S) saves. */
export function CodeEditor({ path, value, onChange, onSave }: Props) {
  // Monaco keeps the first function it is given, so point it at the latest one.
  const saveRef = useRef(onSave);
  saveRef.current = onSave;

  return (
    <Editor
      path={`file://${path}`}
      value={value}
      language={languageFromPath(path)}
      theme="hyades"
      onChange={(v) => onChange(v ?? "")}
      onMount={(editor, monaco) => {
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
