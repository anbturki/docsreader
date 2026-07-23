import { buildTree } from "./tree";
import type { MarkdownFile } from "./scan";

function file(relPath: string, parent?: string): MarkdownFile {
  return {
    path: `/ws/${relPath}`,
    name: relPath.split("/").pop() ?? relPath,
    relPath,
    tags: [],
    parent,
    size: 1,
  };
}

function childNames(node: { children: { name: string }[] }): string[] {
  return node.children.map((c) => c.name);
}

describe("buildTree", () => {
  it("nests files under their folders with dirs sorted first", () => {
    const tree = buildTree("/ws", [
      file("zeta.md"),
      file("research/plan.md"),
      file("research/api-notes.md"),
    ]);

    expect(tree.name).toBe("ws");
    expect(tree.children.map((c) => c.name)).toEqual(["research", "zeta"]);
    const research = tree.children[0];
    expect(research.isDir).toBe(true);
    expect(research.children.map((c) => c.name)).toEqual(["api-notes", "plan"]);
  });

  it("compacts single-child folder chains into one segmented node", () => {
    const tree = buildTree("/ws", [file("a/b/c/deep.md")]);

    const merged = tree.children[0];
    expect(merged.name).toBe("a / b / c");
    expect(merged.segments).toEqual(["a", "b", "c"]);
    expect(merged.children.map((c) => c.name)).toEqual(["deep"]);
  });

  it("nests a doc under its frontmatter parent, referenced by slug", () => {
    const tree = buildTree("/ws", [
      file("overview.md"),
      file("detail.md", "overview"),
    ]);

    expect(childNames(tree)).toEqual(["overview"]);
    const overview = tree.children[0];
    expect(overview.isDir).toBe(false);
    expect(childNames(overview)).toEqual(["detail"]);
  });

  it("resolves a parent reference across folders by relative path", () => {
    const tree = buildTree("/ws", [
      file("research/overview.md"),
      file("scratch/detail.md", "research/overview.md"),
    ]);

    const research = tree.children.find((c) => c.name === "research");
    const overview = research?.children.find((c) => c.name === "overview");
    expect(childNames(overview ?? { children: [] })).toEqual(["detail"]);
    const scratch = tree.children.find((c) => c.name === "scratch");
    expect(scratch).toBeUndefined();
  });

  it("keeps the folder position when the parent reference is unresolved", () => {
    const tree = buildTree("/ws", [file("research/detail.md", "ghost")]);

    const research = tree.children.find((c) => c.name === "research");
    expect(childNames(research ?? { children: [] })).toEqual(["detail"]);
  });

  it("ignores a parent reference that would create a cycle", () => {
    const tree = buildTree("/ws", [
      file("a.md", "b"),
      file("b.md", "a"),
    ]);

    // One edge applies, the second is refused as a cycle, so exactly one
    // top-level node remains and nothing is dropped.
    const topLevel = childNames(tree);
    expect(topLevel).toHaveLength(1);
    const total = countLeaves(tree);
    expect(total).toBe(2);
  });
});

function countLeaves(node: { children: { children: unknown[] }[] }): number {
  let count = 0;
  for (const child of node.children as { children: unknown[] }[]) {
    count += 1;
    count += countLeaves(child as { children: { children: unknown[] }[] });
  }
  return count;
}
