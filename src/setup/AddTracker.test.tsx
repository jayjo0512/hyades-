import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AddTracker, previewTasks, type Scout, type TaskMapping, type TrackerSteps } from "./AddTracker";

const mapping: TaskMapping = { list: "cards", id: "number", title: "title", id_prefix: "", id_width: 0, skip_field: "column", skip_values: ["Done"] };
const cairnScout: Scout = {
  tools: ["read_board", "read_ideas"],
  tool: "read_board",
  fields: ["number", "title", "column"],
  mapping,
  sample: [
    { number: "170", title: "Symlink fix", column: "Done" },
    { number: "175", title: "Add a tracker", column: "Doing" },
  ],
  total: 2,
  problem: null,
};

function fakeSteps(): TrackerSteps & { list: { id: string; name: string }[] } {
  const list: { id: string; name: string }[] = [];
  return {
    list,
    added: vi.fn(async () => [...list]),
    candidates: vi.fn(async () => [{ name: "cairn", command_line: "/usr/local/bin/cairn --mcp", added: false }]),
    scout: vi.fn(async () => cairnScout),
    add: vi.fn(async (name: string) => void list.push({ id: name, name })),
    remove: vi.fn(async (id: string) => void list.splice(list.findIndex((p) => p.id === id), 1)),
  };
}

describe("Add a tracker", () => {
  it("previews tasks and leaves out done ones", () => {
    expect(previewTasks(cairnScout.sample, { ...mapping, id_prefix: "CRN-" })).toEqual([{ id: "CRN-175", title: "Add a tracker" }]);
  });

  it("plugs in one of Claude's connectors in a few clicks", async () => {
    const steps = fakeSteps();
    const onAdded = vi.fn();
    render(<AddTracker steps={steps} onAdded={onAdded} />);
    fireEvent.click(await screen.findByRole("button", { name: "Add a tracker" }));
    expect(await screen.findByText("/usr/local/bin/cairn --mcp")).toBeTruthy(); // you see what runs first
    fireEvent.click(screen.getByRole("button", { name: /cairn/ }));
    expect(await screen.findByText("Add a tracker", { selector: "span" })).toBeTruthy(); // the preview
    fireEvent.change(screen.getByLabelText("Number starts with"), { target: { value: "CRN-" } });
    expect(screen.getByText("CRN-175")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add cairn" }));
    expect(await screen.findByText(/cairn is plugged in/)).toBeTruthy();
    expect(steps.add).toHaveBeenCalledWith("cairn", "read_board", { ...mapping, id_prefix: "CRN-" });
    expect(onAdded).toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Unplug" })).toBeTruthy();
  });

  it("looks again when you pick a different tool", async () => {
    const steps = fakeSteps();
    render(<AddTracker steps={steps} onAdded={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Add a tracker" }));
    fireEvent.click(await screen.findByRole("button", { name: /cairn/ }));
    fireEvent.change(await screen.findByLabelText("Tasks come from"), { target: { value: "read_ideas" } });
    await vi.waitFor(() => expect(steps.scout).toHaveBeenLastCalledWith("cairn", "read_ideas"));
  });

  it("says so when Claude has no connectors yet", async () => {
    const steps = { ...fakeSteps(), candidates: vi.fn(async () => []) };
    render(<AddTracker steps={steps} onAdded={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Add a tracker" }));
    expect(await screen.findByText(/doesn't have any connectors/)).toBeTruthy();
  });

  it("won't add until the preview shows tasks", async () => {
    const steps = { ...fakeSteps(), scout: vi.fn(async () => ({ ...cairnScout, sample: [], problem: "That tool answers in plain words" })) };
    render(<AddTracker steps={steps} onAdded={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Add a tracker" }));
    fireEvent.click(await screen.findByRole("button", { name: /cairn/ }));
    expect(await screen.findByText(/plain words/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Add cairn" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
