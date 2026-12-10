import { expect, test } from "bun:test";
import { join } from "node:path";

import { ScenarioWorkspace } from "./harness/scenario-workspace.ts";
import { TerminalSession } from "./harness/terminal-session.ts";

const command = [process.execPath, join(import.meta.dir, "fixtures/provider-management.ts")];

test("TUI replaces a provider key without revealing the prior or new secret", async () => {
  await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-provider-manager-" });
  await using session = TerminalSession.start({ command, workspace });
  const apiKey = "replacement-key-for-test";
  await session.waitForScreen("provider manager fixture", /fixture\/model/u);
  await session.sendAndWait("/provider\r", "provider list", /Fixture provider/u);
  session.send("Fixture provider");
  await session.settle();
  await session.sendAndWait("\r", "provider actions", /API key/u);
  await session.sendAndWait("\r", "API key actions", /Replace API key/u);
  await session.sendAndWait("\r", "masked key input", /API key/u);
  await session.sendAndWait(apiKey + "\r", "saved API key", /API key configured/u);
  const deadline = Date.now() + 3000;
  while (!(await workspace.readRuntimeJournal()).includes("provider-saved") && Date.now() < deadline) await Bun.sleep(20);
  const history = session.historyText();
  expect(history).not.toContain(apiKey);
  expect(history).not.toContain("old-key-hidden");
  expect(await workspace.readRuntimeJournal()).toContain(apiKey);
  session.send("\x1b");
  await session.settle();
  session.send("\x1b");
  await session.settle();
  await session.exit();
}, 20_000);

for (const display of ["regular", "fullscreen"] as const) {
  test("TUI saves model settings and cancels drafts in " + display, async () => {
    await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-model-settings-" });
    await using session = TerminalSession.start({ command, workspace, env: { PROVIDER_TEST_DISPLAY: display } });
    await session.waitForScreen("fixture ready", /fixture\/model/u);
    await session.sendAndWait("/provider\r", "provider manager", /Fixture provider/u);
    session.send("Fixture provider");
    await session.settle();
    await session.sendAndWait("\r", "provider actions", /API endpoint/u);
    await session.sendAndWait("\x1b[B\x1b[B\r", "model list", /Add model ID/u);
    await session.sendAndWait("\x1b[B\r", "model actions", /Model settings/u);
    await session.sendAndWait("\r", "model draft", /Save model settings/u);
    await session.sendAndWait("\x1b[B\x1b[B\r", "context field", /Enter a positive integer/u);
    await session.sendAndWait("\x01\x0b128000\r", "context draft", /128000/u);
    session.send("\x1b");
    await session.waitForScreen("back after cancel", /Models ·/u);
    expect(await workspace.readRuntimeJournal()).not.toContain("provider-model-saved");
    await session.sendAndWait("\x1b[B\r", "model actions again", /Model settings/u);
    await session.sendAndWait("\r", "fresh draft", /Save model settings/u);
    expect(session.screenText()).not.toContain("128000");
    await session.sendAndWait("\x1b[B\x1b[B\r", "context again", /Enter a positive integer/u);
    await session.sendAndWait("\x01\x0b128000\r", "context changed", /128000/u);
    await session.sendAndWait("\r", "model saved", /Models ·/u);
    const journal = await workspace.readRuntimeJournal();
    expect(journal).toContain("provider-model-saved");
    expect(journal).toContain('"contextWindow":128000');
    expect(journal).toContain('"smart":true');
    session.send("\x1b");
    await session.settle();
    session.send("\x1b");
    await session.settle();
    session.send("\x1b");
    await session.settle();
    await session.exit();
  }, 25_000);
}
