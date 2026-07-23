import { buildTaskForest, flattenTaskForest, childProgress } from "./taskForest";
import type { Task } from "./tasks";

function task(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    status: "To Do",
    assignee: [],
    labels: [],
    dependencies: [],
    priority: null,
    createdDate: null,
    updatedDate: null,
    relPath: `tasks/${id}.md`,
    path: `/ws/tasks/${id}.md`,
    ...overrides,
  };
}

describe("buildTaskForest", () => {
  it("returns an empty forest for an empty task set", () => {
    expect(buildTaskForest([])).toEqual([]);
  });

  it("makes every task a root when none has a parent", () => {
    const tasks = [task("task-1"), task("task-2"), task("task-3")];
    const forest = buildTaskForest(tasks);
    expect(forest.map((n) => n.task.id)).toEqual(["task-1", "task-2", "task-3"]);
    expect(forest.every((n) => n.depth === 0 && n.children.length === 0)).toBe(true);
  });

  it("nests a child under its parent at depth 1, preserving order", () => {
    const tasks = [
      task("task-1"),
      task("task-1.1", { parentTaskId: "task-1" }),
      task("task-1.2", { parentTaskId: "task-1" }),
      task("task-2"),
    ];
    const forest = buildTaskForest(tasks);
    expect(forest.map((n) => n.task.id)).toEqual(["task-1", "task-2"]);

    const parent = forest[0];
    expect(parent.depth).toBe(0);
    expect(parent.children.map((n) => n.task.id)).toEqual(["task-1.1", "task-1.2"]);
    expect(parent.children.every((n) => n.depth === 1)).toBe(true);
  });

  it("nests a grandchild at depth 2", () => {
    const tasks = [
      task("task-1"),
      task("task-1.1", { parentTaskId: "task-1" }),
      task("task-1.1.1", { parentTaskId: "task-1.1" }),
    ];
    const forest = buildTaskForest(tasks);
    const child = forest[0].children[0];
    const grandchild = child.children[0];
    expect(child.task.id).toBe("task-1.1");
    expect(child.depth).toBe(1);
    expect(grandchild.task.id).toBe("task-1.1.1");
    expect(grandchild.depth).toBe(2);
  });

  it("keeps an orphan child (parent not in the set) as a root instead of dropping it", () => {
    const tasks = [task("task-2.1", { parentTaskId: "task-2" }), task("task-3")];
    const forest = buildTaskForest(tasks);
    expect(forest.map((n) => n.task.id)).toEqual(["task-2.1", "task-3"]);
    expect(forest[0].depth).toBe(0);
  });
});

describe("flattenTaskForest", () => {
  it("walks each root then its descendants before the next root", () => {
    const tasks = [
      task("task-1"),
      task("task-1.1", { parentTaskId: "task-1" }),
      task("task-1.1.1", { parentTaskId: "task-1.1" }),
      task("task-1.2", { parentTaskId: "task-1" }),
      task("task-2"),
    ];
    const flat = flattenTaskForest(buildTaskForest(tasks));
    expect(flat.map((n) => n.task.id)).toEqual([
      "task-1",
      "task-1.1",
      "task-1.1.1",
      "task-1.2",
      "task-2",
    ]);
  });

  it("returns an empty list for an empty forest", () => {
    expect(flattenTaskForest([])).toEqual([]);
  });
});

describe("childProgress", () => {
  it("returns an empty map when no task has children", () => {
    expect(childProgress([task("task-1"), task("task-2")]).size).toBe(0);
  });

  it("counts direct children by Done status, keyed by parent id", () => {
    const tasks = [
      task("task-1"),
      task("task-1.1", { parentTaskId: "task-1", status: "Done" }),
      task("task-1.2", { parentTaskId: "task-1", status: "To Do" }),
      task("task-1.3", { parentTaskId: "task-1", status: "In Progress" }),
    ];
    const counts = childProgress(tasks);
    expect(counts.get("task-1")).toEqual({ done: 1, total: 3 });
  });

  it("counts only direct children, not grandchildren, for a mid-level parent", () => {
    const tasks = [
      task("task-1"),
      task("task-1.1", { parentTaskId: "task-1", status: "Done" }),
      task("task-1.1.1", { parentTaskId: "task-1.1", status: "Done" }),
      task("task-1.1.2", { parentTaskId: "task-1.1", status: "To Do" }),
    ];
    const counts = childProgress(tasks);
    expect(counts.get("task-1")).toEqual({ done: 1, total: 1 });
    expect(counts.get("task-1.1")).toEqual({ done: 1, total: 2 });
    expect(counts.has("task-1.1.1")).toBe(false);
  });

  it("omits an orphan child's absent parent id, since the parent is not in the set", () => {
    const counts = childProgress([task("task-2.1", { parentTaskId: "task-2" })]);
    expect(counts.has("task-2")).toBe(false);
  });
});
