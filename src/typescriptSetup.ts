/**
 * Settings for the editor's TypeScript checker. It only sees the files you
 * have open, not the project's packages, so it would call every import and
 * every bit of React a mistake. Real typos still get a squiggle; full type
 * checking happens when you Build.
 */
type Defaults = {
  getCompilerOptions(): object;
  setCompilerOptions(options: never): void;
  setDiagnosticsOptions(options: { noSemanticValidation: boolean; noSyntaxValidation: boolean; noSuggestionDiagnostics: boolean }): void;
};

/** `jsx` is Monaco's own number for "react-jsx". */
export function quietFalseAlarms(defaults: Defaults[], jsx: number) {
  for (const d of defaults) {
    d.setCompilerOptions({ ...d.getCompilerOptions(), jsx, allowNonTsExtensions: true } as never);
    d.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false, noSuggestionDiagnostics: true });
  }
}
