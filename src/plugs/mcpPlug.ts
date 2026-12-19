import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import type { Task, TaskPlug } from "./types";

/** The Rust steps an MCP plug needs. Swappable in tests. */
export type McpPlugSteps = {
  /** The command the plug would run, or null once you've OK'd it. */
  needsOk: (id: string) => Promise<string | null>;
  approve: (id: string) => Promise<void>;
  tasks: (id: string) => Promise<Task[]>;
  confirm: (text: string) => Promise<boolean>;
};

const realSteps: McpPlugSteps = {
  needsOk: (id) => invoke<string | null>("mcp_plug_needs_ok", { id }),
  approve: (id) => invoke("approve_mcp_plug", { id }),
  tasks: (id) => invoke<Task[]>("mcp_plug_tasks", { id }),
  confirm: (text) => ask(text, { title: "Run this plug?", kind: "warning", okLabel: "Run it", cancelLabel: "Not now" }),
};

/**
 * A tracker reached through its MCP connector, set up privately in
 * plugs.json on this Mac. The Rust side starts the connector and maps its
 * answer to tasks. The first time a plug's command is about to run, you're
 * asked first, and asked again if plugs.json ever changes that command.
 */
export function mcpPlug(id: string, name: string, steps: McpPlugSteps = realSteps): TaskPlug {
  return {
    name,
    listTasks: async () => {
      const command = await steps.needsOk(id);
      if (command !== null) {
        const ok = await steps.confirm(
          `"${name}" wants to run this command on your Mac to fetch its tasks:\n\n${command}\n\nOnly say yes if you set this plug up yourself and trust it.`,
        );
        if (!ok) throw new Error(`Didn't run "${name}". Pick it again when you're ready.`);
        await steps.approve(id);
      }
      return steps.tasks(id);
    },
  };
}
