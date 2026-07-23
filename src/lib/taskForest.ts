import type { Task } from "./tasks";
import { rollupProgress, type AcProgress } from "./taskDoc";

export interface TaskNode {
  task: Task;
  children: TaskNode[];
  depth: number;
}

const NO_OWN_PROGRESS: AcProgress = { done: 0, total: 0 };

// Nests tasks under the task named by their parentTaskId, when that parent is
// present in the input. A task whose parent is absent (filtered out, or the
// task simply has none) becomes a root instead of being dropped. Sibling
// order follows the input, which is already id-sorted.
export function buildTaskForest(tasks: Task[]): TaskNode[] {
  const nodeById = new Map<string, TaskNode>(
    tasks.map((task) => [task.id, { task, children: [], depth: 0 }])
  );

  const roots: TaskNode[] = [];
  for (const node of nodeById.values()) {
    const parent = node.task.parentTaskId ? nodeById.get(node.task.parentTaskId) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  setDepths(roots, 0);
  return roots;
}

function setDepths(nodes: TaskNode[], depth: number): void {
  for (const node of nodes) {
    node.depth = depth;
    setDepths(node.children, depth + 1);
  }
}

// Depth-first, pre-order: each node immediately followed by its own
// descendants, so a caller can render an indented tree from a flat list.
export function flattenTaskForest(nodes: TaskNode[]): TaskNode[] {
  const flat: TaskNode[] = [];
  for (const node of nodes) {
    flat.push(node);
    flat.push(...flattenTaskForest(node.children));
  }
  return flat;
}

// Direct-child status counts for every task that has children, keyed by
// parent id: done is the count of children whose status is Done, total is
// the child count. Shared by the list view's rolled-up row progress and the
// board's subtasks badge so both read the hierarchy the same way.
export function childProgress(tasks: Task[]): Map<string, AcProgress> {
  const counts = new Map<string, AcProgress>();
  for (const node of flattenTaskForest(buildTaskForest(tasks))) {
    if (node.children.length === 0) continue;
    counts.set(
      node.task.id,
      rollupProgress(
        NO_OWN_PROGRESS,
        node.children.map((child) => child.task)
      )
    );
  }
  return counts;
}
