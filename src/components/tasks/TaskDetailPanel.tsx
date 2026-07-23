import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { ChevronUp, Maximize2, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MarkdownViewer } from "@/components/viewer/MarkdownViewer";
import { TaskHeader } from "@/components/document/TaskHeader";
import { parseFrontmatter } from "@/lib/scan";
import { linkifyCheckbox, taskCheckboxText, toggleTaskCheckbox } from "@/lib/checklist";
import { isTask } from "@/lib/taskDoc";
import { relativeHref, workspaceRelative } from "@/lib/docLink";
import { taskRelatives, doneCount } from "@/lib/taskHierarchy";
import { STATUS_STYLES } from "@/lib/taskStyles";
import type { Task } from "@/lib/tasks";
import { useTasks } from "@/hooks/useTasks";
import type { ViewSettings } from "@/lib/storage";

interface Props {
  path: string;
  rootPath: string | undefined;
  viewSettings: ViewSettings;
  // Bumped when the workspace is refreshed or a task is written, so an open
  // detail re-reads rather than showing a stale body.
  reloadSignal: number;
  onOpenFull: (path: string) => void;
  onNavigate: (absolutePath: string) => void;
  // Focus the detail pane on another task (a parent or subtask). Falls back to
  // opening it as a document when not provided.
  onSelectTask?: (absolutePath: string) => void;
  // A checkbox toggle wrote the file; let the list refresh its progress.
  onChanged: () => void;
  onClose: () => void;
}

interface Loaded {
  meta: Record<string, unknown>;
  body: string;
  title: string;
}

function basenameTitle(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? path;
  return name.replace(/\.mdx?$/i, "");
}

export function TaskDetailPanel({
  path,
  rootPath,
  viewSettings,
  reloadSignal,
  onOpenFull,
  onNavigate,
  onSelectTask,
  onChanged,
  onClose,
}: Props) {
  const [loaded, setLoaded] = useState<Loaded | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const { tasks } = useTasks(rootPath, reloadSignal);
  const { parent, children } = taskRelatives(tasks, path);
  const goToTask = onSelectTask ?? onNavigate;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const { data, content } = parseFrontmatter(await readTextFile(path));
        if (cancelled) return;
        const title =
          typeof data.title === "string" && data.title.trim() ? data.title : basenameTitle(path);
        setLoaded({ meta: data, body: content, title });
        setError(undefined);
      } catch (e) {
        if (!cancelled) {
          setLoaded(undefined);
          setError(String(e));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path, reloadSignal, reloadKey]);

  const handleToggle = useCallback(
    async (index: number) => {
      try {
        const next = toggleTaskCheckbox(await readTextFile(path), index);
        if (next === null) return;
        await writeTextFile(path, next);
        setReloadKey((k) => k + 1);
        onChanged();
      } catch (e) {
        setError(String(e));
      }
    },
    [path, onChanged]
  );

  // Promote a checklist item into a subtask: create a child task (parented to
  // this doc's task when it is one) and replace the item with a link to it.
  const handleConvert = useCallback(
    async (index: number) => {
      if (!rootPath) return;
      try {
        const raw = await readTextFile(path);
        const title = taskCheckboxText(raw, index);
        if (!title) return;
        const { data } = parseFrontmatter(raw);
        const parent =
          isTask(data, path) && typeof data.id === "string" ? data.id : undefined;
        const created = await invoke<Task>("write_task", {
          workspace: rootPath,
          title,
          parent,
        });
        const href = relativeHref(workspaceRelative(rootPath, path), created.relPath);
        const linked = linkifyCheckbox(raw, index, href, title);
        if (linked === null) return;
        await writeTextFile(path, linked);
        setReloadKey((k) => k + 1);
        onChanged();
      } catch (e) {
        setError(String(e));
      }
    },
    [path, rootPath, onChanged]
  );

  return (
    <div className="flex h-full min-h-0 flex-col" data-slot="task-detail">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">
            {loaded?.title ?? basenameTitle(path)}
          </h2>
          {loaded && <TaskHeader meta={loaded.meta} relPath={path} content={loaded.body} />}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="gap-1.5 text-muted-foreground"
            onClick={() => onOpenFull(path)}
            title="Open full"
            aria-label="Open full"
          >
            <Maximize2 className="size-3.5" />
            Open
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 text-muted-foreground"
            onClick={onClose}
            title="Hide details"
            aria-label="Hide details"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4" data-slot="task-detail-body">
        {loading && !loaded ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : loaded ? (
          <>
            {parent && <ParentLink parent={parent} onOpen={goToTask} />}
            {children.length > 0 && <SubtasksSection children={children} onOpen={goToTask} />}
            <MarkdownViewer
              content={loaded.body}
              fontFamily={viewSettings.fontFamily}
              fontSize={viewSettings.fontSize}
              codeThemeLight={viewSettings.codeThemeLight}
              codeThemeDark={viewSettings.codeThemeDark}
              currentFilePath={path}
              rootPath={rootPath}
              onNavigate={onNavigate}
              onToggleTask={handleToggle}
              onConvertTask={handleConvert}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}

function taskLabel(task: Task): string {
  return task.title?.trim() ? task.title : task.id;
}

function ParentLink({ parent, onOpen }: { parent: Task; onOpen: (path: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(parent.path)}
      className="mb-3 flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
      title={`Parent task ${parent.id}`}
    >
      <ChevronUp className="size-3.5 shrink-0" />
      <span className="truncate">{taskLabel(parent)}</span>
    </button>
  );
}

function SubtasksSection({
  children,
  onOpen,
}: {
  children: Task[];
  onOpen: (path: string) => void;
}) {
  return (
    <section className="mb-4" data-slot="subtasks">
      <h3 className="mb-1.5 flex items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
        Subtasks
        <span className="tabular-nums">
          {doneCount(children)}/{children.length}
        </span>
      </h3>
      <ul className="flex flex-col gap-1">
        {children.map((child) => (
          <li key={child.path}>
            <button
              type="button"
              onClick={() => onOpen(child.path)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-accent"
              title={child.id}
            >
              <Badge className={cn("shrink-0 border-transparent", STATUS_STYLES[child.status])}>
                {child.status}
              </Badge>
              <span className="truncate">{taskLabel(child)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
