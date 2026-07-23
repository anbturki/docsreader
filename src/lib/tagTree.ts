import type { MarkdownFile } from "./scan";

// Tags nest on this delimiter ("area/frontend" -> area > frontend). A scan of
// every registered workspace found no existing tag using it, and it matches the
// nested-tag convention users know from Obsidian and ClickUp.
export const TAG_HIERARCHY_DELIMITER = "/";

export interface TagNode {
  // Last path segment, e.g. "frontend" for the tag "area/frontend".
  segment: string;
  // Full tag as written in frontmatter, e.g. "area/frontend".
  path: string;
  // Files carrying exactly this tag (not its descendants).
  files: MarkdownFile[];
  children: TagNode[];
}

export interface TagTree {
  roots: TagNode[];
  untagged: MarkdownFile[];
}

export function buildTagTree(files: MarkdownFile[]): TagTree {
  const roots: TagNode[] = [];
  const untagged: MarkdownFile[] = [];

  for (const file of files) {
    const tags = normalizedTags(file.tags);
    if (tags.length === 0) {
      untagged.push(file);
      continue;
    }
    for (const tag of tags) {
      addTaggedFile(roots, tag, file);
    }
  }

  sortNodes(roots);
  return { roots, untagged };
}

// Distinct files carried by a tag and every tag nested under it, so a parent
// group reports the reach of its subtree rather than only its direct files.
export function subtreeFileCount(node: TagNode): number {
  const seen = new Set<string>();
  collectPaths(node, seen);
  return seen.size;
}

function collectPaths(node: TagNode, seen: Set<string>): void {
  for (const file of node.files) seen.add(file.path);
  for (const child of node.children) collectPaths(child, seen);
}

function normalizedTags(tags: string[]): string[] {
  return tags.map((tag) => tag.trim()).filter((tag) => tag.length > 0);
}

function addTaggedFile(roots: TagNode[], tag: string, file: MarkdownFile): void {
  const segments = tag
    .split(TAG_HIERARCHY_DELIMITER)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
  if (segments.length === 0) return;

  let siblings = roots;
  let pathSoFar = "";
  segments.forEach((segment, index) => {
    pathSoFar = pathSoFar ? `${pathSoFar}${TAG_HIERARCHY_DELIMITER}${segment}` : segment;
    const node = findOrCreate(siblings, segment, pathSoFar);
    if (index === segments.length - 1) {
      node.files.push(file);
    }
    siblings = node.children;
  });
}

function findOrCreate(siblings: TagNode[], segment: string, path: string): TagNode {
  const existing = siblings.find((node) => node.segment === segment);
  if (existing) return existing;
  const created: TagNode = { segment, path, files: [], children: [] };
  siblings.push(created);
  return created;
}

function sortNodes(nodes: TagNode[]): void {
  nodes.sort((a, b) => a.segment.toLowerCase().localeCompare(b.segment.toLowerCase()));
  for (const node of nodes) sortNodes(node.children);
}
