import { useId } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { TaskStatus } from "@/lib/tasks";
import { rollupProgress, type AcProgress } from "@/lib/taskDoc";
import { flattenTaskForest, type TaskNode } from "@/lib/taskForest";
import { STATUS_STYLES } from "@/lib/taskStyles";
import { TaskListColumnHeader } from "./TaskListColumnHeader";
import { TaskListRow } from "./TaskListRow";

interface Props {
  status: TaskStatus;
  nodes: TaskNode[];
  collapsed: boolean;
  onToggle: () => void;
  progress: Map<string, AcProgress>;
  selectedPath: string | undefined;
  onOpen: (path: string) => void;
  onOpenInNewTab: (path: string) => void;
  onOpenInOtherPane?: (path: string) => void;
  advancingIds?: ReadonlySet<string>;
}

export function TaskListGroup({
  status,
  nodes,
  collapsed,
  onToggle,
  progress,
  selectedPath,
  onOpen,
  onOpenInNewTab,
  onOpenInOtherPane,
  advancingIds,
}: Props) {
  const listId = useId();
  const rows = flattenTaskForest(nodes);

  return (
    <section data-task-group={status} className="flex flex-col">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        aria-controls={listId}
        aria-label={groupLabel(status, nodes.length)}
        className="flex items-center gap-2 px-3 py-1 text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ChevronRight
          aria-hidden
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            !collapsed && "rotate-90"
          )}
        />
        <Badge className={cn("border-transparent", STATUS_STYLES[status])}>{status}</Badge>
        <span className="tabular-nums text-xs text-muted-foreground">{nodes.length}</span>
      </button>
      {!collapsed && (
        <div id={listId}>
          <TaskListColumnHeader />
          <ul className="flex flex-col divide-y divide-border/70">
            {rows.map((node) => (
              <li key={node.task.path}>
                <TaskListRow
                  task={node.task}
                  depth={node.depth}
                  progress={rowProgress(node, progress)}
                  selected={node.task.path === selectedPath}
                  advancing={advancingIds?.has(node.task.id) ?? false}
                  onOpen={onOpen}
                  onOpenInNewTab={onOpenInNewTab}
                  onOpenInOtherPane={onOpenInOtherPane}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// A leaf's own acceptance-criteria progress, unchanged. A parent's progress
// unites that with its direct children's status, so a subtask marked Done
// counts toward its parent's total without editing the parent's body.
function rowProgress(node: TaskNode, progress: Map<string, AcProgress>): AcProgress {
  const own = progress.get(node.task.path) ?? { done: 0, total: 0 };
  return rollupProgress(
    own,
    node.children.map((child) => child.task)
  );
}

function groupLabel(status: TaskStatus, count: number): string {
  return `${status}, ${count} task${count === 1 ? "" : "s"}`;
}
