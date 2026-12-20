import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Welcome, type ToolCheck } from "./Welcome";
import { Workshop } from "./Workshop";
import { CodeEditor } from "./CodeEditor";
import { projectApi } from "./projectApi";
import { checkTauriVersions } from "./tauriVersions";
import { openUrl } from "@tauri-apps/plugin-opener";
import { rustAutocomplete } from "./autocomplete";
import { ProjectTasks } from "./ProjectTasks";
import { projectRunner } from "./runner";
import { appRemote, shareOpenProject } from "./remote";
import { FirstRun } from "./setup/FirstRun";
import { Splash } from "./Splash";
import type { ToolName } from "./SetupTools";
import type { StartSteps } from "./StartProject";
import { SettingsView } from "./setup/SettingsView";
import type { ClaudeSteps, ClaudeStatus } from "./setup/ConnectClaude";
import { loadSettings, saveSettings, type Settings } from "./setup/settings";
import { addRecent, loadRecents, projectFromPath, saveRecents, type Project } from "./recentProjects";

const checkTools = () => invoke<ToolCheck>("check_tools");
const installTool = (tool: ToolName) => invoke<void>("install_tool", { tool });
const claudeSteps: ClaudeSteps = {
  status: () => invoke<ClaudeStatus>("claude_status"),
  connect: () => invoke<void>("connect_claude"),
  disconnect: () => invoke<void>("disconnect_claude"),
};
const toolSteps = { check: checkTools, install: installTool };
const startSteps: StartSteps = {
  pickFolder: async () => {
    const picked = await open({ directory: true, title: "Where should it go?" });
    return typeof picked === "string" ? picked : null;
  },
  create: (parent, name) => invoke<string>("create_project", { parent, name }),
  clone: (parent, repo) => invoke<string>("clone_project", { parent, repo }),
};

/** Shows the Welcome window until a project is open, then the workshop. */
export default function App() {
  const [recents, setRecents] = useState<Project[]>(() => loadRecents());
  const [project, setProject] = useState<Project | null>(null);
  const [settings, setSettings] = useState<Settings | null>(() => loadSettings());
  const [showSettings, setShowSettings] = useState(false);
  const [opening, setOpening] = useState(true);

  function changeSettings(s: Settings) {
    setSettings(s);
    saveSettings(s);
  }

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
  const tauriCheck = useMemo(() => (project && api ? () => checkTauriVersions(project.path, api.readFile) : undefined), [project, api]);

  // Lets the MCP connector know which project to work in.
  useEffect(() => shareOpenProject(project?.path ?? null), [project]);

  // The opening animation plays each time Hyades starts.
  if (opening) return <Splash onDone={() => setOpening(false)} />;

  // First launch: the FSE-lite setup questions.
  if (!settings) return <FirstRun onDone={changeSettings} />;

  const settingsDialog = showSettings && <SettingsView settings={settings} onChange={changeSettings} onClose={() => setShowSettings(false)} claude={claudeSteps} />;

  if (!project || !api || !runner) {
    return (
      <>
        <Welcome recents={recents} onOpenFolder={openFolder} onOpenRecent={openProject} checkTools={checkTools} installTool={installTool} onOpenSettings={() => setShowSettings(true)} start={startSteps} onOpenPath={(path) => openProject(projectFromPath(path))} />
        {settingsDialog}
      </>
    );
  }

  return (
    <>
      <Workshop
        project={project}
        api={api}
        Editor={CodeEditor}
        autocomplete={rustAutocomplete}
        runner={runner}
        remote={appRemote}
        tasks={settings.tracker === "none" ? undefined : (log) => <ProjectTasks root={project.path} onMessage={log} preferMcpPlug={settings.tracker === "plug"} />}
        onOpenSettings={() => setShowSettings(true)}
        onClose={() => setProject(null)}
        tauriCheck={tauriCheck}
        openUrl={(url) => void openUrl(url)}
        tools={toolSteps}
      />
      {settingsDialog}
    </>
  );
}
