import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Welcome, type ToolCheck } from "./Welcome";
import { addRecent, loadRecents, projectFromPath, saveRecents, type Project } from "./recentProjects";

const checkTools = () => invoke<ToolCheck>("check_tools");

/** Shows the Welcome window until a project is open, then the workshop. */
export default function App() {
  const [recents, setRecents] = useState<Project[]>(() => loadRecents());
  const [project, setProject] = useState<Project | null>(null);

  function openProject(p: Project) {
    const next = addRecent(recents, p);
    setRecents(next);
    saveRecents(next);
    setProject(p);
  }

  async function openFolder() {
    const picked = await open({ directory: true, title: "Open a Tauri project" });
    if (typeof picked === "string") openProject(projectFromPath(picked));
  }

  if (!project) {
    return <Welcome recents={recents} onOpenFolder={openFolder} onOpenRecent={openProject} checkTools={checkTools} />;
  }

  // The workshop (files, editor, build output) arrives in the next PR.
  return (
    <main style={{ height: "100%", display: "grid", placeItems: "center" }}>
      <p>Opened {project.name}</p>
    </main>
  );
}
