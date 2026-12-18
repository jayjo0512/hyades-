import { describe, expect, it, vi } from "vitest";
import { TauriTransport } from "./autocomplete";

describe("TauriTransport", () => {
  it("sends the editor's messages to rust-analyzer as JSON", async () => {
    const sendRaw = vi.fn(() => Promise.resolve());
    const t = new TauriTransport(sendRaw);
    await t.send({ jsonrpc: "2.0", id: 1, method: "initialize" });
    expect(sendRaw).toHaveBeenCalledWith('{"jsonrpc":"2.0","id":1,"method":"initialize"}');
  });

  it("holds early replies until the editor is listening", () => {
    const t = new TauriTransport(() => Promise.resolve());
    t.receive('{"id":1}');
    const listener = vi.fn();
    t.setListener(listener);
    expect(listener).toHaveBeenCalledWith({ id: 1 });
  });

  it("passes replies straight through once the editor is listening", () => {
    const t = new TauriTransport(() => Promise.resolve());
    const listener = vi.fn();
    t.setListener(listener);
    t.receive('{"id":2}');
    expect(listener).toHaveBeenCalledWith({ id: 2 });
  });

  it("tells the editor when rust-analyzer stops", () => {
    const t = new TauriTransport(() => Promise.resolve());
    const onChange = vi.fn();
    t.state.onChange(onChange);
    t.close();
    expect(onChange).toHaveBeenCalledWith({ state: "closed", error: undefined });
  });
});
