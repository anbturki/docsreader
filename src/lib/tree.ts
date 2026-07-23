import type { MarkdownFile } from "./scan";

export interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: TreeNode[];
  file?: MarkdownFile;
  segments?: string[];
}

export function buildTree(
  root: string,
  files: MarkdownFile[],
  options: { compact?: boolean } = {}
): TreeNode {
  const rootNode: TreeNode = {
    name: rootName(root),
    path: root,
    isDir: true,
    children: [],
  };

  for (const file of files) {
    const parts = file.relPath.split(/[\\/]/).filter(Boolean);
    let current = rootNode;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLeaf = i === parts.length - 1;
      if (isLeaf) {
        current.children.push({
          name: stripMdExtension(part),
          path: file.path,
          isDir: false,
          children: [],
          file,
        });
      } else {
        let next = current.children.find((c) => c.isDir && c.name === part);
        if (!next) {
          next = {
            name: part,
            path: parts.slice(0, i + 1).join("/"),
            isDir: true,
            children: [],
          };
          current.children.push(next);
        }
        current = next;
      }
    }
  }

  applyParentOverrides(rootNode, files);
  sortNode(rootNode);

  if (options.compact !== false) {
    rootNode.children = rootNode.children.map(compactNode);
  }

  return rootNode;
}

interface FileNodeIndex {
  byKey: Map<string, TreeNode>;
  parentOf: Map<TreeNode, TreeNode>;
}

// Re-home every doc that declares a frontmatter `parent` under the referenced
// doc node, so the tree reflects logical hierarchy rather than only folder
// layout. The folder position stays the default when no parent is declared or
// the reference cannot be resolved.
function applyParentOverrides(rootNode: TreeNode, files: MarkdownFile[]): void {
  const declared = files.filter((file) => file.parent?.trim());
  if (declared.length === 0) return;

  const index = indexFileNodes(rootNode);
  for (const file of declared) {
    const child = index.byKey.get(file.relPath);
    const target = resolveParentNode(file.parent as string, index.byKey);
    if (!child || !target || target === child) continue;
    // Skip a reference that would fold a node under its own descendant.
    if (isDescendant(target, child, index.parentOf)) continue;
    detachNode(child, index.parentOf);
    target.children.push(child);
    index.parentOf.set(child, target);
  }

  pruneEmptyDirectories(rootNode);
}

// A folder node exists only because it held markdown; if re-parenting moved its
// last doc elsewhere, the empty folder is noise and is dropped.
function pruneEmptyDirectories(node: TreeNode): void {
  node.children = node.children.filter((child) => {
    if (!child.isDir) return true;
    pruneEmptyDirectories(child);
    return child.children.length > 0;
  });
}

function indexFileNodes(rootNode: TreeNode): FileNodeIndex {
  const byKey = new Map<string, TreeNode>();
  const parentOf = new Map<TreeNode, TreeNode>();
  const visit = (node: TreeNode) => {
    for (const child of node.children) {
      parentOf.set(child, node);
      if (!child.isDir && child.file) {
        registerKeys(byKey, child.file.relPath, child);
      }
      visit(child);
    }
  };
  visit(rootNode);
  return { byKey, parentOf };
}

// A doc can be referenced by its full relative path, that path without the
// markdown extension, or its bare slug (filename stem). First writer wins so a
// duplicate slug resolves deterministically; the unambiguous relPath is always
// available for the collision case.
function registerKeys(byKey: Map<string, TreeNode>, relPath: string, node: TreeNode): void {
  const normalized = relPath.replace(/\\/g, "/");
  for (const key of [normalized, stripMdExtension(normalized), slugOf(normalized)]) {
    if (!byKey.has(key)) byKey.set(key, node);
  }
}

function resolveParentNode(
  ref: string,
  byKey: Map<string, TreeNode>
): TreeNode | undefined {
  const normalized = ref.trim().replace(/\\/g, "/");
  return (
    byKey.get(normalized) ??
    byKey.get(stripMdExtension(normalized)) ??
    byKey.get(slugOf(normalized))
  );
}

function slugOf(relPath: string): string {
  const base = relPath.split("/").filter(Boolean).pop() ?? relPath;
  return stripMdExtension(base);
}

function detachNode(node: TreeNode, parentOf: Map<TreeNode, TreeNode>): void {
  const container = parentOf.get(node);
  if (!container) return;
  container.children = container.children.filter((child) => child !== node);
}

function isDescendant(
  node: TreeNode,
  ancestor: TreeNode,
  parentOf: Map<TreeNode, TreeNode>
): boolean {
  let current = parentOf.get(node);
  while (current) {
    if (current === ancestor) return true;
    current = parentOf.get(current);
  }
  return false;
}

function compactNode(node: TreeNode): TreeNode {
  const compactedChildren = node.children.map(compactNode);
  let merged: TreeNode = { ...node, children: compactedChildren };
  let segments: string[] = merged.segments ?? [merged.name];

  while (
    merged.isDir &&
    merged.children.length === 1 &&
    merged.children[0].isDir
  ) {
    const child = merged.children[0];
    segments = [...segments, ...(child.segments ?? [child.name])];
    merged = {
      ...child,
      segments,
      name: segments.join(" / "),
    };
  }

  if (segments.length > 1) {
    merged.segments = segments;
  }

  return merged;
}

function sortNode(node: TreeNode) {
  node.children.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
  });
  for (const child of node.children) {
    if (child.children.length) sortNode(child);
  }
}

function rootName(p: string): string {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || p;
}

function stripMdExtension(name: string): string {
  return name.replace(/\.mdx?$/i, "");
}
