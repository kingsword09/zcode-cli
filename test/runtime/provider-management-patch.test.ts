import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "acorn";
import { hasRuntimeProviderManagement, patchRuntimeProviderManagement } from "../../scripts/runtime-provider-management-patch.ts";
import { runtimePatchPlan } from "../../scripts/sync-runtime.ts";
import { runtimeTestEnv } from "../fixtures/runtime-env.ts";

const vendorPath = new URL("../../vendor/zcode.cjs", import.meta.url);

test("the native provider config service is exposed through an idempotent TUI bridge", async () => {
  const runtime = await readFile(vendorPath, "utf8");
  const patched = patchRuntimeProviderManagement(runtime);
  expect(hasRuntimeProviderManagement(patched)).toBe(true);
  expect(patchRuntimeProviderManagement(patched)).toBe(patched);
  expect(patched).toContain("providerConfigService:u.configService");
  expect(patched).toContain("savePersonalProviderOverlay");
  expect(patched).toContain("createPersonalProvider");
  expect(patched).toContain("savePersonalModelDraft");
  expect(() => parse(patched, { ecmaVersion: "latest", allowReturnOutsideFunction: true })).not.toThrow();
  const plan = runtimePatchPlan.find(item => item.id === "model-catalog-reload")!;
  const synced = plan.apply(runtime);
  expect(plan.apply(synced)).toBe(synced);
  expect(synced).toContain("readProviderConfig:");
  expect(synced).toContain("saveProviderModelConfig:");
});

