export const providerApiTypes = [
  "anthropic-messages",
  "openai-chat-completions",
  "openai-responses",
  "google-interactions",
  "google-generative-ai"
] as const;

export type ProviderApiType = typeof providerApiTypes[number];

export interface ManagedProvider {
  providerId: string;
  providerName?: string;
  templateId?: string;
  enabled?: boolean;
  config: Record<string, unknown>;
  apiKeyConfigured?: boolean;
}

export interface EffectiveProvider {
  providerId: string;
  providerName?: string;
  templateId?: string;
  apiType?: string;
  baseUrl?: string;
  apiKeyConfigured: boolean;
  models: Array<{
    modelId: string;
    enabled?: boolean;
    reasoningLevels?: string[];
    config?: Record<string, unknown>;
    inheritedConfig?: Record<string, unknown>;
    overrideType?: "provider-model" | "manual-provider-model";
    overrideConfig?: Record<string, unknown>;
  }>;
}

export interface ManagedProviderTemplate {
  templateId: string;
  templateNameMap?: Record<string, string>;
  config: Record<string, unknown>;
}

function object(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function readManagedProviders(value: unknown): ManagedProvider[] {
  const root = object(value), rules = Array.isArray(root?.providers)
    ? root.providers
    : object(object(root?.config)?.providerConfigRules)?.providerRules;
  if (!Array.isArray(rules)) return [];
  return rules.flatMap((item): ManagedProvider[] => {
    const rule = object(item), config = object(rule?.config);
    if (typeof rule?.providerId !== "string" || !config) return [];
    return [{
      providerId: rule.providerId,
      ...(typeof rule.providerName === "string" ? { providerName: rule.providerName } : {}),
      ...(typeof rule.templateId === "string" ? { templateId: rule.templateId } : {}),
      ...(typeof rule.enabled === "boolean" ? { enabled: rule.enabled } : {}),
      config,
      ...(typeof rule.apiKeyConfigured === "boolean" ? { apiKeyConfigured: rule.apiKeyConfigured } : {})
    }];
  });
}

export function readEffectiveProviders(value: unknown): EffectiveProvider[] {
  const root = object(value), providers = root?.effectiveProviders;
  if (!Array.isArray(providers)) return [];
  return providers.flatMap((item): EffectiveProvider[] => {
    const provider = object(item);
    if (typeof provider?.providerId !== "string") return [];
    const models = Array.isArray(provider.models) ? provider.models.flatMap((model): EffectiveProvider["models"] => {
      const entry = object(model);
      if (typeof entry?.modelId !== "string") return [];
      return [{
        modelId: entry.modelId,
        ...(typeof entry.enabled === "boolean" ? { enabled: entry.enabled } : {}),
        ...(Array.isArray(entry.reasoningLevels) ? { reasoningLevels: entry.reasoningLevels.filter((level): level is string => typeof level === "string") } : {}),
        ...(object(entry.config) ? { config: object(entry.config) } : {}),
        ...(object(entry.inheritedConfig) ? { inheritedConfig: object(entry.inheritedConfig) } : {}),
        ...(entry.overrideType === "provider-model" || entry.overrideType === "manual-provider-model"
          ? { overrideType: entry.overrideType } : {}),
        ...(object(entry.overrideConfig) ? { overrideConfig: object(entry.overrideConfig) } : {})
      }];
    }) : [];
    return [{
      providerId: provider.providerId,
      ...(typeof provider.providerName === "string" ? { providerName: provider.providerName } : {}),
      ...(typeof provider.templateId === "string" ? { templateId: provider.templateId } : {}),
      ...(typeof provider.apiType === "string" ? { apiType: provider.apiType } : {}),
      ...(typeof provider.baseUrl === "string" ? { baseUrl: provider.baseUrl } : {}),
      apiKeyConfigured: provider.apiKeyConfigured === true,
      models
    }];
  });
}

export function readManagedProviderTemplates(value: unknown): ManagedProviderTemplate[] {
  const root = object(value), rules = Array.isArray(root?.templates)
    ? root.templates
    : object(object(root?.config)?.providerConfigRules)?.templateRules;
  if (!Array.isArray(rules)) return [];
  return rules.flatMap((item): ManagedProviderTemplate[] => {
    const rule = object(item), config = object(rule?.config);
    if (typeof rule?.templateId !== "string" || !config) return [];
    return [{
      templateId: rule.templateId,
      ...(object(rule.templateNameMap) ? { templateNameMap: object(rule.templateNameMap)! as Record<string, string> } : {}),
      config
    }];
  });
}

export function readManagedModelIds(value: unknown, providerId: string): string[] {
  const config = readManagedProviders(value).find(provider => provider.providerId === providerId)?.config;
  return [...new Set([
    ...(Array.isArray(config?.builtinModelIds) ? config.builtinModelIds : []),
    ...(Array.isArray(config?.personalModelIds) ? config.personalModelIds : [])
  ].filter((id): id is string => typeof id === "string" && id.trim().length > 0))];
}

export function providerDisplayName(provider: ManagedProvider): string {
  return provider.providerName?.trim() || provider.providerId;
}

export function providerHasConfiguredKey(provider: ManagedProvider): boolean {
  return provider.apiKeyConfigured === true || providerHasApiKey(provider.config);
}

export function providerApiFormat(config: Record<string, unknown>): ProviderApiType {
  const api = object(config.api);
  return providerApiTypes.includes(api?.type as ProviderApiType)
    ? api!.type as ProviderApiType
    : "openai-chat-completions";
}

export function providerBaseUrl(config: Record<string, unknown>): string {
  return object(config.api)?.baseUrl?.toString() ?? "";
}

export function providerHasApiKey(config: Record<string, unknown>): boolean {
  if (typeof config.apiKeyConfigured === "boolean") return config.apiKeyConfigured;
  const key = object(config.access)?.apiKey;
  return typeof key === "string" && key.trim().length > 0;
}

export function validateProviderId(value: string): string | undefined {
  const id = value.trim();
  if (!id) return "Provider ID is required.";
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(id)) return "Use letters, digits, ., _, : or - for provider IDs.";
  if (id.startsWith("account:") || id.startsWith("builtin:")) return "Reserved provider IDs cannot be created as personal providers.";
  return undefined;
}

export function validateProviderBaseUrl(value: string): string | undefined {
  let url: URL;
  try { url = new URL(value.trim()); }
  catch { return "Enter a complete API base URL, including https://."; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "The API base URL must use HTTP or HTTPS.";
  if (url.username || url.password || url.search || url.hash) return "Do not put credentials, query parameters or fragments in the API base URL.";
  return undefined;
}
