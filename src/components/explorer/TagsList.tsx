import { useMemo, useState } from "react";
import { ChevronRight, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MarkdownFile } from "@/lib/scan";
import { buildTagTree, subtreeFileCount, type TagNode } from "@/lib/tagTree";
import { EntryContextMenu } from "./EntryContextMenu";
import { SIDEBAR_ROW, sidebarRowState, fileOpenHandlers } from "./sidebarRow";

interface Props {
  files: MarkdownFile[];
  selectedPath: string | undefined;
  onSelect: (path: string) => void;
  onOpenInNewTab: (path: string) => void;
  onOpenInOtherPane?: (path: string) => void;
  isPinned: (path: string) => boolean;
  onTogglePin: (path: string) => void;
}

interface RowHandlers {
  selectedPath: string | undefined;
  onSelect: (path: string) => void;
  onOpenInNewTab: (path: string) => void;
  onOpenInOtherPane?: (path: string) => void;
  isPinned: (path: string) => boolean;
  onTogglePin: (path: string) => void;
}

const INDENT_STEP_PX = 12;
const BASE_INDENT_PX = 12;

function rowIndent(depth: number) {
  return { paddingLeft: BASE_INDENT_PX + depth * INDENT_STEP_PX };
}

export function TagsList({ files, ...handlers }: Props) {
  const tree = useMemo(() => buildTagTree(files), [files]);

  if (tree.roots.length === 0 && tree.untagged.length === 0) {
    return <p className="px-4 py-6 text-sm text-muted-foreground">No files yet.</p>;
  }

  if (tree.roots.length === 0) {
    return (
      <p className="px-4 py-6 text-sm text-muted-foreground">
        No tags found. Add YAML frontmatter with a tags field.
      </p>
    );
  }

  return (
    <div className="flex flex-col py-2">
      {tree.roots.map((node) => (
        <TagGroup key={node.path} node={node} depth={0} {...handlers} />
      ))}
      {tree.untagged.length > 0 && (
        <UntaggedGroup files={tree.untagged} {...handlers} />
      )}
    </div>
  );
}

interface TagGroupProps extends RowHandlers {
  node: TagNode;
  depth: number;
}

function TagGroup({ node, depth, ...handlers }: TagGroupProps) {
  const [open, setOpen] = useState(true);
  return (
    <section>
      <button
        onClick={() => setOpen((prev) => !prev)}
        style={rowIndent(depth)}
        className={cn(SIDEBAR_ROW, "pr-3 text-muted-foreground hover:text-foreground")}
        aria-expanded={open}
        title={`#${node.path}`}
      >
        <ChevronRight
          className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")}
        />
        <span className="truncate font-medium">#{node.segment}</span>
        <span className="text-xs">{subtreeFileCount(node)}</span>
      </button>
      {open && (
        <>
          {node.children.map((child) => (
            <TagGroup key={child.path} node={child} depth={depth + 1} {...handlers} />
          ))}
          <ul>
            {node.files.map((file) => (
              <TagFileRow key={file.path} file={file} depth={depth + 1} {...handlers} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function UntaggedGroup({ files, ...handlers }: { files: MarkdownFile[] } & RowHandlers) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <button
        onClick={() => setOpen((prev) => !prev)}
        style={rowIndent(0)}
        className={cn(SIDEBAR_ROW, "pr-3 text-muted-foreground hover:text-foreground")}
        aria-expanded={open}
      >
        <ChevronRight
          className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")}
        />
        <span className="truncate font-medium">untagged</span>
        <span className="text-xs">{files.length}</span>
      </button>
      {open && (
        <ul>
          {files.map((file) => (
            <TagFileRow key={file.path} file={file} depth={1} {...handlers} />
          ))}
        </ul>
      )}
    </section>
  );
}

interface TagFileRowProps extends RowHandlers {
  file: MarkdownFile;
  depth: number;
}

function TagFileRow({
  file,
  depth,
  selectedPath,
  onSelect,
  onOpenInNewTab,
  onOpenInOtherPane,
  isPinned,
  onTogglePin,
}: TagFileRowProps) {
  return (
    <li>
      <EntryContextMenu
        path={file.path}
        isFile
        onOpenInNewTab={onOpenInNewTab}
        onOpenInOtherPane={onOpenInOtherPane}
        pinned={isPinned(file.path)}
        onTogglePin={onTogglePin}
      >
        <button
          {...fileOpenHandlers(file.path, onSelect, onOpenInNewTab)}
          style={rowIndent(depth)}
          className={cn(SIDEBAR_ROW, "pr-3", sidebarRowState(file.path === selectedPath))}
          title={file.relPath}
        >
          <FileText className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{file.title || file.name}</span>
        </button>
      </EntryContextMenu>
    </li>
  );
}
