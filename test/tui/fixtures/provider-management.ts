import { appendFileSync } from "node:fs";
import { runTui } from "../../../packages/zcode-tui/src/index.ts";
import type { TuiOptions } from "../../../packages/zcode-tui/src/types.ts";

process.env.ZCODE_TUI_MODE = process.env.PROVIDER_TEST_DISPLAY ?? "regular";

let apiKey = "old-key-hidden";
let providerName = "Fixture provider";
let override: Record<string, unknown> = { properties: { inputFormat: { supportsAudio: true } }, optionSpecs: { maxOutputTokens: { map: "{}" } } };
let smart = true;
const inheritedConfig = {
  enabled: true,
  properties: { contextWindow: 200000, inputFormat: { supportsImage: false, supportsVideo: false, supportsPdf: false }, supportsJsonSchemaOutput: true, supportsNativeWebSearch: false, supportsMidConversationSystem: true },
  optionSpecs: { maxOutputTokens: { max: 32768, map: "{}" }, reasoningLevel: { values: ["low", "high"], map: "{}" } }
};
const record = (event: Record<string, unknown>) => appendFileSync(
  process.env.ZCODE_TUI_SCENARIO_RUNTIME_JOURNAL!, JSON.stringify(event) + "\n"
);

const options: TuiOptions = {
  initialMode: "build",
  initialModel: "fixture/model",
  workspaceDirectory: process.cwd(),
  modelOptions: [{ id: "fixture/model", label: "Fixture model" }],
  slashCommands: [],
  readProviderConfig: async () => ({
    revision: "test-revision",
    providers: [{
      providerId: "fixture-provider",
      providerName,
      enabled: true,
      config: {
        group: "standard-personal",
        access: { type: "api-key", apiKey: "" },
        api: { type: "openai-chat-completions", baseUrl: "https://provider.example/v1" }
      },
      apiKeyConfigured: apiKey.length > 0
    }],
    templates: [],
    effectiveProviders: [{
      providerId: "fixture-provider",
      providerName,
      apiType: "openai-chat-completions",
      baseUrl: "https://provider.example/v1",
      apiKeyConfigured: apiKey.length > 0,
      models: [{ config: inheritedConfig, inheritedConfig, overrideConfig: override, overrideType: smart ? "provider-model" : "manual-provider-model", modelId: "fixture-model", enabled: true, reasoningLevels: ["low", "high"] }]
    }]
  }),
  saveProviderModelConfig: async input => {
    override = input.config as Record<string, unknown>;
    smart = input.smart;
    record({ kind: "provider-model-saved", ...input });
    return {};
  },
  resolveProviderModelConfig: async (_providerId, modelId) => ({ modelId, config: inheritedConfig, inheritedConfig }),
  createProvider: async input => {
    record({ kind: "provider-created", ...input });
    return {};
  },
  saveProviderConfig: async input => {
    if (input.providerName) providerName = input.providerName;
    const access = input.config as { access?: { apiKey?: string | null } };
    if (access.access?.apiKey !== undefined) apiKey = access.access.apiKey ?? "";
    record({ kind: "provider-saved", providerId: input.providerId, apiKey: input.config });
    return {};
  },
  deleteProvider: async providerId => {
    record({ kind: "provider-deleted", providerId });
    return {};
  },
  addProviderModel: async (providerId, modelId, config, smart, revision) => {
    record({ kind: "provider-model-added", providerId, modelId, config, smart, revision });
    return {};
  },
  deleteProviderModel: async (providerId, modelId) => {
    record({ kind: "provider-model-deleted", providerId, modelId });
    return {};
  },
  setProviderModelEnabled: async (providerId, modelId, enabled) => {
    record({ kind: "provider-model-enabled", providerId, modelId, enabled });
    return {};
  },
  submitPrompt: async input => ({ response: String(input) })
};

await runTui(options);
