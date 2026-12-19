import { useEffect, useState } from "react";
import type { Entry } from "./projectApi";

type Props = {
  root: string;
  listDir: (dir: string) => Promise<Entry[]>;
  selectedPath: string | null;
  onOpenFile: (path: string) => void;
};

/** The project's files on the left. Folders load when you open them. */
export function FileTree({ root, listDir, selectedPath, onOpenFile }: Props) {
  return (
    <nav aria-label="Project files" style={{ padding: "8px 6px", overflowY: "auto", height: "100%" }}>
      <Folder dir={root} depth={0} listDir={listDir} selectedPath={selectedPath} onOpenFile={onOpenFile} />
    </nav>
  );
}

type FolderProps = Omit<Props, "root"> & { dir: string; depth: number };

function Folder({ dir, depth, listDir, selectedPath, onOpenFile }: FolderProps) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    listDir(dir).then(setEntries, () => setEntries([]));
  }, [dir, listDir]);

  if (entries === null) return null;

  return (
    <ul role={depth === 0 ? "tree" : "group"} style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {entries.map((e) => (
        <li key={e.path} role="treeitem" aria-expanded={e.is_dir ? !!open[e.path] : undefined} aria-selected={e.path === selectedPath}>
          <button
            onClick={() => (e.is_dir ? setOpen({ ...open, [e.path]: !open[e.path] }) : onOpenFile(e.path))}
            style={{
              width: "100%",
              textAlign: "left",
              border: "none",
              borderRadius: 6,
              padding: `5px 10px 5px ${10 + depth * 16}px`,
              background: e.path === selectedPath ? "var(--selected)" : "transparent",
              color: e.path === selectedPath ? "var(--text)" : "var(--text-soft)",
              fontWeight: e.path === selectedPath ? 500 : 400,
            }}
          >
            {e.is_dir ? (open[e.path] ? "▾ " : "▸ ") : ""}
            {e.name}
          </button>
          {e.is_dir && open[e.path] && (
            <Folder dir={e.path} depth={depth + 1} listDir={listDir} selectedPath={selectedPath} onOpenFile={onOpenFile} />
          )}
        </li>
      ))}
    </ul>
  );
}
