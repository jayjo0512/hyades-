import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChangesView } from "./ChangesView";

const diffs: Record<string, string> = {
  "src/lib.rs": "@@ -1,1 +1,1 @@\n-old line\n+new line",
  "src/new.rs": "@@ -0,0 +1,1 @@\n+fn main() {}",
};

function view(onSend = vi.fn()) {
  return render(
    <ChangesView
      changed={[{ path: "src/lib.rs", status: "modified" }, { path: "src/new.rs", status: "added" }]}
      fileDiff={(p) => Promise.resolve(diffs[p])}
      message="Make it better"
      onMessage={vi.fn()}
      busy={false}
      onSend={onSend}
      onClose={vi.fn()}
    />,
  );
}

describe("ChangesView", () => {
  it("lists every changed file and shows the first one's lines", async () => {
    view();
    expect(screen.getByRole("button", { name: /src\/lib.rs/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /src\/new.rs/ })).toBeTruthy();
    expect(await screen.findByText("new line")).toBeTruthy();
    expect(screen.getByText("old line")).toBeTruthy();
  });

  it("switches to another file's changes", async () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: /src\/new.rs/ }));
    expect(await screen.findByText("fn main() {}")).toBeTruthy();
  });

  it("sends from the review screen", () => {
    const onSend = vi.fn();
    view(onSend);
    fireEvent.click(screen.getByRole("button", { name: "Commit, push & open PR" }));
    expect(onSend).toHaveBeenCalled();
  });
});
