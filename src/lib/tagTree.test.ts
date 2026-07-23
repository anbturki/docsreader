import { buildTagTree, subtreeFileCount } from "./tagTree";
import type { MarkdownFile } from "./scan";

function file(name: string, tags: string[]): MarkdownFile {
  return {
    path: `/ws/${name}.md`,
    name: `${name}.md`,
    relPath: `${name}.md`,
    tags,
    size: 1,
  };
}

describe("buildTagTree", () => {
  it("groups flat tags as roots, sorted", () => {
    const { roots } = buildTagTree([file("a", ["zeta"]), file("b", ["alpha"])]);
    expect(roots.map((r) => r.segment)).toEqual(["alpha", "zeta"]);
  });

  it("nests slash-delimited tags under a shared parent", () => {
    const tree = buildTagTree([
      file("a", ["area/frontend"]),
      file("b", ["area/backend"]),
    ]);

    expect(tree.roots.map((r) => r.segment)).toEqual(["area"]);
    const area = tree.roots[0];
    expect(area.files).toHaveLength(0);
    expect(area.children.map((c) => c.segment)).toEqual(["backend", "frontend"]);
    expect(area.children[1].path).toBe("area/frontend");
  });

  it("keeps a parent tag's own files distinct from its children", () => {
    const tree = buildTagTree([
      file("root", ["area"]),
      file("leaf", ["area/frontend"]),
    ]);

    const area = tree.roots[0];
    expect(area.files.map((f) => f.name)).toEqual(["root.md"]);
    expect(area.children[0].files.map((f) => f.name)).toEqual(["leaf.md"]);
  });

  it("counts the whole subtree without double-counting a file", () => {
    const shared = file("shared", ["area", "area/frontend"]);
    const tree = buildTagTree([shared, file("leaf", ["area/frontend"])]);

    expect(subtreeFileCount(tree.roots[0])).toBe(2);
  });

  it("collects files with no tags as untagged", () => {
    const tree = buildTagTree([file("bare", []), file("tagged", ["x"])]);
    expect(tree.untagged.map((f) => f.name)).toEqual(["bare.md"]);
    expect(tree.roots.map((r) => r.segment)).toEqual(["x"]);
  });
});
