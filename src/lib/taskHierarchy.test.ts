import { taskRelatives, doneCount } from "./taskHierarchy";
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

describe("taskRelatives", () => {
  const tasks: Task[] = [
    task("task-1"),
    task("task-1.1", { parentTaskId: "task-1", status: "Done" }),
    task("task-1.2", { parentTaskId: "task-1" }),
    task("task-2"),
  ];

  it("finds a parent's direct children", () => {
    const { current, parent, children } = taskRelatives(tasks, "/ws/tasks/task-1.md");
    expect(current?.id).toBe("task-1");
    expect(parent).toBeUndefined();
    expect(children.map((c) => c.id)).toEqual(["task-1.1", "task-1.2"]);
  });

  it("finds a child's parent and its (empty) children", () => {
    const { current, parent, children } = taskRelatives(tasks, "/ws/tasks/task-1.1.md");
    expect(current?.id).toBe("task-1.1");
    expect(parent?.id).toBe("task-1");
    expect(children).toEqual([]);
  });

  it("returns no relatives for an unknown path", () => {
    expect(taskRelatives(tasks, "/ws/tasks/ghost.md")).toEqual({ children: [] });
  });

  it("counts Done children", () => {
    const { children } = taskRelatives(tasks, "/ws/tasks/task-1.md");
    expect(doneCount(children)).toBe(1);
  });
});
