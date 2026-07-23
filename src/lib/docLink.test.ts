import { relativeHref, workspaceRelative } from "./docLink";

describe("workspaceRelative", () => {
  it("strips the workspace root and normalizes separators", () => {
    expect(workspaceRelative("/ws", "/ws/tasks/task-1 - P.md")).toBe("tasks/task-1 - P.md");
    expect(workspaceRelative("/ws/", "/ws/a.md")).toBe("a.md");
    expect(workspaceRelative("C:\\ws", "C:\\ws\\notes\\x.md")).toBe("notes/x.md");
  });

  it("returns the normalized path when it is outside the root", () => {
    expect(workspaceRelative("/ws", "/other/a.md")).toBe("/other/a.md");
  });
});

describe("relativeHref", () => {
  it("links two docs in the same folder by bare filename", () => {
    expect(relativeHref("tasks/task-1 - P.md", "tasks/task-1.1 - C.md")).toBe(
      "task-1.1 - C.md"
    );
  });

  it("walks up and over for a different folder", () => {
    expect(relativeHref("research/plan.md", "tasks/t.md")).toBe("../tasks/t.md");
  });

  it("links from a root-level doc into a subfolder", () => {
    expect(relativeHref("readme.md", "tasks/t.md")).toBe("tasks/t.md");
  });

  it("walks up multiple levels", () => {
    expect(relativeHref("a/b/deep.md", "tasks/t.md")).toBe("../../tasks/t.md");
  });
});
