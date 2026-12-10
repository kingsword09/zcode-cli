import {
  getKeybindings,
  Input,
  isKeyRelease,
  matchesKey,
  truncateToWidth,
  visibleWidth,
  type Component,
  type Container,
  type TUI
} from "@earendil-works/pi-tui";
import type { ZCodeTheme } from "./theme.ts";
import { sanitizeTerminalText, wrapTerminalText } from "./terminal-text.ts";

export type FormValue = string | boolean;
export type FormValues = Record<string, FormValue>;

export interface FormField {
  id: string;
  label: string;
  kind: "text" | "secret" | "toggle" | "choice" | "section" | "info";
  placeholder?: string | (() => string);
  description?: string;
  values?: Array<{ value: string; label: string }> | ((values: FormValues) => Array<{ value: string; label: string }>);
  visibleWhen?: (values: FormValues) => boolean;
}

export interface FormAction {
  id: string;
  label: string;
  style?: "primary" | "normal";
}

export interface FormPromptOptions {
  title: string;
  description: string;
  fields: FormField[];
  initialValues: FormValues;
  actions: FormAction[];
  help?: string;
  submit?: (values: FormValues) => Promise<void>;
  onBlur?: (id: string, values: FormValues) => Promise<Partial<FormValues> | void>;
  onChange?: (id: string, value: FormValue, values: FormValues) => Partial<FormValues> | void;
  onAction?: (id: string, values: FormValues) => { values?: Partial<FormValues>; close?: boolean } | void;
}

class FormInput extends Input {
  override render(width: number): string[] {
    const value = this.getValue();
    const text = sanitizeTerminalText(value, { preserveSgr: false }).replace(/[\n\t]/gu, " ");
    if (value === text) return super.render(width);
    this.setValue(text);
    try { return super.render(width); }
    finally { this.setValue(value); }
  }
}

class MaskedFormInput extends FormInput {
  override render(width: number): string[] {
    const value = this.getValue();
    this.setValue("•".repeat(value.length));
    try { return super.render(width); }
    finally { this.setValue(value); }
  }
}

class FormDialog implements Component {
  focused = false;
  restoreFocus?: () => void;
  private readonly values: FormValues;
  private readonly inputs = new Map<string, Input>();
  private activeId: string;
  private bodyOffset = 0;
  private error?: string;
  private saving = false;
  private pendingBlur?: Promise<void>;
  private pendingResolve?: (value: { action: string; values: FormValues } | null) => void;

  constructor(
    private readonly ui: TUI,
    private readonly options: FormPromptOptions,
    private readonly theme: ZCodeTheme
  ) {
    this.values = { ...options.initialValues };
    this.activeId = options.fields.find(field => field.kind !== "info")?.id
      ?? options.actions[0]?.id ?? "";
    for (const field of options.fields) {
      if (field.kind === "text" || field.kind === "secret") {
        const inputOptions = { prompt: "  " };
        const input = field.kind === "secret" ? new MaskedFormInput(inputOptions) : new FormInput(inputOptions);
        const value = this.values[field.id];
        input.setValue(typeof value === "string" ? value : "");
        this.inputs.set(field.id, input);
      }
    }
  }

