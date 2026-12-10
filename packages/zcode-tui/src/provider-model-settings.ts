import type { EffectiveProvider } from "../../../src/provider-manager.ts";
import type { FormField, FormPromptOptions, FormValues } from "./form-dialog.ts";

type RecordValue = Record<string, unknown>;
type Model = EffectiveProvider["models"][number];

function record(value: unknown): RecordValue | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : undefined;
}

function get(value: RecordValue | undefined, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) => record(current)?.[key], value);
}

function set(value: RecordValue, path: string, next: unknown): void {
  const parts = path.split(".");
  const key = parts.shift()!;
  if (!parts.length) {
    if (next === undefined) delete value[key];
    else value[key] = next;
    return;
  }
  const child = record(value[key]) ?? {};
  set(child, parts.join("."), next);
  if (Object.keys(child).length) value[key] = child;
  else delete value[key];
}

function inheritedText(config: RecordValue, path: string): string {
  const value = get(config, path);
  return value === undefined ? "" : String(value);
}

function parsePositiveInteger(value: FormValues[string], label: string): number | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return undefined;
  const parsed = Number(text);
  if (!/^[0-9]+$/u.test(text) || !Number.isSafeInteger(parsed) || parsed <= 0) {
    throw Object.assign(new Error(`${label} must be a positive integer.`), { field: label === "Context window" ? "contextWindow" : "maxOutputTokens" });
  }
  return parsed;
}

const booleanFields = [
  ["image", "properties.inputFormat.supportsImage", "Image input"],
  ["video", "properties.inputFormat.supportsVideo", "Video input"],
  ["pdf", "properties.inputFormat.supportsPdf", "PDF input"],
  ["jsonSchema", "properties.supportsJsonSchemaOutput", "Structured output"],
  ["webSearch", "properties.supportsNativeWebSearch", "Native web search"],
  ["midSystem", "properties.supportsMidConversationSystem", "System messages during conversation"]
] as const;

function triStateChoices(values: FormValues, inheritedValue: unknown) {
  return values.smart === true
    ? [
        { value: "inherit", label: `Inherit${inheritedValue === undefined ? "" : inheritedValue ? " · On" : " · Off"}` },
        { value: "on", label: "On" },
        { value: "off", label: "Off" }
      ]
    : [{ value: "on", label: "On" }, { value: "off", label: "Off" }];
}

function initialModelValues(model: Model | undefined, modelId: string): FormValues {
  const draft = model?.overrideConfig ?? {};
  const smart = model?.overrideType !== "manual-provider-model";
  const values: FormValues = {
    modelId,
    smart,
    advanced: false,
    contextWindow: inheritedText(draft, "properties.contextWindow"),
    maxOutputTokens: inheritedText(draft, "optionSpecs.maxOutputTokens.max"),
    reasoningLevels: Array.isArray(get(draft, "optionSpecs.reasoningLevel.values"))
      ? (get(draft, "optionSpecs.reasoningLevel.values") as unknown[]).join(", ") : "",
    reasoningMap: inheritedText(draft, "optionSpecs.reasoningLevel.map")
  };
  for (const [id, path] of booleanFields) {
    const own = get(draft, path);
    values[id] = own === undefined ? smart ? "inherit" : get(model?.config, path) === true ? "on" : "off"
      : own === true ? "on" : "off";
  }
  return values;
}

