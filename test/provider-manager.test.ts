import { expect, test } from "bun:test";
import {
  providerApiFormat,
  providerBaseUrl,
  providerDisplayName,
  providerHasConfiguredKey,
  readEffectiveProviders,
  readManagedModelIds,
  readManagedProviderTemplates,
  readManagedProviders,
  validateProviderBaseUrl,
  validateProviderId
} from "../src/provider-manager.ts";

test("provider manager reads local provider overlays and effective template models", () => {
  const snapshot = {
    revision: "r1",
    providers: [
      { providerId: "my-gemini", templateId: "google", providerName: "My Gemini",
        enabled: true, apiKeyConfigured: true,
        config: { api: { type: "google-generative-ai", baseUrl: "https://example.test/v1beta" },
          access: { type: "api-key", apiKey: "" }, personalModelIds: ["custom-gemini"] } }
    ],
    templates: [{ templateId: "google", templateNameMap: { "en-US": "Google Gemini" },
      config: { builtinModelIds: ["gemini-4-argon"] } }],
    effectiveProviders: [{ providerId: "my-gemini", providerName: "My Gemini", templateId: "google",
      apiType: "google-generative-ai", baseUrl: "https://example.test/v1beta", apiKeyConfigured: true,
      models: [{ modelId: "gemini-4-argon", enabled: true, reasoningLevels: ["low", "high"] },
        { modelId: "custom-gemini", enabled: false }] }]
  };
  const providers = readManagedProviders(snapshot);
  expect(providers).toHaveLength(1);
  expect(providerDisplayName(providers[0]!)).toBe("My Gemini");
  expect(providerHasConfiguredKey(providers[0]!)).toBe(true);
  expect(providerApiFormat(providers[0]!.config)).toBe("google-generative-ai");
  expect(providerBaseUrl(providers[0]!.config)).toBe("https://example.test/v1beta");
  expect(readManagedProviderTemplates(snapshot)[0]?.templateNameMap?.["en-US"]).toBe("Google Gemini");
  expect(readManagedModelIds({ config: { providerConfigRules: { providerRules: [
    { providerId: "my-gemini", config: { builtinModelIds: ["gemini-4-argon"], personalModelIds: ["custom-gemini"] } }
  ] } } }, "my-gemini")).toEqual(["gemini-4-argon", "custom-gemini"]);
  expect(readEffectiveProviders(snapshot)[0]?.models[0]?.reasoningLevels).toEqual(["low", "high"]);
});

test("provider manager rejects reserved IDs and unsafe URLs before writing credentials", () => {
  expect(validateProviderId("google-local")).toBeUndefined();
  expect(validateProviderId("account:zai-coding-plan")).toContain("Reserved");
  expect(validateProviderId("../provider")).toContain("letters");
  expect(validateProviderBaseUrl("https://api.example.test/v1")).toBeUndefined();
  expect(validateProviderBaseUrl("file:///tmp/key")).toContain("HTTP or HTTPS");
  expect(validateProviderBaseUrl("https://user:pass@example.test/v1")).toContain("credentials");
});
