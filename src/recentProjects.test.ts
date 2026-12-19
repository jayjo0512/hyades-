import { describe, expect, it } from "vitest";
import { addRecent, loadRecents, projectFromPath, saveRecents } from "./recentProjects";

describe("recent projects", () => {
  it("names a project after its folder", () => {
    expect(projectFromPath("/Users/jay/Projects/demo/")).toEqual({
      name: "demo",
      path: "/Users/jay/Projects/demo",
    });
  });

  it("puts the newest project first without duplicates", () => {
    const a = projectFromPath("/p/a");
    const b = projectFromPath("/p/b");
    expect(addRecent([a, b], b)).toEqual([b, a]);
  });

  it("keeps only the 8 newest projects", () => {
    let list = [] as ReturnType<typeof addRecent>;
    for (let i = 0; i < 10; i++) list = addRecent(list, projectFromPath(`/p/${i}`));
    expect(list).toHaveLength(8);
    expect(list[0].name).toBe("9");
  });

  it("remembers recents between launches", () => {
    saveRecents([projectFromPath("/p/demo")], localStorage);
    expect(loadRecents(localStorage)).toEqual([{ name: "demo", path: "/p/demo" }]);
  });

  it("starts empty when saved recents are broken", () => {
    localStorage.setItem("hyades.recentProjects", "not json");
    expect(loadRecents(localStorage)).toEqual([]);
  });
});