function modelFields(getModel: () => Model | undefined, isNew: boolean): FormField[] {
  const inherited = () => getModel()?.inheritedConfig ?? getModel()?.config ?? {};
  const field = (id: string, label: string, path: string, description?: string): FormField => ({
    id, label, kind: "choice", description,
    values: values => triStateChoices(values, get(inherited(), path)),
    visibleWhen: values => values.advanced === true
  });
  return [
    ...(isNew ? [{ id: "modelId", label: "Model ID", kind: "text" as const, placeholder: "e.g. gemini-2.5-pro", description: "Use the exact model identifier accepted by this endpoint." }] : []),
    { id: "smart", label: "Smart configuration", kind: "toggle", description: "Keep unspecified settings inherited from the Desktop model catalog." },
    { id: "contextWindow", label: "Context window (tokens)", kind: "text", placeholder: () => "Inherited · " + (inheritedText(inherited(), "properties.contextWindow") || "not configured"), description: "Maximum input context accepted by this model. Leave blank to inherit in smart mode." },
    { id: "maxOutputTokens", label: "Maximum output tokens", kind: "text", placeholder: () => "Inherited · " + (inheritedText(inherited(), "optionSpecs.maxOutputTokens.max") || "not configured"), description: "Maximum generated output; separate from the context window. Leave blank to inherit in smart mode." },
    { id: "advanced", label: "Advanced configuration", kind: "section", description: "Model input modalities, capabilities and reasoning settings." },
    { id: "inputHeading", label: "Input modalities · Text is always enabled", kind: "info", visibleWhen: values => values.advanced === true },
    field("image", "Image input", "properties.inputFormat.supportsImage"),
    field("video", "Video input", "properties.inputFormat.supportsVideo"),
    field("pdf", "PDF input", "properties.inputFormat.supportsPdf"),
    { id: "capabilitiesHeading", label: "Model capabilities", kind: "info", visibleWhen: values => values.advanced === true },
    field("jsonSchema", "Structured output", "properties.supportsJsonSchemaOutput"),
    field("webSearch", "Native web search", "properties.supportsNativeWebSearch", "Enable only when this model endpoint implements native web search."),
    field("midSystem", "System messages during conversation", "properties.supportsMidConversationSystem"),
    { id: "reasoningHeading", label: "Reasoning options", kind: "info", visibleWhen: values => values.advanced === true },
    { id: "reasoningLevels", label: "Reasoning levels (lowest to highest)", kind: "text", placeholder: () => "Inherited · " + (inheritedText(inherited(), "optionSpecs.reasoningLevel.values") || "not configured"), description: "Comma-separated values exposed in the model's reasoning picker.", visibleWhen: values => values.advanced === true },
    { id: "reasoningMap", label: "Reasoning parameter mapping", kind: "text", placeholder: () => inheritedText(inherited(), "optionSpecs.reasoningLevel.map") || '{"reasoning_effort": reasoningLevel}', description: "Runtime mapping expression for the selected reasoning level.", visibleWhen: values => values.advanced === true }
  ];
}

function updateModelForm(id: string, value: string | boolean, values: FormValues, model: Model | undefined): Partial<FormValues> | void {
  if (id !== "smart") return;
  const inherited = model?.config ?? {};
  if (value === false) {
    const patch: Partial<FormValues> = {
      contextWindow: values.contextWindow || inheritedText(inherited, "properties.contextWindow"),
      maxOutputTokens: values.maxOutputTokens || inheritedText(inherited, "optionSpecs.maxOutputTokens.max"),
      reasoningLevels: values.reasoningLevels || (Array.isArray(get(inherited, "optionSpecs.reasoningLevel.values"))
        ? (get(inherited, "optionSpecs.reasoningLevel.values") as unknown[]).join(", ") : ""),
      reasoningMap: values.reasoningMap || inheritedText(inherited, "optionSpecs.reasoningLevel.map")
    };
    for (const [flag, path] of booleanFields) {
      if (values[flag] === "inherit") patch[flag] = get(inherited, path) === true ? "on" : "off";
    }
    return patch;
  }
  const patch: Partial<FormValues> = {
    contextWindow: "",
    maxOutputTokens: "",
    reasoningLevels: "",
    reasoningMap: ""
  };
  for (const [flag] of booleanFields) patch[flag] = "inherit";
  return patch;
}

