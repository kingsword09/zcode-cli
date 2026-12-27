import { test } from "bun:test";
import { join } from "node:path";
import { ScenarioWorkspace } from "./harness/scenario-workspace.ts";
import { TerminalSession } from "./harness/terminal-session.ts";

function startClipboardSession(workspace: ScenarioWorkspace, mode: "image" | "text" | "unavailable"): TerminalSession {
  return TerminalSession.start({
    command: [process.execPath, join(import.meta.dir, "fixtures/clipboard-paste.ts")],
    workspace,
    env: { ZCODE_TEST_CLIPBOARD_MODE: mode }
  });
}

test("Ctrl+V attaches clipboard images before considering text", async () => {
  await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-clipboard-image-" });
  await using session = startClipboardSession(workspace, "image");
  await session.waitForScreen("ready", /Ask a task/u);

  session.send("\x16");
  await session.waitForScreen("image attached", /1 image attached/u);
  await session.assertScreenExcludes("clipboard text was not inserted", /Clipboard text/u);
  await session.sendAndWait("Inspect image\r", "image prompt sent", /Sent: Inspect image with clipboard image/u);
  await session.exit();
}, 20_000);

test("Alt+V attaches an image from the clipboard", async () => {
  await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-clipboard-alt-v-" });
  await using session = startClipboardSession(workspace, "image");
  await session.waitForScreen("ready", /Ask a task/u);

  session.send("\x1bv");
  await session.waitForScreen("image attached", /1 image attached/u);
  await session.sendAndWait("Inspect image\r", "image prompt sent", /Sent: Inspect image with clipboard image/u);
  await session.exit();
}, 20_000);

test("Ctrl+V inserts clipboard text and terminal bracketed paste remains native", async () => {
  await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-clipboard-text-" });
  await using session = startClipboardSession(workspace, "text");
  await session.waitForScreen("ready", /Ask a task/u);

  session.send("\x16");
  await session.waitForScreen("clipboard text inserted", /Clipboard text/u);
  await session.sendAndWait("\r", "clipboard text sent", /Sent: Clipboard text/u);

  session.send("\x1b[200~Terminal pasted text\x1b[201~");
  await session.waitForScreen("terminal paste inserted", /Terminal pasted text/u);
  await session.sendAndWait("\r", "terminal paste sent", /Sent: Terminal pasted text/u);
  await session.exit();
}, 20_000);

test("clipboard shortcuts report when the runtime has no clipboard provider", async () => {
  await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-clipboard-missing-" });
  await using session = startClipboardSession(workspace, "unavailable");
  await session.waitForScreen("ready", /Ask a task/u);

  session.send("\x1bv");
  await session.waitForScreen("image provider unavailable", /Clipboard image support is unavailable/u);
  session.send("\x16");
  await session.waitForScreen("clipboard provider unavailable", /Clipboard access is unavailable/u);
  await session.exit();
}, 20_000);
