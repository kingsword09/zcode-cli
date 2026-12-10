import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { providerConfigPath } from "./model-access.ts";
import { sharedDataBaseDir } from "./config-paths.ts";

type JsonRecord = Record<string, unknown>;
const bundledBuiltinPath = join(dirname(fileURLToPath(import.meta.url)), "..", "vendor", "provider", "zcode-builtin.json");

function record(value: unknown): JsonRecord | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as JsonRecord
    : undefined;
}

function modelIds(config: JsonRecord, templates: Map<string, JsonRecord>): Map<string, Set<string>> | undefined {
  if (config.schemaVersion !== 1) return undefined;
  const root = record(config.config);
  const providerConfigRules = record(root?.providerConfigRules);
  const providers = Array.isArray(providerConfigRules?.providerRules) ? providerConfigRules.providerRules : undefined;
  if (!providers) return undefined;

  const result = new Map<string, Set<string>>();
  for (const value of providers) {
    const provider = record(value);
    const providerId = typeof provider?.providerId === "string" ? provider.providerId : undefined;
    const providerConfig = record(provider?.config);
    if (!providerId || !providerConfig) continue;
    const templateId = typeof provider?.templateId === "string" ? provider.templateId : undefined;
    const template = templateId ? templates.get(templateId) : undefined;
    // An unavailable template makes local absence inconclusive; let the runtime
    // report the template/configuration problem instead of rejecting its models.
    if (templateId && !template) return undefined;
    const ids = new Set<string>();
    if (Array.isArray(template?.builtinModelIds)) {
      for (const id of template.builtinModelIds) if (typeof id === "string") ids.add(id);
    }
    if (Array.isArray(providerConfig.personalModelIds)) {
      for (const id of providerConfig.personalModelIds) if (typeof id === "string") ids.add(id);
    }
    if (Array.isArray(providerConfig.builtinModelIds)) {
      for (const id of providerConfig.builtinModelIds) if (typeof id === "string") ids.add(id);
    }
    result.set(providerId, ids);
  }

  const modelRules = record(root?.modelConfigRules);
  for (const key of ["providerModelRules", "manualProviderModelRules"]) {
    const rules = modelRules?.[key];
    if (!Array.isArray(rules)) continue;
    for (const value of rules) {
      const rule = record(value);
      if (typeof rule?.providerId !== "string" || typeof rule.modelId !== "string") continue;
      result.get(rule.providerId)?.add(rule.modelId);
    }
  }
  return result;
}

async function readCatalog(path: string, missingIsEmpty = false): Promise<JsonRecord | undefined> {
  try {
    const config = record(JSON.parse(await readFile(path, "utf8")));
    return config?.schemaVersion === 1 ? config : undefined;
  } catch (error) {
    if (missingIsEmpty && (error as NodeJS.ErrnoException).code === "ENOENT") {
      return { schemaVersion: 1, config: { providerConfigRules: { providerRules: [] } } };
    }
    return undefined;
  }
}

/**
 * Reject a CLI override before the runtime starts when both local
 * registries are readable and conclusively show that the selection is absent.
 * Account catalogs can add models and providers beyond the local registries,
 * so the runtime owns their validation. Also defer if either registry is unavailable.
 */
export async function invalidConfiguredPromptModel(
  model: string | undefined,
  env: NodeJS.ProcessEnv = process.env
): Promise<string | undefined> {
  if (!model) return undefined;
  const separator = model.indexOf("/");
  const providerId = model.slice(0, separator);
  if (providerId.startsWith("account:")) return undefined;

  let personalCatalog: JsonRecord | undefined;
  let builtinCatalog: JsonRecord | undefined;
  try {
    const builtinOverride = env.ZCODE_BUILTIN_PROVIDER_CONFIG_FILE?.trim();
    const builtinPath = builtinOverride
      || join(sharedDataBaseDir(env), ".zcode", "v2", "runtime", "provider", "bundled", "zcode-builtin.json");
    [personalCatalog, builtinCatalog] = await Promise.all([
      readCatalog(providerConfigPath(env), true),
      readCatalog(builtinPath).then(async (catalog) =>
        catalog ?? (builtinOverride ? undefined : await readCatalog(bundledBuiltinPath))
      )
    ]);
  } catch {
    return undefined;
  }
  if (!personalCatalog || !builtinCatalog) return undefined;
  const rules = record(record(builtinCatalog.config)?.providerConfigRules)?.templateRules;
  const templates = new Map<string, JsonRecord>();
  if (Array.isArray(rules)) for (const value of rules) {
    const template = record(value), config = record(template?.config);
    if (typeof template?.templateId === "string" && config) templates.set(template.templateId, config);
  }
  const personal = modelIds(personalCatalog, templates), builtin = modelIds(builtinCatalog, templates);
  if (!personal || !builtin) return undefined;

  const modelId = model.slice(separator + 1);
  const personalModels = personal.get(providerId);
  const builtinModels = builtin.get(providerId);
  if (!personalModels && !builtinModels) {
    return `Unknown model provider: ${providerId}`;
  }
  if (!personalModels?.has(modelId) && !builtinModels?.has(modelId)) {
    return `Unknown model: ${providerId}/${modelId}`;
  }
  return undefined;
}
