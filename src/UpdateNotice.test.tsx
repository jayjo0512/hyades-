import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UpdateNotice } from "./UpdateNotice";

describe("UpdateNotice", () => {
  it("says nothing when Hyades is up to date", async () => {
    const find = vi.fn(async () => null);
    render(<UpdateNotice find={find} />);
    await vi.waitFor(() => expect(find).toHaveBeenCalled());
    expect(screen.queryByRole("status", { name: "Hyades update" })).toBeNull();
  });

  it("offers a newer version and opens the download", async () => {
    const install = vi.fn(async () => {});
    render(<UpdateNotice find={async () => ({ version: "0.2.0", install })} />);
    expect(await screen.findByText("Hyades 0.2.0 is out")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(install).toHaveBeenCalled();
  });

  it("hides when you pick later", async () => {
    render(<UpdateNotice find={async () => ({ version: "0.2.0", install: vi.fn() })} />);
    fireEvent.click(await screen.findByRole("button", { name: "Later" }));
    expect(screen.queryByText("Hyades 0.2.0 is out")).toBeNull();
  });
});