  render(width: number): string[] {
    const safeWidth = Math.max(1, width);
    const fields = this.visibleFields();
    const actions = this.options.actions;
    const activeField = fields.find(field => field.id === this.activeId);
    const header = [
      ...wrapTerminalText(this.theme.bold(sanitizeTerminalText(this.options.title)), safeWidth),
      ...wrapTerminalText(this.theme.muted(sanitizeTerminalText(this.options.description)), safeWidth),
      ""
    ];
    const lines: string[] = [];
    let activeStart = 0, activeEnd = 0;
    for (const field of fields) {
      const active = field.id === this.activeId;
      if (active) activeStart = lines.length;
      const marker = active ? this.theme.accent("› ") : "  ";
      if (field.kind === "info") {
        lines.push(truncateToWidth(this.theme.muted("  " + field.label), safeWidth, "", true));
      } else if (field.kind === "text" || field.kind === "secret") {
        lines.push(marker + this.theme.bold(field.label));
        const input = this.inputs.get(field.id)!;
        input.focused = this.focused && active;
        const placeholder = sanitizeTerminalText((typeof field.placeholder === "function" ? field.placeholder() : field.placeholder) ?? "");
        const renderedInput = input.render(Math.max(1, safeWidth - 2));
        if (!input.getValue() && placeholder) {
          renderedInput[0] = truncateToWidth((renderedInput[0] ?? "").trimEnd() + this.theme.muted(placeholder), safeWidth - 2, "", true);
        }
        lines.push(...renderedInput.map(line => `  ${line}`));
      } else if (field.kind === "choice") {
        const choices = this.fieldValues(field);
        const selected = choices.find(item => item.value === this.values[field.id]);
        const value = selected?.label ?? String(this.values[field.id] ?? "");
        lines.push(truncateToWidth(`${marker}${this.theme.bold(field.label)}  ${this.theme.accent(value)}  ${active ? this.theme.muted("←/→") : ""}`, safeWidth, "", true));
      } else if (field.kind === "toggle" || field.kind === "section") {
        const selected = this.values[field.id] === true;
        const glyph = selected ? this.theme.success("[x]") : this.theme.muted("[ ]");
        lines.push(truncateToWidth(`${marker}${glyph} ${this.theme.bold(field.label)}${field.kind === "section" ? selected ? "  ▾" : "  ▸" : ""}`, safeWidth, "", true));
      }
      if (active) activeEnd = lines.length;
    }
    const buttons = actions.map(action => action.id === this.activeId
      ? this.theme.accent("› " + this.theme.bold(action.label))
      : (action.style === "primary" ? this.theme.bold : this.theme.muted)("  " + action.label)).join("     ");
    const footer = [
      "",
      ...wrapTerminalText(buttons, safeWidth),
      this.saving ? this.theme.muted("Saving…")
        : this.pendingBlur ? this.theme.muted("Loading model defaults…")
        : this.error ? this.theme.error(sanitizeTerminalText(this.error, { preserveSgr: false }))
        : this.theme.muted(activeField?.description ?? "Draft · Save applies all changes · Cancel discards them"),
      ...wrapTerminalText(this.theme.muted(this.options.help
        ?? "↑/↓ Tab move · ←/→ change · Ctrl+S save · Esc cancel"), safeWidth)
    ].map(line => truncateToWidth(line, safeWidth, "", true));
    const maxBody = Math.max(2, this.ui.terminal.rows - header.length - footer.length - 7);
    if (activeField) {
      if (activeStart < this.bodyOffset) this.bodyOffset = activeStart;
      if (activeEnd > this.bodyOffset + maxBody) this.bodyOffset = activeEnd - maxBody;
    }
    this.bodyOffset = Math.max(0, Math.min(this.bodyOffset, lines.length - maxBody));
    const body = lines.slice(this.bodyOffset, this.bodyOffset + maxBody);
    if (lines.length > maxBody) footer.splice(0, 0, this.theme.muted(`  ${this.bodyOffset + 1}–${Math.min(lines.length, this.bodyOffset + maxBody)} / ${lines.length} · ↑/↓ scroll fields`));
    return [...header, ...body, ...footer];
  }

  handleInput(data: string): void {
    if (this.saving || isKeyRelease(data)) return;
    if (matchesKey(data, "ctrl+s")) {
      void this.save();
      return;
    }
    const keybindings = getKeybindings();
    if (keybindings.matches(data, "tui.select.cancel")) {
      this.finish(null);
      return;
    }
    const entries = this.entries();
    if (keybindings.matches(data, "tui.select.up") || matchesKey(data, "shift+tab")) {
      this.move(-1, entries);
      return;
    }
    if (keybindings.matches(data, "tui.select.down") || matchesKey(data, "tab")) {
      this.move(1, entries);
      return;
    }
    const field = this.visibleFields().find(item => item.id === this.activeId);
    if (field?.kind === "choice") {
      if (matchesKey(data, "left")) this.cycle(field, -1);
      else if (matchesKey(data, "right")) this.cycle(field, 1);
      else if (keybindings.matches(data, "tui.select.confirm")) this.cycle(field, 1);
      return;
    }
    if (field?.kind === "toggle" || field?.kind === "section") {
      if (matchesKey(data, "left") || matchesKey(data, "right") || data === " " || keybindings.matches(data, "tui.select.confirm")) {
        this.update(field.id, this.values[field.id] !== true);
      }
      return;
    }
    if (keybindings.matches(data, "tui.select.confirm")) {
      if (field) {
        this.move(1, entries);
        return;
      }
      const action = this.options.actions.find(item => item.id === this.activeId);
      if (action) {
        if (action.id === "save" && this.options.submit) { void this.save(); return; }
        const result = this.options.onAction?.(action.id, { ...this.values });
        if (result?.values) this.updateValues(result.values);
        if (action.id === "save" || action.id === "cancel" || result?.close) {
          this.finish({ action: action.id, values: { ...this.values } });
        }
      }
      return;
    }
    if (field?.kind === "text" || field?.kind === "secret") {
      const input = this.inputs.get(field.id)!;
      input.handleInput(data);
      if (this.values[field.id] !== input.getValue()) this.update(field.id, input.getValue());
    }
  }

  invalidate(): void {
    for (const input of this.inputs.values()) input.invalidate();
  }

  open(): Promise<{ action: string; values: FormValues } | null> {
    return new Promise(resolve => { this.pendingResolve = resolve; });
  }

  close(): void { this.finish(null); }

  private visibleFields(): FormField[] {
    return this.options.fields.filter(field => !field.visibleWhen || field.visibleWhen(this.values));
  }

