/** Which language the editor should color a file as, from its name. */
export function languageFromPath(path: string): string {
  const name = path.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  const ext = name.includes(".") ? name.split(".").pop()! : "";
  const byExt: Record<string, string> = {
    rs: "rust",
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    jsx: "javascript",
    json: "json",
    css: "css",
    html: "html",
    md: "markdown",
    toml: "ini",
    svelte: "html",
    vue: "html",
  };
  return byExt[ext] ?? "plaintext";
}
