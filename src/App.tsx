import { useEffect, useMemo, useRef, useState } from "react";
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
import { TrustQuestion, trustSteps } from "./TrustQuestion";
import type { ToolName } from "./SetupTools";
import type { StartSteps } from "./StartProject";
import { SettingsView } from "./setup/SettingsView";
import type { ClaudeSteps, ClaudeStatus } from "./setup/ConnectClaude";
import type { Scout, TrackerSteps, Candidate } from "./setup/AddTracker";
import { loadSettings, saveSettings, type Settings } from "./setup/settings";
import { appMenu, textBoxHistory, type MenuBus, type MenuCommand } from "./menu";
import { addRecent, loadRecents, projectFromPath, saveRecents, type Project } from "./recentProjects";

const checkTools = () => invoke<ToolCheck>("check_tools");
const installTool = (tool: ToolName) => invoke<void>("install_tool", { tool });
const claudeSteps: ClaudeSteps = {
  status: () => invoke<ClaudeStatus>("claude_status"),
  connect: () => invoke<void>("connect_claude"),
  disconnect: () => invoke<void>("disconnect_claude"),
};
const trackerSteps: TrackerSteps = {
  added: () => invoke("list_mcp_plugs"),
  candidates: () => invoke<Candidate[]>("tracker_candidates"),
  scout: (name, tool) => invoke<Scout>("scout_tracker", { name, tool: tool ?? null }),
  add: (name, tool, tasks) => invoke<void>("add_tracker", { name, tool, tasks }),
  remove: (id) => invoke<void>("remove_tracker", { id }),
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
export default function App({ menuBus = appMenu }: { menuBus?: MenuBus } = {}) {
  const [recents, setRecents] = useState<Project[]>(() => loadRecents());
  const [project, setProject] = useState<Project | null>(null);
  // Whether the open project may run code. "ask" shows the question, "look" is read-only.
  const [trust, setTrust] = useState<{ path: string; answer: "yes" | "ask" | "look" } | null>(null);
  const [settings, setSettings] = useState<Settings | null>(() => loadSettings());
  const [showSettings, setShowSettings] = useState(false);
  const [opening, setOpening] = useState(true);
  // Bumped when a tracker is added or removed, so the Tasks panel reloads its plugs.
  const [plugsVersion, setPlugsVersion] = useState(0);
  const [menu, setMenu] = useState<MenuCommand | null>(null);
  const [startWith, setStartWith] = useState<{ kind: "new" | "clone"; key: number } | null>(null);
  const [recheckKey, setRecheckKey] = useState(0);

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

  useEffect(() => {
    if (!project) return setTrust(null);
    let live = true;
    const answer = (a: "yes" | "ask") => live && setTrust({ path: project.path, answer: a });
    trustSteps.check(project.path).then((ok) => answer(ok ? "yes" : "ask"), () => answer("ask"));
    return () => {
      live = false;
    };
  }, [project]);

  const api = useMemo(() => (project ? projectApi(project.path) : null), [project]);
  const runner = useMemo(() => (project ? projectRunner(project.path) : null), [project]);
  const tauriCheck = useMemo(() => (project && api ? () => checkTauriVersions(project.path, api.readFile) : undefined), [project, api]);

  // The Mac menu bar. App-wide items are done here; the rest go to the workshop.
  const onMenu = useRef<(id: string) => void>(() => {});
  onMenu.current = (id: string) => {
    const key = Date.now();
    switch (id) {
      case "new_project":
      case "clone":
        setProject(null);
        setShowSettings(false);
        return setStartWith({ kind: id === "clone" ? "clone" : "new", key });
      case "open_folder": return void openFolder();
      case "close_project": return setProject(null);
      case "settings": return setShowSettings(true);
      case "check_updates": return window.dispatchEvent(new CustomEvent("hyades:check-updates"));
    }
    if (project && trust?.path === project.path && trust.answer !== "ask") return setMenu({ id, key });
    if (id === "undo" || id === "redo") return textBoxHistory(id);
    if (id === "set_up_mac") setRecheckKey(key);
  };
  useEffect(() => menuBus((id) => onMenu.current(id)), [menuBus]);

  // Lets the MCP connector know which project to work in.
  useEffect(() => shareOpenProject(project?.path ?? null), [project]);

  // The opening animation plays each time Hyades starts.
  if (opening) return <Splash onDone={() => setOpening(false)} />;

  // First launch: the FSE-lite setup questions.
  if (!settings) return <FirstRun onDone={changeSettings} />;

  const settingsDialog = showSettings && <SettingsView settings={settings} onChange={changeSettings} onClose={() => setShowSettings(false)} claude={claudeSteps} trackers={trackerSteps} onTrackersChanged={() => setPlugsVersion((v) => v + 1)} />;

  if (!project || !api || !runner) {
    return (
      <>
        <Welcome recents={recents} onOpenFolder={openFolder} onOpenRecent={openProject} checkTools={checkTools} installTool={installTool} onOpenSettings={() => setShowSettings(true)} start={startSteps} onOpenPath={(path) => openProject(projectFromPath(path))} startWith={startWith} recheckKey={recheckKey} />
        {settingsDialog}
      </>
    );
  }

  // Nothing from the project is loaded until we know if you trust it.
  if (trust?.path !== project.path) return settingsDialog || null;
  const trustIt = async () => {
    await trustSteps.trust(project.path);
    setTrust({ path: project.path, answer: "yes" });
  };
  if (trust.answer === "ask") {
    return (
      <>
        <TrustQuestion key={project.path} project={project} onTrust={trustIt} onLook={() => setTrust({ path: project.path, answer: "look" })} onCancel={() => setProject(null)} />
        {settingsDialog}
      </>
    );
  }
  const lookOnly = trust.answer === "look";

  return (
    <>
      <Workshop
        key={project.path}
        onAskTrust={lookOnly ? () => setTrust({ path: project.path, answer: "ask" }) : undefined}
        project={project}
        api={api}
        Editor={CodeEditor}
        autocomplete={rustAutocomplete}
        runner={runner}
        remote={appRemote}
        tasks={lookOnly || settings.tracker === "none" ? undefined : (log) => <ProjectTasks key={plugsVersion} root={project.path} onMessage={log} preferMcpPlug={settings.tracker === "plug"} />}
        onOpenSettings={() => setShowSettings(true)}
        onClose={() => setProject(null)}
        tauriCheck={tauriCheck}
        openUrl={(url) => void openUrl(url)}
        tools={toolSteps}
        menu={menu}
      />
      {settingsDialog}
    </>
  );
}
