// Mirror of src-tauri/core/src/tasks.rs: the TASK_STATUSES / TASK_PRIORITIES
// closed sets and the TaskSummary struct (serialized camelCase). Keep in
// lockstep with the Rust source of truth; tasks.test.ts asserts the arrays match.
export const TASK_STATUSES = ["To Do", "In Progress", "Done"] as const;
export const TASK_PRIORITIES = ["high", "medium", "low"] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const DONE_STATUS: TaskStatus = "Done";

export interface Task {
  id: string;
  title: string | null;
  status: TaskStatus;
  assignee: string[];
  labels: string[];
  dependencies: string[];
  priority: TaskPriority | null;
  // Id of the parent task ("task-4" for child "task-4.1"), when this is a
  // subtask. Absent from the backend payload for a top-level task.
  parentTaskId?: string;
  // Ids of direct children, derived by the backend at read time. Omitted from
  // the payload when the task has none, so read it as `subtasks ?? []`.
  subtasks?: string[];
  createdDate: string | null;
  updatedDate: string | null;
  relPath: string;
  path: string;
}
