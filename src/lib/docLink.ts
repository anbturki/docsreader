// Path helpers for linking one workspace doc to another. Everything is treated
// as POSIX-style ("/") since markdown links use forward slashes regardless of
// the host OS.

// A doc's path relative to its workspace root, e.g.
// "/ws/tasks/task-1 - Parent.md" under "/ws" -> "tasks/task-1 - Parent.md".
export function workspaceRelative(root: string, absolutePath: string): string {
  const normalizedRoot = root.replace(/\\/g, "/").replace(/\/+$/, "");
  const normalizedPath = absolutePath.replace(/\\/g, "/");
  if (normalizedPath.startsWith(`${normalizedRoot}/`)) {
    return normalizedPath.slice(normalizedRoot.length + 1);
  }
  return normalizedPath;
}

// A relative link from the doc at `fromRel` to the doc at `toRel`, both
// workspace-relative. Two docs in the same folder link by bare filename; a
// different folder walks up with "..".
export function relativeHref(fromRel: string, toRel: string): string {
  const fromDir = fromRel.split("/").slice(0, -1);
  const toParts = toRel.split("/");

  let shared = 0;
  while (
    shared < fromDir.length &&
    shared < toParts.length - 1 &&
    fromDir[shared] === toParts[shared]
  ) {
    shared += 1;
  }

  const up = new Array(fromDir.length - shared).fill("..");
  const down = toParts.slice(shared);
  return [...up, ...down].join("/");
}
