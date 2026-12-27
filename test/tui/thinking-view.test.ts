import { describe, expect, test } from "bun:test";

import { ThinkingView } from "../../packages/zcode-tui/src/thinking-view.ts";
import { createTheme } from "../../packages/zcode-tui/src/theme.ts";

const theme = createTheme(false);

describe("live thinking preview", () => {
  test("caps wrapped streaming content to three terminal rows and keeps the tail", () => {
    const view = new ThinkingView(theme);
    view.append(`EARLY_THOUGHT_SENTINEL ${"long reasoning text ".repeat(80)} LATEST_OK`);

    for (const width of [24, 40, 80]) {
      const lines = view.render(width);
      expect(lines).toHaveLength(3);
      expect(lines.join("\n")).toContain("LATEST_OK");
      expect(lines.join("\n")).not.toContain("EARLY_THOUGHT_SENTINEL");
      expect(lines[0]).toContain("Ctrl+O");
    }
  });

  test("keeps full content available after expansion and completion", () => {
    const view = new ThinkingView(theme);
    const content = `FIRST_THOUGHT_SENTINEL\n${"reasoning detail ".repeat(40)}\nLAST_THOUGHT_SENTINEL`;
    view.append(content);

    view.setExpanded(true);
    expect(view.render(40).join("\n")).toContain("FIRST_THOUGHT_SENTINEL");
    expect(view.render(40).join("\n")).toContain("LAST_THOUGHT_SENTINEL");

    view.setExpanded(false);
    view.complete();
    expect(view.render(40)).toHaveLength(1);
    expect(view.hasHiddenContent()).toBe(true);
    view.setExpanded(true);
    expect(view.render(40).join("\n")).toContain("FIRST_THOUGHT_SENTINEL");
    expect(view.render(40).join("\n")).toContain("LAST_THOUGHT_SENTINEL");
  });
});
