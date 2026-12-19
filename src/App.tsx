import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Welcome, type ToolCheck } from "./Welcome";
import { Workshop } from "./Workshop";
import { CodeEditor } from "./CodeEditor";
import { projectApi } from "./projectApi";
import { rustAutocomplete } from "./autocomplete";
import { ProjectTasks } from "./ProjectTasks";
import { projectRunner } from "./runner";
import { appRemote, shareOpenProject } from "./remote";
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

  const api = useMemo(() => (project ? projectApi(project.path) : null), [project]);
  const runner = useMemo(() => (project ? projectRunner(project.path) : null), [project]);

  // Lets the MCP connector know which project to work in.
  useEffect(() => shareOpenProject(project?.path ?? null), [project]);

  if (!project || !api || !runner) {
    return <Welcome recents={recents} onOpenFolder={openFolder} onOpenRecent={openProject} checkTools={checkTools} />;
  }

  return <Workshop project={project} api={api} Editor={CodeEditor} autocomplete={rustAutocomplete}
      runner={runner}
      remote={appRemote}
      tasks={(log) => <ProjectTasks root={project.path} onMessage={log} />}
      onClose={() => setProject(null)} />;
}
