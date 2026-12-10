import { expect, test } from "bun:test";
import { join } from "node:path";
import { ScenarioWorkspace } from "./harness/scenario-workspace.ts";
import { TerminalSession } from "./harness/terminal-session.ts";

const command = [process.execPath, join(import.meta.dir, "fixtures/provider-management.ts")];

async function openProvider(session: TerminalSession): Promise<void> {
  await session.waitForScreen("fixture ready", /fixture\/model/u);
  await session.sendAndWait("/settings\r", "settings", /ZCode settings/u);
  await session.sendAndWait("\r", "providers in settings", /Add provider/u);
  session.send("Fixture provider");
  await session.settle();
  await session.sendAndWait("\r", "provider actions", /Models and capabilities/u);
}

async function closeSettings(session: TerminalSession, levels: number): Promise<void> {
  for (let index = 0; index < levels; index++) {
    session.send("\x1b");
    await session.settle();
  }
  await session.exit();
}

async function openModel(session: TerminalSession): Promise<void> {
  await session.sendAndWait("\x1b[B\r", "model actions", /Model configuration/u);
  await session.sendAndWait("\r", "model form", /Context window \(tokens\)/u);
}

test("provider settings keeps all connection fields in one masked form and preserves cancel", async () => {
  await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-provider-form-" });
  await using session = TerminalSession.start({ command, workspace });
  const apiKey = "replacement-key-for-test";
  await openProvider(session);
  await session.sendAndWait("\r", "provider form", /Provider settings · Fixture provider/u);
  expect(session.screenText()).toContain("API format");
  expect(session.screenText()).toContain("API endpoint");
  session.send("\t\t\t" + apiKey);
  await session.settle();
  expect(session.screenText()).not.toContain(apiKey);
  session.send("\x1b");
  await session.waitForScreen("discarded provider form", /Models and capabilities/u);
  expect(await workspace.readRuntimeJournal()).not.toContain("provider-saved");
  await session.sendAndWait("\r", "provider form again", /Provider settings · Fixture provider/u);
  session.send("\t\t\t" + apiKey + "\x13");
  await session.waitForScreen("provider save completed", /^(?![\s\S]*Replace API key)[\s\S]*Models and capabilities/u);
  expect(await workspace.readRuntimeJournal()).toContain(apiKey);
  expect(session.historyText()).not.toContain(apiKey);
  expect(session.historyText()).not.toContain("old-key-hidden");
  await closeSettings(session, 3);
}, 20_000);

for (const display of ["regular", "fullscreen"] as const) {
  test("model form saves web search, preserves hidden fields and cancels drafts in " + display, async () => {
    await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-model-form-" });
    await using session = TerminalSession.start({ command, workspace, env: { PROVIDER_TEST_DISPLAY: display }, cols: 84, rows: 24 });
    await openProvider(session);
    await session.sendAndWait("\x1b[B\r", "model list", /Add model/u);
    await openModel(session);
    session.send("\t128000");
    await session.settle();
    session.send("\x1b");
    await session.waitForScreen("discarded model form", /Models ·/u);
    expect(await workspace.readRuntimeJournal()).not.toContain("provider-model-saved");
    await openModel(session);
    expect(session.screenText()).not.toContain("128000");
    session.send("\t128000\t\t ");
    await session.settle();
    session.send("\x1b[B\x1b[B\x1b[B\x1b[B\x1b[B");
    await session.waitForScreen("web search control in small terminal", /Native web search/u);
    session.send("\x1b[C\x13");
    await session.waitForScreen("model save completed", /Models ·/u);
    const journal = await workspace.readRuntimeJournal();
    expect(journal).toContain('"supportsNativeWebSearch":true');
    expect(journal).toContain('"contextWindow":128000');
    expect(journal).toContain('"supportsAudio":true');
    expect(journal).toContain('"map":"{}"');
    expect(journal).toContain('"smart":true');
    await closeSettings(session, 4);
  }, 25_000);
}

