import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Workshop, type EditorProps } from "./Workshop";
import type { ProjectApi } from "./projectApi";

// A stand-in for Monaco: a plain text box with a Save button.
function FakeEditor({ value, onChange, onSave }: EditorProps) {
  return (
    <div>
      <textarea aria-label="code" value={value} onChange={(e) => onChange(e.target.value)} />
      <button onClick={onSave}>Save</button>
    </div>
  );
}

function fakeApi(): ProjectApi {
  return {
    listDir: () => Promise.resolve([{ name: "lib.rs", path: "/p/lib.rs", is_dir: false }]),
    readFile: () => Promise.resolve("fn main() {}"),
    writeFile: vi.fn(() => Promise.resolve()),
  };
}

const project = { name: "demo", path: "/p" };

describe("Workshop", () => {
  it("opens a file in the editor with its own tab", async () => {
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "lib.rs" }));
    expect(await screen.findByDisplayValue("fn main() {}")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "lib.rs" })).toBeTruthy();
  });

  it("marks unsaved changes and saves them", async () => {
    const api = fakeApi();
    render(<Workshop project={project} api={api} Editor={FakeEditor} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "lib.rs" }));
    fireEvent.change(await screen.findByLabelText("code"), { target: { value: "fn main() { run() }" } });
    expect(screen.getByLabelText("unsaved changes")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved lib.rs")).toBeTruthy();
    expect(api.writeFile).toHaveBeenCalledWith("/p/lib.rs", "fn main() { run() }");
    expect(screen.queryByLabelText("unsaved changes")).toBeNull();
  });

  it("closes a file's tab", async () => {
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "lib.rs" }));
    fireEvent.click(await screen.findByRole("button", { name: "Close lib.rs" }));
    expect(screen.getByText("Pick a file on the left to start.")).toBeTruthy();
  });
});