/** Load the real native services and the actual injected TUI bridge, without starting an LLM session. */
test("provider bridge persists native mutations, validates drafts, preserves keys and rejects stale edits", async () => {
  const directory = await mkdtemp(join(tmpdir(), "zcode-provider-bridge-"));
  try {
    const source = await readFile(vendorPath, "utf8");
    const id = "[A-Za-z_$][\\w$]*";
    const symbol = (name: string) => new RegExp('r\\((' + id + '),"' + name + '"\\)').exec(source)![1]!;
    const queryLabel = source.indexOf('"attachTuiAppQueries"');
    const query = [...source.slice(0, queryLabel).matchAll(new RegExp('(' + id + ')=r\\(\\(' + id + ',' + id + '\\)=>\\{', "gu"))].at(-1)![1]!;
    const registry = new RegExp('(' + id + ')=class[^{}]{0,150}\\{static\\{r\\(this,"NodeProviderRegistryRuntime"\\)').exec(source)![1]!;
    const initialize = (marker: string) => [...source.slice(0, source.indexOf(marker)).matchAll(new RegExp('(' + id + ')=V\\(\\(\\)=>\\{', "gu"))].at(-1)![1]!;
    const queryInit = initialize(query + "=r(");
    const registryInit = initialize(registry + "=class");
    const main = symbol("main");
    const runtime = source.replace(new RegExp(main + '\\(\\);async function ' + main), "async function " + main)
      + "\n" + queryInit + "();" + registryInit + "();module.exports={attach:" + query + ",Registry:" + registry + "};\n";
    const runtimeFile = join(directory, "native.cjs");
    await writeFile(runtimeFile, runtime);
    const probeFile = join(directory, "probe.cjs");
    const vendor = Bun.fileURLToPath(vendorPath);
    await writeFile(probeFile, `
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const Module = require("node:module");
const path = require("node:path");
const nativeModule = new Module(${JSON.stringify(vendor)});
nativeModule.filename = ${JSON.stringify(vendor)};
nativeModule.paths = Module._nodeModulePaths(path.dirname(nativeModule.filename));
nativeModule._compile(require("node:fs").readFileSync(${JSON.stringify(runtimeFile)}, "utf8"), nativeModule.filename);
const { attach, Registry } = nativeModule.exports;
(async () => {
  const native = new Registry({zcodeBuiltinFilePath:process.env.ZCODE_BUILTIN_PROVIDER_CONFIG_FILE,personalFilePath:process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE,personalPollingIntervalMs:false});
  await native.start();
  let defaultModel;
  const current = {providerConfigService:native.configService,runtime:native,modelSelectionConfigRepository:{read:async()=>defaultModel}};
  const bridge = {$zReadProviderRegistryRuntime:async()=>current};
  attach(bridge,async()=>({}));
  const read = async()=>{await native.registryService.refresh("test");return await bridge.readProviderConfig()};
  try {
    await bridge.createProvider({providerName:"Local test",apiKey:"fixture-private-key",apiType:"openai-chat-completions",baseUrl:"https://example.test/v1"});
    let snapshot = await read();
    let provider = snapshot.providers.find(p=>p.providerName==="Local test");
    assert.ok(provider);
    const providerId=provider.providerId;
    assert.equal(provider.apiKeyConfigured,true);
    assert.equal(provider.config.access.apiKey,"");
    assert.ok(!JSON.stringify(snapshot).includes("fixture-private-key"));
    const addRevision=snapshot.revision;
    const beforeInvalidAdd=await fs.readFile(process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE,"utf8");
    await assert.rejects(()=>bridge.addProviderModel(providerId,"invalid-model",{properties:{contextWindow:-1}},true,addRevision));
    assert.equal(await fs.readFile(process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE,"utf8"),beforeInvalidAdd,"Invalid model creation must not persist membership");
    await bridge.addProviderModel(providerId,"configured-model",{properties:{contextWindow:64000,supportsNativeWebSearch:true}},true,addRevision);
    snapshot=await read();
    const added=snapshot.effectiveProviders.find(p=>p.providerId===providerId).models.find(m=>m.modelId==="configured-model");
    assert.equal(added.config.properties.contextWindow,64000);
    assert.equal(added.config.properties.supportsNativeWebSearch,true);
    await assert.rejects(()=>bridge.addProviderModel(providerId,"stale-model",{},true,addRevision),/changed elsewhere/);
    const resolved=await bridge.resolveProviderModelConfig(providerId,"configured-model");
    assert.equal(resolved.modelId,"configured-model");
    assert.equal(resolved.inheritedConfig.properties.supportsNativeWebSearch,false);
    await bridge.deleteProviderModel(providerId,"configured-model");
    await bridge.addProviderModel(providerId,"custom-model");
    await assert.rejects(()=>bridge.addProviderModel(providerId,"custom-model"));
    snapshot=await read();
    assert.ok(snapshot.effectiveProviders.find(p=>p.providerId===providerId).models.some(m=>m.modelId==="custom-model"));
    const revision=snapshot.revision;
    await bridge.saveProviderModelConfig({providerId,modelId:"custom-model",config:{properties:{contextWindow:123456,inputFormat:{supportsImage:true}}},smart:true,revision});
    await assert.rejects(()=>bridge.saveProviderModelConfig({providerId,modelId:"custom-model",config:{properties:{contextWindow:999}},smart:true,revision}),/revision conflict/);
    snapshot=await read();
    const model=snapshot.effectiveProviders.find(p=>p.providerId===providerId).models.find(m=>m.modelId==="custom-model");
    assert.equal(model.config.properties.contextWindow,123456);
    assert.equal(model.config.properties.inputFormat.supportsImage,true);
    await assert.rejects(()=>bridge.saveProviderModelConfig({providerId,modelId:"custom-model",config:{properties:{contextWindow:-1}},smart:true,revision:snapshot.revision}));
    const savedBefore=await fs.readFile(process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE,"utf8");
    await assert.rejects(()=>bridge.saveProviderModelConfig({providerId,modelId:"custom-model",config:{optionSpecs:{reasoningLevel:{map:"bad expression ("}}},smart:true,revision:snapshot.revision}));
    assert.equal(await fs.readFile(process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE,"utf8"),savedBefore);
    const providerRevision=(await read()).revision;
    await bridge.saveProviderConfig({providerId,providerName:"Renamed test",config:{},revision:providerRevision});
    await assert.rejects(()=>bridge.saveProviderConfig({providerId,providerName:"Late edit",config:{},revision:providerRevision}),/changed elsewhere/);

    const saved=JSON.parse(await fs.readFile(process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE,"utf8"));
    assert.equal(saved.config.providerConfigRules.providerRules.find(p=>p.providerId===providerId).config.access.apiKey,"fixture-private-key");
    defaultModel={providerId,modelId:"custom-model"};
    await assert.rejects(()=>bridge.deleteProvider(providerId),/different default/);
    await assert.rejects(()=>bridge.setProviderModelEnabled(providerId,"custom-model",false),/different default/);
    defaultModel=undefined;
    await bridge.setProviderModelEnabled(providerId,"custom-model",false);
    snapshot=await read();
    assert.equal(snapshot.effectiveProviders.find(p=>p.providerId===providerId).models.find(m=>m.modelId==="custom-model").enabled,false);
    await bridge.setProviderModelEnabled(providerId,"custom-model",true);
    snapshot=await read();
    await bridge.saveProviderModelConfig({providerId,modelId:"custom-model",config:{},smart:true,revision:snapshot.revision});
    snapshot=await read();
    assert.equal(snapshot.effectiveProviders.find(p=>p.providerId===providerId).models.find(m=>m.modelId==="custom-model").overrideType,undefined);
    const manual={properties:{contextWindow:64000,inputFormat:{supportsImage:false,supportsVideo:false,supportsPdf:false},supportsJsonSchemaOutput:false,supportsNativeWebSearch:false,supportsMidConversationSystem:true},optionSpecs:{maxOutputTokens:{max:8192},reasoningLevel:{values:["disabled"],map:"{}"}}};
    await bridge.saveProviderModelConfig({providerId,modelId:"custom-model",config:manual,smart:false,revision:snapshot.revision});
    snapshot=await read();
    assert.equal(snapshot.effectiveProviders.find(p=>p.providerId===providerId).models.find(m=>m.modelId==="custom-model").overrideType,"manual-provider-model");
    await bridge.saveProviderModelConfig({providerId,modelId:"custom-model",config:{},smart:true,revision:snapshot.revision});
    await bridge.saveProviderConfig({providerId,enabled:false,config:{}});
    snapshot=await read();
    assert.equal(snapshot.providers.find(p=>p.providerId===providerId).enabled,false);
    assert.ok(snapshot.effectiveProviders.find(p=>p.providerId===providerId).models.some(m=>m.modelId==="custom-model"));
    await bridge.saveProviderConfig({providerId,enabled:true,config:{access:{type:"api-key",apiKey:null}}});
    snapshot=await read();
    assert.equal(snapshot.providers.find(p=>p.providerId===providerId).apiKeyConfigured,false);
    assert.ok(snapshot.effectiveProviders.find(p=>p.providerId===providerId).models.some(m=>m.modelId==="custom-model"));
    await bridge.deleteProviderModel(providerId,"custom-model");
    await bridge.deleteProvider(providerId);
    snapshot=await read();
    assert.ok(!snapshot.providers.some(p=>p.providerId===providerId));
    const template=snapshot.templates.find(t=>t.config.api?.type==="google-generative-ai"||t.config.api?.type==="google-interactions");
    assert.ok(template,"A native Gemini template should be available");
    await bridge.createProvider({templateId:template.templateId,providerName:"Gemini template test",apiKey:"gemini-fixture-key"});
    snapshot=await read();
    const gemini=snapshot.providers.find(p=>p.providerName==="Gemini template test");
    assert.ok(snapshot.effectiveProviders.find(p=>p.providerId===gemini.providerId).models.length>0);
    await bridge.saveProviderConfig({providerId:gemini.providerId,providerName:"Renamed Gemini",config:{}});
    const geminiSaved=JSON.parse(await fs.readFile(process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE,"utf8")).config.providerConfigRules.providerRules.find(p=>p.providerId===gemini.providerId);
    assert.equal(geminiSaved.templateId,template.templateId);
    assert.equal(geminiSaved.config.api,undefined,"Renaming must preserve upstream endpoint inheritance");
    assert.equal(geminiSaved.config.access.apiKey,"gemini-fixture-key");
    await bridge.deleteProvider(gemini.providerId);
    console.log("NATIVE_PROVIDER_MUTATIONS_OK");
  } finally { native.dispose(); }
})().catch(error=>{console.error(error);process.exitCode=1});
`);
    const child = Bun.spawn([Bun.which("node")!, probeFile], { env: runtimeTestEnv(directory), stdout: "pipe", stderr: "pipe" });
    const timeout = setTimeout(() => child.kill("SIGKILL"), 20_000);
    try {
      const [code, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
      expect(code, stderr).toBe(0);
      expect(stdout).toContain("NATIVE_PROVIDER_MUTATIONS_OK");
    } finally { clearTimeout(timeout); }
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 30_000);

test("the shipped TUI can update a provider through the live runtime registry", async () => {
  const { ScenarioWorkspace } = await import("../tui/harness/scenario-workspace.ts");
  const { TerminalSession } = await import("../tui/harness/terminal-session.ts");
  const { writeProviderFixture } = await import("../fixtures/provider-config.ts");
  await using workspace = await ScenarioWorkspace.create({ prefix: "zcode-live-provider-" });
  const env = runtimeTestEnv(workspace.home);
  const { path } = await writeProviderFixture(env, { providerId: "local", modelId: "local-model", apiKey: "live-key-hidden" });
  await using session = TerminalSession.start({
    command: [Bun.which("node")!, Bun.fileURLToPath(vendorPath)], workspace,
    env: env as Record<string, string>, timeoutMilliseconds: 30_000
  });
  await session.waitForScreen("live runtime ready", /local\/local-model/u, 20_000);
  await session.sendAndWait("/settings\r", "settings", /ZCode settings/u);
  await session.sendAndWait("\r", "live registry providers", /Add provider/u);
  session.send("Custom provider");
  await session.settle();
  await session.sendAndWait("\r", "live provider actions", /Models and capabilities/u);
  await session.sendAndWait("\r", "live provider panel", /Provider settings · Custom provider/u);
  session.send("\x01\x0bRenamed in terminal\x13");
  await session.waitForScreen("provider rename saved", /^(?![\s\S]*Save provider)[\s\S]*Models and capabilities/u);
  const saved = JSON.parse(await readFile(path, "utf8"));
  expect(saved.config.providerConfigRules.providerRules[0].providerName).toBe("Renamed in terminal");
  expect(saved.config.providerConfigRules.providerRules[0].config.access.apiKey).toBe("live-key-hidden");
  expect(session.historyText()).not.toContain("live-key-hidden");
  await session.sendAndWait("\x1b[B\r", "real runtime models", /Add model/u);
  await session.sendAndWait("\x1b[B\r", "real runtime model actions", /Model configuration/u);
  await session.sendAndWait("\r", "real runtime model form", /Context window/u);
  session.send("\t\t\t ");
  await session.settle();
  session.send("\x1b[B\x1b[B\x1b[B\x1b[B\x1b[B\x1b[C\x13");
  await session.waitForScreen("native web search saved", /Models ·/u);
  const configured = JSON.parse(await readFile(path, "utf8"));
  expect(configured.config.modelConfigRules.providerModelRules.find((rule: { providerId: string; modelId: string }) => rule.providerId === "local" && rule.modelId === "local-model").config.properties.supportsNativeWebSearch).toBe(true);
  await session.sendAndWait("\x1b", "back to provider actions", /Models and capabilities/u);
  await session.sendAndWait("\x1b", "back to providers", /Add provider/u);
  await session.sendAndWait("\x1b", "back to settings", /ZCode settings/u);
  session.send("\x1b");
  await session.waitForScreen("settings closed", /^(?![\s\S]*ZCode settings)[\s\S]*local\/local-model/u);
  await session.exit();
}, 35_000);