test("adding a model opens a full panel and commits capabilities atomically after validation", async () => {
  await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-add-model-form-" });
  await using session = TerminalSession.start({ command, workspace });
  await openProvider(session);
  await session.sendAndWait("\x1b[B\r", "model list", /Add model/u);
  await session.sendAndWait("\r", "new model form", /Model ID/u);
  session.send("new-model\t");
  await session.waitForScreen("model defaults loaded", /200000/u);
  session.send("\t0\x13");
  await session.waitForScreen("inline validation error", /positive integer/u);
  expect(await workspace.readRuntimeJournal()).not.toContain("provider-model-added");
  expect(session.screenText()).toContain("Add model · Fixture provider");
  session.send("\x01\x0b64000\t\t ");
  await session.settle();
  session.send("\x1b[B\x1b[B\x1b[B\x1b[B\x1b[B\x1b[C\x13");
  await session.waitForScreen("new model committed", /Models ·/u);
  const journal = await workspace.readRuntimeJournal();
  expect(journal).toContain('"modelId":"new-model"');
  expect(journal).toContain('"contextWindow":64000');
  expect(journal).toContain('"supportsNativeWebSearch":true');
  expect(journal).not.toContain("provider-model-saved");
  await closeSettings(session, 4);
}, 25_000);

test("new provider setup uses a single form and keeps validation errors in place", async () => {
  await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-add-provider-form-" });
  await using session = TerminalSession.start({ command, workspace });
  await session.waitForScreen("fixture ready", /fixture\/model/u);
  await session.sendAndWait("/settings\r", "settings", /ZCode settings/u);
  await session.sendAndWait("\r", "providers", /Add provider/u);
  await session.sendAndWait("\r", "provider template selection", /Choose provider type/u);
  await session.sendAndWait("\r", "connection setup form", /API format/u);
  expect(session.screenText()).toContain("Provider name");
  expect(session.screenText()).toContain("API endpoint");
  expect(session.screenText()).toContain("API key");
  session.send("New endpoint\t\thttps://endpoint.example/v1\x13");
  await session.waitForScreen("missing key validation", /Enter an API key/u);
  expect(session.screenText()).toContain("New endpoint");
  expect(await workspace.readRuntimeJournal()).not.toContain("provider-created");
  session.send("new-provider-test-key\x13");
  await session.waitForScreen("provider created", /^(?![\s\S]*API endpoint)[\s\S]*Add provider/u);
  const journal = await workspace.readRuntimeJournal();
  expect(journal).toContain('"providerName":"New endpoint"');
  expect(journal).toContain('"apiType":"openai-chat-completions"');
  expect(journal).toContain('"baseUrl":"https://endpoint.example/v1"');
  expect(session.historyText()).not.toContain("new-provider-test-key");
  await closeSettings(session, 2);
}, 20_000);

test("model form restores editable overrides and switches to manual configuration without losing required fields", async () => {
  await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-model-manual-form-" });
  await using session = TerminalSession.start({ command, workspace });
  await openProvider(session);
  await session.sendAndWait("\x1b[B\r", "model list", /Add model/u);
  await openModel(session);
  session.send(" ");
  await session.waitForScreen("manual model defaults populated", /200000/u);
  session.send("\x13");
  await session.waitForScreen("manual model saved", /Models ·/u);
  const manualJournal = await workspace.readRuntimeJournal();
  expect(manualJournal).toContain('"smart":false');
  expect(manualJournal).toContain('"supportsPdf":false');
  expect(manualJournal).toContain('"max":32768');
  expect(manualJournal).toContain('"values":["low","high"]');
  expect(manualJournal).not.toContain('"supportsText"');
  await openModel(session);
  session.send("\t\t\t\t\r\x13");
  await session.waitForScreen("restored model saved", /Models ·/u);
  const journal = await workspace.readRuntimeJournal();
  expect(journal).toContain('"config":{}');
  expect(journal).toContain('"smart":true');
  await closeSettings(session, 4);
}, 20_000);
