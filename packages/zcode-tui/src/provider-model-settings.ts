import type { EffectiveProvider } from "../../../src/provider-manager.ts";
import type { ChoiceItem } from "./choice-dialog.ts";

interface Field {
  path: string;
  label: string;
  kind: "number" | "boolean" | "levels" | "map";
  manual: boolean;
}

const fields: Field[] = [
  { path: "properties.contextWindow", label: "Context window", kind: "number", manual: true },
  { path: "optionSpecs.maxOutputTokens.max", label: "Max output tokens", kind: "number", manual: true },
  { path: "properties.inputFormat.supportsImage", label: "Image input", kind: "boolean", manual: true },
  { path: "properties.inputFormat.supportsVideo", label: "Video input", kind: "boolean", manual: true },
  { path: "properties.inputFormat.supportsPdf", label: "PDF input", kind: "boolean", manual: true },
  { path: "properties.supportsJsonSchemaOutput", label: "Structured output", kind: "boolean", manual: true },
  { path: "properties.supportsNativeWebSearch", label: "Native web search", kind: "boolean", manual: true },
  { path: "properties.supportsMidConversationSystem", label: "Mid-conversation system messages", kind: "boolean", manual: true },
  { path: "optionSpecs.reasoningLevel.values", label: "Reasoning levels", kind: "levels", manual: true },
  { path: "optionSpecs.reasoningLevel.map", label: "Reasoning parameter mapping", kind: "map", manual: true },
  { path: "optionSpecs.maxOutputTokens.map", label: "Output token parameter mapping", kind: "map", manual: false },
  { path: "properties.inputFormat.supportsAudio", label: "Audio input capability", kind: "boolean", manual: false },
  { path: "properties.supportsToolCall", label: "Tool calls", kind: "boolean", manual: false },
  { path: "properties.requiresMfjsToolSchema", label: "MFJS tool schema", kind: "boolean", manual: false }
];

type RecordValue = Record<string, unknown>;
function record(value: unknown): RecordValue | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : undefined;
}
function get(value: RecordValue | undefined, path: string): unknown {
  return path.split(".").reduce<unknown>((current, part) => record(current)?.[part], value);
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
function label(value: unknown): string {
  if (value === undefined || value === null) return "not configured";
  if (typeof value === "boolean") return value ? "On" : "Off";
  return Array.isArray(value) ? value.join(", ") : String(value);
}

interface ModelSettingsHost {
  choose: (options: { title: string; prompt: string; help?: string; items: ChoiceItem[]; filterMode?: "substring"; selectedIndex?: number }) => Promise<ChoiceItem | null>;
  prompt: (options: { title: string; prompt: string; initialValue?: string; help?: string }) => Promise<string | null>;
  save: (config: RecordValue, smart: boolean) => Promise<void>;
  notice: (message: string) => void;
  stopped: () => boolean;
}

/** A draft keeps cancellation harmless and saves all fields with one native revision check. */
export async function editProviderModelSettings(
  model: EffectiveProvider["models"][number], host: ModelSettingsHost
): Promise<void> {
  let smart = model.overrideType !== "manual-provider-model";
  let draft: RecordValue = structuredClone(model.overrideConfig ?? {});
  const effective = model.config ?? {};
  const inherited = model.inheritedConfig ?? effective;
  while (!host.stopped()) {
    const visible = fields.filter(field => smart || field.manual);
    const selected = await host.choose({
      title: "Model settings · " + model.modelId,
      prompt: "Edit a draft, then save. Esc discards unsaved changes.",
      help: "Up/Down choose · Enter edit · Esc discard",
      filterMode: "substring",
      items: [
        { value: "save", label: "Save model settings", description: "Save to the shared Desktop and CLI configuration" },
        { value: "mode", label: "Smart configuration", description: smart ? "On · unspecified fields follow the upstream catalog" : "Off · editable capabilities are fixed manually" },
        ...visible.map(field => {
          const value = get(draft, field.path);
          return { value: field.path, label: field.label,
            description: value === undefined && smart ? "Inherited · " + label(get(inherited, field.path)) : label(value) };
        }),
        { value: "reset", label: "Restore upstream defaults", description: "Clear this model's personal settings and return to smart configuration" }
      ]
    });
    if (!selected) return;
    if (selected.value === "save") {
      try { await host.save(draft, smart); return; }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        host.notice("Could not save model settings: " + message);
        if (/revision conflict/iu.test(message)) {
          host.notice("Settings changed elsewhere. Reopen this model to load the latest configuration.");
          return;
        }
      }
      continue;
    }
    if (selected.value === "reset") {
      const confirm = await host.choose({ title: "Restore upstream defaults?", prompt: "This clears all personal model overrides when you save.",
        items: [{ value: "cancel", label: "Keep settings" }, { value: "reset", label: "Restore defaults" }] });
      if (confirm?.value === "reset") { draft = typeof draft.enabled === "boolean" ? { enabled: draft.enabled } : {}; smart = true; }
      continue;
    }
    if (selected.value === "mode") {
      smart = !smart;
      if (smart) draft = typeof draft.enabled === "boolean" ? { enabled: draft.enabled } : {};
      if (!smart) {
        const manual: RecordValue = {};
        if (typeof draft.enabled === "boolean") manual.enabled = draft.enabled;
        for (const field of fields.filter(item => item.manual)) {
          const value = get(draft, field.path) ?? get(effective, field.path);
          if (value !== undefined) set(manual, field.path, structuredClone(value));
        }
        draft = manual;
      }
      continue;
    }
    const field = visible.find(item => item.path === selected.value);
    if (!field) continue;
    if (field.kind === "boolean") {
      const choice = await host.choose({ title: field.label, prompt: "Declare the capability implemented by this model's endpoint.",
        items: [
          ...(smart ? [{ value: "inherit", label: "Inherit upstream", description: label(get(inherited, field.path)) }] : []),
          { value: "true", label: "On" }, { value: "false", label: "Off" }
        ] });
      if (choice) set(draft, field.path, choice.value === "inherit" ? undefined : choice.value === "true");
      continue;
    }
    const current = get(draft, field.path) ?? get(smart ? inherited : effective, field.path);
    const text = await host.prompt({
      title: field.label,
      prompt: (field.kind === "number" ? "Enter a positive integer in tokens."
        : field.kind === "levels" ? "Enter reasoning levels, separated by commas, from lowest to highest."
        : "Enter the runtime mapping expression. The variable is " + (field.path.includes("reasoningLevel") ? "reasoningLevel" : "maxOutputTokens") + ".")
        + (smart ? " Clear the field to inherit upstream." : " This field is required in manual mode."),
      initialValue: current === undefined ? "" : label(current)
    });
    if (text === null) continue;
    const value = text.trim();
    if (!value && smart) { set(draft, field.path, undefined); continue; }
    if (field.kind === "number") {
      const number = Number(value);
      if (!/^[0-9]+$/u.test(value) || !Number.isSafeInteger(number) || number <= 0) { host.notice("Enter a positive integer."); continue; }
      set(draft, field.path, number);
    } else if (field.kind === "levels") {
      const levels = value.split(",").map(item => item.trim());
      if (levels.some(item => !item) || new Set(levels).size !== levels.length) { host.notice("Reasoning levels must be nonempty and unique."); continue; }
      set(draft, field.path, levels);
    } else {
      if (!value) { host.notice("A mapping expression is required."); continue; }
      set(draft, field.path, value);
    }
  }
}
