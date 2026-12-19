import { describe, expect, it, vi } from "vitest";
import { findUpdateFrom, isNewer } from "./updates";

const releases = (list: object[]) => (async () => new Response(JSON.stringify(list))) as unknown as typeof fetch;

describe("Hyades updates", () => {
  it("compares versions", () => {
    expect(isNewer("v0.2.0", "0.1.0")).toBe(true);
    expect(isNewer("v0.1.0", "0.1.0")).toBe(false);
    expect(isNewer("v0.10.0", "0.9.0")).toBe(true);
  });

  it("finds a newer release and opens its download page", async () => {
    const open = vi.fn(async () => {});
    const update = await findUpdateFrom("0.1.0", releases([{ tag_name: "v0.2.0", html_url: "https://github.com/jayjo0512/hyades-/releases/tag/v0.2.0" }]), open);
    expect(update?.version).toBe("0.2.0");
    await update?.install();
    expect(open).toHaveBeenCalledWith("https://github.com/jayjo0512/hyades-/releases/tag/v0.2.0");
  });

  it("says nothing when this copy is the newest", async () => {
    expect(await findUpdateFrom("0.2.0", releases([{ tag_name: "v0.2.0", html_url: "x" }]), vi.fn())).toBeNull();
  });

  it("skips draft releases you haven't published", async () => {
    expect(await findUpdateFrom("0.1.0", releases([{ tag_name: "v0.3.0", html_url: "x", draft: true }]), vi.fn())).toBeNull();
  });

  it("says nothing when GitHub can't be reached", async () => {
    const down = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    expect(await findUpdateFrom("0.1.0", down, vi.fn())).toBeNull();
  });
});
