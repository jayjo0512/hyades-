import { expect, it, vi } from "vitest";
import { quietFalseAlarms } from "./typescriptSetup";

it("stops false alarms about imports and React but still catches typos", () => {
  const d = { getCompilerOptions: () => ({ target: 99 }), setCompilerOptions: vi.fn(), setDiagnosticsOptions: vi.fn() };
  quietFalseAlarms([d], 4);
  expect(d.setCompilerOptions).toHaveBeenCalledWith({ target: 99, jsx: 4, allowNonTsExtensions: true });
  expect(d.setDiagnosticsOptions).toHaveBeenCalledWith({ noSemanticValidation: true, noSyntaxValidation: false, noSuggestionDiagnostics: true });
});
