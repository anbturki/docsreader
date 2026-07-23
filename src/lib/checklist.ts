const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;
const FENCE = /^\s*(```|~~~)/;
const CHECKBOX_LINE = /^\s*[-*+]\s+\[([ xX])\]/;
const CHECKBOX_MARK = /\[[ xX]\]/;
// Splits a checkbox item into its list prefix (indent + marker) and the text
// after the box, so a converted item keeps its original indentation.
const CHECKBOX_ITEM = /^(\s*[-*+]\s+)\[[ xX]\]\s?(.*)$/;

interface CheckboxLocation {
  head: string;
  lines: string[];
  lineIndex: number;
}

// Finds the Nth (0-based) GFM task-list checkbox in the body, counting in the
// order react-markdown renders. Frontmatter is preserved as `head` and excluded
// from the count; fenced code blocks are skipped so checkbox-looking lines in
// code do not shift the index.
function locateCheckbox(raw: string, index: number): CheckboxLocation | null {
  const fm = FRONTMATTER.exec(raw);
  const head = fm && fm.index === 0 ? raw.slice(0, fm[0].length) : "";
  const lines = raw.slice(head.length).split("\n");

  let seen = 0;
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (FENCE.test(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !CHECKBOX_LINE.test(lines[i])) continue;
    if (seen === index) return { head, lines, lineIndex: i };
    seen += 1;
  }
  return null;
}

// Flip the Nth GFM task-list checkbox. Returns null when there is no Nth box.
export function toggleTaskCheckbox(raw: string, index: number): string | null {
  const location = locateCheckbox(raw, index);
  if (!location) return null;
  const line = location.lines[location.lineIndex];
  const state = CHECKBOX_LINE.exec(line);
  if (!state) return null;
  const checked = state[1] !== " ";
  location.lines[location.lineIndex] = line.replace(CHECKBOX_MARK, checked ? "[ ]" : "[x]");
  return location.head + location.lines.join("\n");
}

// The text of the Nth checkbox item, without the list marker or the box.
export function taskCheckboxText(raw: string, index: number): string | null {
  const location = locateCheckbox(raw, index);
  if (!location) return null;
  const match = CHECKBOX_ITEM.exec(location.lines[location.lineIndex]);
  return match ? match[2].trim() : null;
}

// Replace the Nth checkbox item with a markdown link, keeping the item's
// indentation and list marker. The href is wrapped in angle brackets so a
// path containing spaces stays a valid CommonMark link destination.
export function linkifyCheckbox(
  raw: string,
  index: number,
  href: string,
  text: string
): string | null {
  const location = locateCheckbox(raw, index);
  if (!location) return null;
  const match = CHECKBOX_ITEM.exec(location.lines[location.lineIndex]);
  if (!match) return null;
  location.lines[location.lineIndex] = `${match[1]}[${text}](<${href}>)`;
  return location.head + location.lines.join("\n");
}
