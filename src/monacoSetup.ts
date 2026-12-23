/**
 * Loads Monaco (the editor inside VS Code) from this app, never from the
 * internet, and teaches it the Hyades colors.
 */
import * as monaco from "monaco-editor";
import { loader } from "@monaco-editor/react";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import JsonWorker from "monaco-editor/language/json/json.worker?worker";
import CssWorker from "monaco-editor/language/css/css.worker?worker";
import HtmlWorker from "monaco-editor/language/html/html.worker?worker";
import { quietFalseAlarms } from "./typescriptSetup";
import TsWorker from "monaco-editor/language/typescript/ts.worker?worker";

self.MonacoEnvironment = {
  getWorker(_id: string, label: string) {
    if (label === "json") return new JsonWorker();
    if (label === "css") return new CssWorker();
    if (label === "html") return new HtmlWorker();
    if (label === "typescript" || label === "javascript") return new TsWorker();
    return new EditorWorker();
  },
};

const { typescriptDefaults, javascriptDefaults, JsxEmit } = monaco.typescript;
quietFalseAlarms([typescriptDefaults, javascriptDefaults], JsxEmit.ReactJSX);

monaco.editor.defineTheme("hyades", {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "comment", foreground: "7F89A8", fontStyle: "italic" },
    { token: "keyword", foreground: "C792EA" },
    { token: "string", foreground: "C3E88D" },
    { token: "number", foreground: "F78C6C" },
    { token: "type", foreground: "FFCB6B" },
  ],
  colors: {
    "editor.background": "#0B1020",
    "editor.lineHighlightBackground": "#111831",
    "editorLineNumber.foreground": "#5C6688",
    "editorCursor.foreground": "#F2B544",
    "editor.selectionBackground": "#24305A",
    "editorSuggestWidget.background": "#151D38",
    "editorSuggestWidget.border": "#2A3660",
    "editorSuggestWidget.selectedBackground": "#24305A",
  },
});

loader.config({ monaco });

export { monaco };