function makeModelConfig(values: FormValues, model?: Model): { config: RecordValue; smart: boolean } {
  const smart = values.smart === true;
  const contextWindow = parsePositiveInteger(values.contextWindow, "Context window");
  const maxOutputTokens = parsePositiveInteger(values.maxOutputTokens, "Maximum output tokens");
  const config: RecordValue = smart ? structuredClone(model?.overrideConfig ?? {}) : {};
  if (typeof model?.overrideConfig?.enabled === "boolean") config.enabled = model.overrideConfig.enabled;
  if (!smart && contextWindow === undefined) throw Object.assign(new Error("Context window is required in manual configuration."), { field: "contextWindow" });
  if (!smart && maxOutputTokens === undefined) throw Object.assign(new Error("Maximum output tokens is required in manual configuration."), { field: "maxOutputTokens" });
  if (contextWindow !== undefined) set(config, "properties.contextWindow", contextWindow);
  else if (smart) set(config, "properties.contextWindow", undefined);
  if (maxOutputTokens !== undefined) set(config, "optionSpecs.maxOutputTokens.max", maxOutputTokens);
  else if (smart) set(config, "optionSpecs.maxOutputTokens.max", undefined);

  for (const [id, path] of booleanFields) {
    const value = values[id];
    const requiredManual = !smart && ["image", "video", "pdf"].includes(id);
    if (value === "inherit" || value === undefined) {
      if (requiredManual) throw new Error("Choose On or Off for every input modality in manual configuration.");
      if (smart) set(config, path, undefined);
      continue;
    }
    set(config, path, value === "on");
  }
  const levelsText = typeof values.reasoningLevels === "string" ? values.reasoningLevels.trim() : "";
  const map = typeof values.reasoningMap === "string" ? values.reasoningMap.trim() : "";
  if (!smart && !levelsText) throw Object.assign(new Error("Reasoning levels are required in manual configuration."), { field: "reasoningLevels" });
  if (!smart && !map) throw Object.assign(new Error("Reasoning parameter mapping is required in manual configuration."), { field: "reasoningMap" });
  if (levelsText) {
    const levels = levelsText.split(",").map(item => item.trim());
    if (levels.some(item => !item) || new Set(levels).size !== levels.length) throw Object.assign(new Error("Reasoning levels must be nonempty and unique."), { field: "reasoningLevels" });
    set(config, "optionSpecs.reasoningLevel.values", levels);
  } else if (smart) set(config, "optionSpecs.reasoningLevel.values", undefined);
  if (map) set(config, "optionSpecs.reasoningLevel.map", map);
  else if (smart) set(config, "optionSpecs.reasoningLevel.map", undefined);
  if (!smart) {
    for (const [, path] of booleanFields.slice(3)) {
      if (get(config, path) === undefined) throw new Error("Choose On or Off for every model capability in manual configuration.");
    }
  }
  return { config, smart };
}

export interface ModelSettingsHost {
  form: (options: FormPromptOptions) => Promise<{ action: string; values: FormValues } | null>;
  save: (modelId: string, config: RecordValue, smart: boolean) => Promise<void>;
  addModel?: (modelId: string, config: RecordValue, smart: boolean) => Promise<void>;
  resolveModel?: (modelId: string) => Promise<Model | undefined>;
  stopped: () => boolean;
}

/** A single desktop-style model editor panel for both adding and editing models. */
export async function editProviderModelSettings(
  model: Model | undefined,
  host: ModelSettingsHost,
  options: { providerName: string; modelId?: string; mode?: "add" | "edit" }
): Promise<void> {
  const isNew = options.mode === "add";
  let defaults = model;
  let resolvedId = model?.modelId;
  let resolutionSequence = 0;
  const initialValues = initialModelValues(model, options.modelId ?? model?.modelId ?? "");
  if (host.stopped()) return;
  const prompt: FormPromptOptions = {
    title: `${isNew ? "Add model" : "Model settings"} · ${options.providerName}`,
    description: isNew ? "Enter a model ID and configure its token limits and capabilities before adding it."
      : `${model!.modelId} · Changes remain a draft until Save.`,
    fields: modelFields(() => defaults, isNew),
    initialValues,
    actions: [
      { id: "restore", label: "Restore upstream defaults" },
      { id: "save", label: isNew ? "Add model" : "Save changes", style: "primary" },
      { id: "cancel", label: "Cancel" }
    ],
    help: "↑/↓ Tab move · ←/→ change · Ctrl+S save · Esc discard",
    onChange: (id, value, values) => {
      if (isNew && id === "modelId") { resolutionSequence++; resolvedId = undefined; defaults = undefined; }
      return updateModelForm(id, value, values, defaults);
    },
    onBlur: async (id, values) => {
      if (!isNew || id !== "modelId" || !host.resolveModel) return;
      const modelId = String(values.modelId ?? "").trim();
      if (!modelId || modelId === resolvedId) return;
      const sequence = ++resolutionSequence;
      const resolved = await host.resolveModel(modelId);
      if (sequence === resolutionSequence) { defaults = resolved; resolvedId = modelId; }
    },
    onAction: (id, values) => id === "restore" ? {
      values: { ...initialModelValues(undefined, String(values.modelId ?? model?.modelId ?? "")), advanced: values.advanced }
    } : undefined,
    submit: async values => {
      const { config, smart } = makeModelConfig(values, model);
      const modelId = isNew ? String(values.modelId ?? "").trim() : model!.modelId;
      if (!modelId) throw Object.assign(new Error("Model ID is required."), { field: "modelId" });
      if (isNew) {
        if (!host.addModel) throw new Error("Adding model IDs is unavailable in this runtime.");
        await host.addModel(modelId, config, smart);
      } else {
        await host.save(modelId, config, smart);
      }
    }
  };
  await host.form(prompt);
}
