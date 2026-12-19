/**
 * Autocomplete: connects the editor to rust-analyzer through the Rust side.
 *
 * Monaco's built-in language client sends messages; we hand them to the
 * Rust side (`lsp_send`), and rust-analyzer's replies come back as
 * `lsp-message` events.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

type Message = Record<string, unknown>;
type State = { state: "connecting" } | { state: "open" } | { state: "closed"; error: Error | undefined };
type Listener<T> = (value: T) => void;

/** The message pipe Monaco's language client expects. */
export class TauriTransport {
  private listener: Listener<Message> | undefined;
  private waiting: Message[] = [];
  private stateValue: State = { state: "open" };
  private stateListeners = new Set<Listener<State>>();

  constructor(private sendRaw: (json: string) => Promise<void>) {}

  get state() {
    return {
      value: this.stateValue,
      onChange: (l: Listener<State>) => {
        this.stateListeners.add(l);
        return { dispose: () => this.stateListeners.delete(l) };
      },
    };
  }

  send(message: Message): Promise<void> {
    return this.sendRaw(JSON.stringify(message));
  }

  setListener(listener: Listener<Message> | undefined) {
    this.listener = listener;
    if (listener) for (const m of this.waiting.splice(0)) listener(m);
  }

  /** A reply from rust-analyzer. Held until Monaco is listening. */
  receive(json: string) {
    const message = JSON.parse(json) as Message;
    if (this.listener) this.listener(message);
    else this.waiting.push(message);
  }

  close() {
    this.stateValue = { state: "closed", error: undefined };
    for (const l of this.stateListeners) l(this.stateValue);
  }

  toString() {
    return "Hyades rust-analyzer bridge";
  }
}

export type AutocompleteStatus = "starting" | "ready" | "missing" | "installing" | "failed" | "restart";

export type Autocomplete = {
  /** Starts rust-analyzer for this project. */
  start: (root: string) => Promise<AutocompleteStatus>;
  /** The Install button: adds rust-analyzer through rustup. */
  install: () => Promise<void>;
};

/**
 * Monaco's language client can't be swapped to a new project once it's
 * running, so for now autocomplete follows the first project opened after
 * launch. Opening another one asks for a restart (a known 0.1 limit).
 */
let startedFor: string | null = null;

/** The real thing, used by the app. */
export const rustAutocomplete: Autocomplete = {
  async start(root) {
    if (startedFor === root) return "ready";
    if (startedFor !== null) return "restart";

    const tools = await invoke<{ rust_analyzer: boolean }>("check_tools");
    if (!tools.rust_analyzer) return "missing";

    await invoke("lsp_start", { root });
    const transport = new TauriTransport((message) => invoke("lsp_send", { message }));
    await listen<string>("lsp-message", (e) => transport.receive(e.payload));
    await listen("lsp-closed", () => transport.close());

    const { monaco } = await import("./monacoSetup");
    new monaco.lsp.MonacoLspClient(transport as never);
    startedFor = root;
    return "ready";
  },
  install: () => invoke("install_rust_analyzer"),
};
