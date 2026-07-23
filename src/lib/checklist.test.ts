import { describe, expect, it } from "vitest";
import { linkifyCheckbox, taskCheckboxText, toggleTaskCheckbox } from "./checklist";

describe("toggleTaskCheckbox", () => {
  it("checks an unchecked item and unchecks a checked one", () => {
    const src = "- [ ] a\n- [x] b\n";
    expect(toggleTaskCheckbox(src, 0)).toBe("- [x] a\n- [x] b\n");
    expect(toggleTaskCheckbox(src, 1)).toBe("- [ ] a\n- [ ] b\n");
  });

  it("targets the Nth checkbox in document order", () => {
    const src = "- [ ] a\n- [ ] b\n- [ ] c\n";
    expect(toggleTaskCheckbox(src, 2)).toBe("- [ ] a\n- [ ] b\n- [x] c\n");
  });

  it("preserves frontmatter verbatim and excludes it from the count", () => {
    const src = "---\ntitle: T\nstatus: To Do\n---\n\n- [ ] first\n";
    expect(toggleTaskCheckbox(src, 0)).toBe(
      "---\ntitle: T\nstatus: To Do\n---\n\n- [x] first\n"
    );
  });

  it("skips checkbox-looking lines inside fenced code blocks", () => {
    const src = "```\n- [ ] not real\n```\n\n- [ ] real\n";
    expect(toggleTaskCheckbox(src, 0)).toBe(
      "```\n- [ ] not real\n```\n\n- [x] real\n"
    );
  });

  it("handles *, + and X markers and nesting", () => {
    expect(toggleTaskCheckbox("* [ ] a\n", 0)).toBe("* [x] a\n");
    expect(toggleTaskCheckbox("+ [X] a\n", 0)).toBe("+ [ ] a\n");
    expect(toggleTaskCheckbox("  - [ ] nested\n", 0)).toBe("  - [x] nested\n");
  });

  it("returns null when there is no Nth checkbox", () => {
    expect(toggleTaskCheckbox("- [ ] only\n", 1)).toBeNull();
    expect(toggleTaskCheckbox("no checkboxes here\n", 0)).toBeNull();
  });

  it("only flips the checkbox mark, not other brackets on the line", () => {
    expect(toggleTaskCheckbox("- [ ] see [x] in text\n", 0)).toBe(
      "- [x] see [x] in text\n"
    );
  });
});

describe("taskCheckboxText", () => {
  it("returns the Nth item text without marker or box", () => {
    const src = "- [ ] first item\n- [x] second item\n";
    expect(taskCheckboxText(src, 0)).toBe("first item");
    expect(taskCheckboxText(src, 1)).toBe("second item");
  });

  it("ignores frontmatter and fenced code when counting", () => {
    const src = "---\ntitle: T\n---\n\n```\n- [ ] fake\n```\n\n- [ ] real one\n";
    expect(taskCheckboxText(src, 0)).toBe("real one");
  });

  it("returns null when there is no Nth checkbox", () => {
    expect(taskCheckboxText("- [ ] only\n", 1)).toBeNull();
  });
});

describe("linkifyCheckbox", () => {
  it("replaces the item with a link, preserving indent and marker", () => {
    const src = "  - [ ] make it a task\n";
    expect(linkifyCheckbox(src, 0, "tasks/task-1.1 - Make.md", "make it a task")).toBe(
      "  - [make it a task](<tasks/task-1.1 - Make.md>)\n"
    );
  });

  it("targets only the Nth checkbox", () => {
    const src = "- [ ] keep\n- [ ] convert\n";
    expect(linkifyCheckbox(src, 1, "tasks/t.md", "convert")).toBe(
      "- [ ] keep\n- [convert](<tasks/t.md>)\n"
    );
  });

  it("returns null when there is no Nth checkbox", () => {
    expect(linkifyCheckbox("- [ ] only\n", 3, "x.md", "x")).toBeNull();
  });
});