  private entries(): string[] {
    return [...this.visibleFields().filter(field => field.kind !== "info").map(field => field.id), ...this.options.actions.map(action => action.id)];
  }

  private fieldValues(field: FormField): Array<{ value: string; label: string }> {
    return typeof field.values === "function" ? field.values(this.values) : field.values ?? [];
  }

  private move(delta: number, entries: string[]): void {
    if (!entries.length) return;
    const current = Math.max(0, entries.indexOf(this.activeId));
    this.blur();
    this.activeId = entries[(current + delta + entries.length) % entries.length]!;
  }

  private blur(): void {
    if (!this.options.onBlur || !this.inputs.has(this.activeId)) return;
    const id = this.activeId;
    const before = this.values[id];
    const update = this.options.onBlur(id, { ...this.values }).then(patch => {
      if (this.values[id] === before && patch) this.updateValues(patch);
    });
    const pending = Promise.all([this.pendingBlur, update]).then(() => {}).catch(error => { this.error = error instanceof Error ? error.message : String(error); }).finally(() => {
      if (this.pendingBlur === pending) this.pendingBlur = undefined;
      this.ui.requestRender();
    });
    this.pendingBlur = pending;
  }

  private cycle(field: FormField, delta: number): void {
    const choices = this.fieldValues(field);
    if (!choices.length) return;
    const index = choices.findIndex(item => item.value === this.values[field.id]);
    this.update(field.id, choices[(Math.max(0, index) + delta + choices.length) % choices.length]!.value);
  }

  private update(id: string, value: FormValue): void {
    this.values[id] = value;
    const input = this.inputs.get(id);
    if (input && typeof value === "string") input.setValue(value);
    const additional = this.options.onChange?.(id, value, { ...this.values });
    if (additional) this.updateValues(additional);
    if (!this.entries().includes(this.activeId)) this.activeId = this.entries()[0] ?? "";
  }

  private updateValues(values: Partial<FormValues>): void {
    Object.assign(this.values, values);
    for (const [fieldId, input] of this.inputs) {
      const next = this.values[fieldId];
      input.setValue(typeof next === "string" ? next : "");
    }
  }

  private finish(value: { action: string; values: FormValues } | null): void {
    const resolve = this.pendingResolve;
    this.pendingResolve = undefined;
    resolve?.(value);
  }

  private async save(): Promise<void> {
    if (this.saving) return;
    if (!this.options.submit) { this.finish({ action: "save", values: { ...this.values } }); return; }
    this.saving = true;
    this.error = undefined;
    this.ui.requestRender();
    try {
      this.blur();
      await this.pendingBlur;
      await this.options.submit({ ...this.values });
      this.finish({ action: "save", values: { ...this.values } });
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      if (error && typeof error === "object" && "field" in error && typeof error.field === "string") {
        if (this.options.fields.some(field => field.id === error.field)) {
          const hidden = !this.visibleFields().some(field => field.id === error.field);
          if (hidden && "advanced" in this.values) this.values.advanced = true;
          this.activeId = error.field;
        }
      }
    } finally {
      this.saving = false;
      if (this.pendingResolve) this.restoreFocus?.();
      this.ui.requestRender();
    }
  }
}

class FormPanel implements Component {
  focused = false;
  constructor(private readonly dialog: FormDialog, private readonly theme: ZCodeTheme) {}
  render(width: number): string[] {
    this.dialog.focused = this.focused;
    const innerWidth = Math.max(1, width - 4);
    const rule = this.theme.muted("─".repeat(Math.max(1, width - 2)));
    return [
      this.theme.muted("╭") + rule + this.theme.muted("╮"),
      ...this.dialog.render(innerWidth).map(line => {
        const clipped = truncateToWidth(line, innerWidth, "", true);
        return this.theme.muted("│") + " " + clipped + " ".repeat(Math.max(0, innerWidth - visibleWidth(clipped))) + " " + this.theme.muted("│");
      }),
      this.theme.muted("╰") + rule + this.theme.muted("╯")
    ];
  }
  handleInput(data: string): void { this.dialog.handleInput(data); }
  invalidate(): void { this.dialog.invalidate(); }
}

/** Desktop-style, single-panel form built from pi-tui's native Input component. */
export function promptForm(
  ui: TUI,
  host: Container,
  theme: ZCodeTheme,
  options: FormPromptOptions
): Promise<{ action: string; values: FormValues } | null> {
  const dialog = new FormDialog(ui, options, theme);
  const panel = new FormPanel(dialog, theme);
  const overlayHandle = ui.showOverlay(panel, {
    anchor: "center",
    width: Math.max(1, Math.min(96, ui.terminal.columns)),
    maxHeight: "100%",
    margin: 0
  });
  dialog.restoreFocus = () => ui.setFocus(panel);
  ui.setFocus(panel);
  ui.requestRender();
  return dialog.open().finally(() => {
    overlayHandle.hide();
    ui.requestRender();
  });
}
