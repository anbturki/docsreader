import { DONE_STATUS, type Task } from "./tasks";

export interface TaskRelatives {
  current?: Task;
  parent?: Task;
  children: Task[];
}

// Resolves a task's place in the hierarchy from the full task list: its parent
// (via parentTaskId) and its direct children (tasks that name it as parent).
// Children come back in the list's existing order, which is already id-sorted.
export function taskRelatives(tasks: Task[], currentPath: string): TaskRelatives {
  const current = tasks.find((task) => task.path === currentPath);
  if (!current) return { children: [] };
  const parent = current.parentTaskId
    ? tasks.find((task) => task.id === current.parentTaskId)
    : undefined;
  const children = tasks.filter((task) => task.parentTaskId === current.id);
  return { current, parent, children };
}

export function doneCount(tasks: readonly Task[]): number {
  return tasks.filter((task) => task.status === DONE_STATUS).length;
}
