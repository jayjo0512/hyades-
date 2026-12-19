import { invoke } from "@tauri-apps/api/core";
import type { Task, TaskPlug } from "./types";

/**
 * A tracker reached through its MCP connector, set up privately in
 * plugs.json on this Mac. The Rust side starts the connector and maps its
 * answer to tasks; this just asks for them.
 */
export function mcpPlug(id: string, name: string, ask = (plugId: string) => invoke<Task[]>("mcp_plug_tasks", { id: plugId })): TaskPlug {
  return { name, listTasks: () => ask(id) };
}
