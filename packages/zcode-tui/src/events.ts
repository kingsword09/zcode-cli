import { asString, isRecord, type UnknownRecord } from "./types.ts";
import { describeError } from "./error-details.ts";
import type { ToolProgressData } from "./tool-renderers.ts";

export interface StreamEvent {
  type?: string;
  kind?: string;
  delta?: string;
  field?: "text" | "reasoning" | "input" | "output";
  messageId?: string;
  partId?: string;
  sessionId?: string;
  turnId?: string;
  eventId?: string;
  inputSource?: string;
  taskId?: string;
  taskIds?: string[];
  taskKind?: string;
  taskStatus?: string;
  agentId?: string;
  agentType?: string;
  childSessionId?: string;
  targetTurnId?: string;
  inputId?: string;
  pendingInputId?: string;
  pendingInputIds?: string[];
  injectedMessageIds?: string[];
  reason?: string;
  part?: RestoredPart;
  toolName?: string;
  toolCallId?: string;
  input?: unknown;
  result?: unknown;
  error?: unknown;
  errorDetail?: string;
  errorCode?: string;
  errorPhase?: string;
  exceptionType?: string;
  message?: string;
  progress?: ToolProgressData;
  attempt?: number;
  maxAttempts?: number;
  maxRetries?: number;
  nextAttempt?: number;
  delayMs?: number;
  durationMs?: number;
  idleMs?: number;
  timeoutMs?: number;
  dependencies?: string[];
  parallelGroupIndex?: number;
  canRunParallel?: boolean;
  retryable?: boolean;
  raw: UnknownRecord;
}

function nestedRecord(record: UnknownRecord, key: string): UnknownRecord | undefined {
  const value = record[key];
  return isRecord(value) ? value : undefined;
}

function runtimeToolKind(type: string | undefined): string | undefined {
  switch (type) {
    case "tool_call_scheduled": return "scheduled";
    case "tool_call_started": return "started";
    case "tool_call_progress": return "progress";
    case "tool_call_result": return "result";
    case "tool_call_error": return "error";
    case "tool_call_closed": return "closed";
    default: return undefined;
  }
}

const modelNetworkEventTypes = new Set([
  "model_request_started",
  "model_request_completed",
  "model_request_failed",
  "model_retry_scheduled",
  "model_stream_stalled"
]);

export function normalizeEvent(value: unknown): StreamEvent | null {
  if (!isRecord(value)) return null;
  const params = nestedRecord(value, "params");
  const payload = nestedRecord(value, "payload") ?? (params && nestedRecord(params, "payload"));
  const event = payload && (nestedRecord(payload, "event") ?? nestedRecord(payload, "streamEvent"));
  const body = event ?? payload ?? value;
  const toolCall = nestedRecord(body, "toolCall");
  const envelopeType = asString(value.type) ?? (params && asString(params.type));
  const bodyType = asString(body.type);
  const type = bodyType && modelNetworkEventTypes.has(bodyType)
    ? bodyType
    : envelopeType ?? bodyType;
  const partValue = body.part;
  const part = normalizeRestoredPart(partValue);
  const error = body.error;
  const errorRecord = isRecord(error) ? error : undefined;
  const failure = error !== undefined || type === "turn.failed" || type === "turn_error"
    || (type && modelNetworkEventTypes.has(type) && type !== "model_request_started" && type !== "model_request_completed")
    ? describeError(body)
    : undefined;
  const originMeta = nestedRecord(body, "originMeta");
  const tokenTelemetry = nestedRecord(body, "tokenUsage")
    ?? nestedRecord(body, "token_usage")
    ?? nestedRecord(body, "usage");
  const subagentMessage = nestedRecord(body, "subagentMessage");
  const streamRecovery = nestedRecord(body, "streamRecovery");
  const recordNumber = (record: UnknownRecord | undefined, key: string): number | undefined => {
    const field = record?.[key];
    return typeof field === "number" && Number.isFinite(field) ? field : undefined;
  };
  const number = (key: string): number | undefined => {
    return recordNumber(body, key);
  };
  const strings = (key: string): string[] | undefined => {
    const field = body[key];
    return Array.isArray(field)
      ? field.filter((item): item is string => typeof item === "string")
      : undefined;
  };
  const envelopeString = (key: string): string | undefined => asString(body[key])
    ?? asString(value[key])
    ?? (params && asString(params[key]));

  return {
    type,
    kind: asString(body.kind) ?? runtimeToolKind(type),
    delta: asString(body.delta),
    field: ["text", "reasoning", "input", "output"].includes(asString(body.field) ?? "")
      ? asString(body.field) as StreamEvent["field"]
      : undefined,
    messageId: asString(body.messageId)
      ?? asString(body.messageID)
      ?? asString(body.assistantMessageId)
      ?? part?.messageId,
    partId: asString(body.partId) ?? asString(body.partID) ?? part?.partId,
    sessionId: asString(value.sessionId) ?? asString(value.sessionID)
      ?? asString(params?.sessionId) ?? asString(params?.sessionID)
      ?? asString(payload?.sessionId) ?? asString(payload?.sessionID)
      ?? asString(body.sessionId) ?? asString(body.sessionID)
      ?? part?.sessionId,
    turnId: envelopeString("turnId") ?? envelopeString("turnID"),
    eventId: asString(value.eventId)
      ?? (params && asString(params.eventId))
      ?? asString(value.id)
      ?? (params && asString(params.id))
      ?? asString(body.eventId),
    inputSource: envelopeString("inputSource"),
    taskId: envelopeString("taskId")
      ?? envelopeString("taskID")
      ?? (originMeta && asString(originMeta.workId)),
    taskIds: strings("taskIds")
      ?? strings("taskIDs")
      ?? (originMeta && (
        Array.isArray(originMeta.workIds)
          ? originMeta.workIds.filter((item): item is string => typeof item === "string")
          : asString(originMeta.workId) ? [asString(originMeta.workId)!] : undefined
      )),
    taskKind: envelopeString("taskKind") ?? envelopeString("taskType"),
    taskStatus: envelopeString("status"),
    agentId: envelopeString("agentId")
      ?? (subagentMessage && asString(subagentMessage.agentId)),
    agentType: envelopeString("agentType")
      ?? (subagentMessage && asString(subagentMessage.agentType)),
    childSessionId: envelopeString("childSessionId")
      ?? (subagentMessage && asString(subagentMessage.childSessionId)),
    targetTurnId: envelopeString("targetTurnId") ?? envelopeString("targetTurnID"),
    inputId: asString(body.inputId) ?? asString(body.inputID),
    pendingInputId: asString(body.pendingInputId) ?? asString(body.pendingInputID),
    pendingInputIds: strings("pendingInputIds") ?? strings("pendingInputIDs"),
    injectedMessageIds: strings("injectedMessageIds") ?? strings("injectedMessageIDs"),
    reason: asString(body.reason),
    part,
    toolName: asString(body.toolName)
      ?? (toolCall && (asString(toolCall.name) ?? asString(toolCall.toolName)))
      ?? (part?.type === "tool" ? part.toolName : undefined),
    toolCallId: asString(body.toolCallId)
      ?? (toolCall && (asString(toolCall.id) ?? asString(toolCall.toolCallId)))
      ?? (part?.type === "tool" ? part.toolCallId : undefined),
    input: body.input ?? toolCall?.input ?? (part?.type === "tool" ? part.input : undefined),
    result: body.result ?? body.output ?? (part?.type === "tool" ? part.output : undefined),
    error: error ?? (part?.type === "tool" ? part.error : undefined),
    errorDetail: failure?.detail,
    errorCode: asString(body.errorCode),
    errorPhase: asString(body.errorPhase),
    exceptionType: asString(body.exceptionType),
    message: failure?.message ?? asString(body.message)
      ?? asString(body.summaryText)
      ?? (type === "subagent_message" ? asString(body.text) : undefined)
      ?? asString(error)
      ?? (errorRecord && asString(errorRecord.message)),
    progress: {
      elapsedMs: number("elapsedMs"),
      durationMs: number("durationMs") ?? number("duration"),
      pid: number("pid"),
      stdoutBytes: number("stdoutBytes"),
      stderrBytes: number("stderrBytes"),
      outputBytes: number("outputBytes"),
      stdoutTail: asString(body.stdoutTail),
      stderrTail: asString(body.stderrTail),
      description: asString(body.description),
      progress: number("progress"),
      total: number("total"),
      progressMessage: asString(body.progressMessage),
      parentToolCallId: asString(body.parentToolCallId),
      agentId: asString(body.agentId),
      agentType: asString(body.agentType),
      childSessionId: asString(body.childSessionId),
      childToolCallId: asString(body.childToolCallId),
      totalToolUseCount: number("totalToolUseCount"),
      totalTokens: number("totalTokens") ?? number("total_tokens")
        ?? recordNumber(tokenTelemetry, "totalTokens") ?? recordNumber(tokenTelemetry, "total_tokens"),
      inputTokens: number("inputTokens") ?? number("input_tokens")
        ?? recordNumber(tokenTelemetry, "inputTokens") ?? recordNumber(tokenTelemetry, "input_tokens"),
      outputTokens: number("outputTokens") ?? number("output_tokens")
        ?? recordNumber(tokenTelemetry, "outputTokens") ?? recordNumber(tokenTelemetry, "output_tokens"),
      reasoningTokens: number("reasoningTokens") ?? number("reasoning_tokens")
        ?? recordNumber(tokenTelemetry, "reasoningTokens") ?? recordNumber(tokenTelemetry, "reasoning_tokens"),
      outputFile: asString(body.outputFile),
      backgroundTaskId: asString(body.backgroundTaskId)
    },
    attempt: number("attempt") ?? recordNumber(streamRecovery, "retryNumber"),
    maxAttempts: number("maxAttempts"),
    maxRetries: number("maxRetries") ?? recordNumber(streamRecovery, "maxRetries"),
    nextAttempt: number("nextAttempt"),
    delayMs: number("delayMs") ?? number("retryDelayMs"),
    durationMs: number("durationMs") ?? number("duration"),
    idleMs: number("idleMs"),
    timeoutMs: number("timeoutMs"),
    dependencies: Array.isArray(body.dependencies)
      ? body.dependencies.filter((item): item is string => typeof item === "string")
      : undefined,
    parallelGroupIndex: number("parallelGroupIndex"),
    canRunParallel: typeof body.canRunParallel === "boolean" ? body.canRunParallel : undefined,
    retryable: typeof body.retryable === "boolean" ? body.retryable : undefined,
    raw: value
  };
}

export function isModelCancellationEvent(event: StreamEvent): boolean {
  return event.type === "model_request_failed" && (
    event.reason?.toLowerCase() === "cancelled"
    || event.errorCode?.toLowerCase() === "model_request_cancelled"
    || event.exceptionType?.toLowerCase() === "aborterror"
  );
}

export interface StreamEventRedeliveryFilter {
  duplicate(value: object, event: StreamEvent): boolean;
}

/**
 * The runtime forwards every session event to each live subscription (the
 * active prompt, steers, watchers kept open around background-task
 * notification turns), so one event can reach the TUI several times.
 * Streamed deltas are appended rather than replaced, so each redelivery
 * would render again — exact redeliveries of an already-seen event
 * (same eventId, or the same delivered object when no id is attached)
 * must be dropped. Distinct events never share a key: separate deliveries
 * are separate objects, and legitimately repeated delta content produces
 * new event objects each time.
 */
export function createStreamEventRedeliveryFilter(capacity = 256): StreamEventRedeliveryFilter {
  const recent = new Map<string | object, true>();
  return {
    duplicate(value: object, event: StreamEvent): boolean {
      const key: string | object = event.eventId ?? value;
      if (recent.has(key)) {
        recent.delete(key);
        recent.set(key, true);
        return true;
      }
      recent.set(key, true);
      if (recent.size > capacity) {
        const oldest = recent.keys().next().value;
        if (oldest !== undefined) recent.delete(oldest);
      }
      return false;
    }
  };
}

const toolCancellationValues = new Set([
  "aborterror",
  "cancelled",
  "canceled",
  "tool_cancelled",
  "tool_canceled"
]);

export function isToolCancellation(value: unknown): boolean {
  if (value instanceof Error) {
    return toolCancellationValues.has(value.name.toLowerCase())
      || /\b(?:tool|command|process|bash)\b.{0,40}\b(?:cancelled|canceled)\b/iu.test(value.message);
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return toolCancellationValues.has(normalized)
      || /\b(?:tool|command|process|bash)\b.{0,40}\b(?:cancelled|canceled)\b/iu.test(value);
  }
  if (!isRecord(value)) return false;
  const markers = [value.type, value.code, value.name, value.status, value.reason];
  if (markers.some((marker) => (
    typeof marker === "string" && toolCancellationValues.has(marker.trim().toLowerCase())
  ))) return true;
  return value.error !== value && isToolCancellation(value.error);
}

export function responseText(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  return asString(value.response) ?? asString(value.message) ?? asString(value.text);
}

export function modelLabel(value: unknown): string {
  if (typeof value === "string") return value;
  if (!isRecord(value)) return "default";
  const model = asString(value.modelId) ?? asString(value.id) ?? asString(value.name);
  const provider = asString(value.providerId) ?? asString(value.provider);
  if (provider && model && !model.includes("/")) return `${provider}/${model}`;
  return model ?? "default";
}

export interface PartIdentity {
  partId?: string;
  messageId?: string;
  sessionId?: string;
}

export type RestoredPart = PartIdentity & (
  | { type: "text"; text: string }
  | { type: "thought"; text: string }
  | {
    type: "tool";
    toolCallId?: string;
    toolName: string;
    input?: unknown;
    output?: unknown;
    resultDisplay?: unknown;
    error?: unknown;
    status: string;
    title?: string;
    metadata?: UnknownRecord;
    parentToolCallId?: string;
    childToolCallId?: string;
    agentId?: string;
    agentType?: string;
    childSessionId?: string;
  }
  | { type: "file"; text: string; filename?: string; mime?: string; url?: string; metadata?: UnknownRecord }
  | { type: "step-start"; text: string; snapshot?: string }
  | { type: "step-finish"; text: string; reason?: string; snapshot?: string; cost?: number; tokens?: unknown }
  | { type: "snapshot"; text: string; snapshot?: string }
  | { type: "patch"; text: string; hash?: string; files: string[] }
  | { type: "retry"; text: string; attempt?: number; error?: unknown }
  | { type: "compaction"; text: string; reason?: string; summaryMessageId?: string; metadata?: UnknownRecord }
  | {
    type: "subagent";
    text: string;
    agent?: string;
    description?: string;
    prompt?: string;
    model?: string;
    command?: string;
  }
  | { type: "agent"; text: string; name?: string }
);

export interface RestoredMessage {
  messageId?: string;
  /** Effective model used for this assistant message, when persisted by runtime. */
  model?: string;
  role: "user" | "assistant" | "system";
  parts: RestoredPart[];
}

function partIdentity(value: UnknownRecord): PartIdentity {
  return {
    partId: asString(value.partId) ?? asString(value.partID) ?? asString(value.id),
    messageId: asString(value.messageId) ?? asString(value.messageID),
    sessionId: asString(value.sessionId) ?? asString(value.sessionID)
  };
}

function errorMessage(value: unknown): string | undefined {
  if (value instanceof Error) return value.message;
  if (typeof value === "string") return value;
  return isRecord(value) ? asString(value.message) ?? asString(value.name) : undefined;
}

function modelReference(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (!isRecord(value)) return undefined;
  const provider = asString(value.providerId) ?? asString(value.providerID);
  const model = asString(value.modelId) ?? asString(value.modelID) ?? asString(value.id);
  return provider && model ? `${provider}/${model}` : model;
}

export function normalizeRestoredPart(value: unknown): RestoredPart | undefined {
  if (typeof value === "string") return value ? { type: "text", text: value } : undefined;
  if (!isRecord(value)) return undefined;
  const identity = partIdentity(value);
  const type = asString(value.type)?.toLowerCase();
  if (type === "text") {
    const text = asString(value.text) ?? asString(value.content) ?? asString(value.value);
    return text !== undefined ? { ...identity, type: "text", text } : undefined;
  }
  if (type === "thought" || type === "reasoning") {
    const text = asString(value.text) ?? asString(value.content);
    return text !== undefined ? { ...identity, type: "thought", text } : undefined;
  }
  if (type === "tool") {
    const state = nestedRecord(value, "state");
    const metadata = (state && nestedRecord(state, "metadata")) ?? nestedRecord(value, "metadata");
    const toolName = asString(value.toolName) ?? asString(value.tool) ?? asString(value.name) ?? "tool";
    const relation = (key: string): string | undefined => asString(value[key])
      ?? (state && asString(state[key]))
      ?? (metadata && asString(metadata[key]));
    return {
      ...identity,
      type: "tool",
      toolCallId: asString(value.toolCallId) ?? asString(value.callId) ?? asString(value.callID),
      toolName,
      input: state?.input ?? value.input,
      output: state?.output ?? value.output,
      resultDisplay: value.resultDisplay ?? value.display ?? metadata?.resultDisplay ?? metadata?.display,
      error: state?.error ?? value.error,
      status: (state && asString(state.status)) ?? asString(value.status) ?? "completed",
      title: (state && asString(state.title)) ?? asString(value.title),
      metadata,
      parentToolCallId: relation("parentToolCallId"),
      childToolCallId: relation("childToolCallId"),
      agentId: relation("agentId"),
      agentType: relation("agentType"),
      childSessionId: relation("childSessionId")
    };
  }
  if (type === "file" || type === "image") {
    const filename = asString(value.filename);
    const url = asString(value.url);
    const mime = asString(value.mime) ?? asString(value.mimeType) ?? asString(value.mediaType);
    const label = filename ?? url ?? "attachment";
    return {
      ...identity,
      type: "file",
      text: `[Attached file: ${label}]`,
      filename,
      url,
      mime,
      metadata: nestedRecord(value, "metadata")
    };
  }
  if (type === "step-start") {
    return { ...identity, type: "step-start", text: "Model step started", snapshot: asString(value.snapshot) };
  }
  if (type === "step-finish") {
    const reason = asString(value.reason);
    const cost = typeof value.cost === "number" && Number.isFinite(value.cost) ? value.cost : undefined;
    const total = isRecord(value.tokens) && typeof value.tokens.total === "number" ? value.tokens.total : undefined;
    const details = [reason, total !== undefined ? `${total.toLocaleString()} tokens` : undefined].filter(Boolean).join(" · ");
    return {
      ...identity,
      type: "step-finish",
      text: details ? `Model step finished · ${details}` : "Model step finished",
      reason,
      snapshot: asString(value.snapshot),
      cost,
      tokens: value.tokens
    };
  }
  if (type === "snapshot") {
    return { ...identity, type: "snapshot", text: "Workspace snapshot created", snapshot: asString(value.snapshot) };
  }
  if (type === "patch") {
    const files = Array.isArray(value.files)
      ? value.files.filter((item): item is string => typeof item === "string")
      : [];
    return {
      ...identity,
      type: "patch",
      text: files.length > 0 ? `Checkpoint recorded · ${files.length} ${files.length === 1 ? "file" : "files"}` : "Checkpoint recorded",
      hash: asString(value.hash),
      files
    };
  }
  if (type === "retry") {
    const attempt = typeof value.attempt === "number" ? `attempt ${value.attempt}` : "retry";
    const error = errorMessage(value.error);
    return {
      ...identity,
      type: "retry",
      text: [attempt, error].filter(Boolean).join(" · "),
      attempt: typeof value.attempt === "number" ? value.attempt : undefined,
      error: value.error
    };
  }
  if (type === "compaction") {
    const reason = asString(value.reason);
    return {
      ...identity,
      type: "compaction",
      text: reason ? `Conversation compacted · ${reason}` : "Conversation compacted",
      reason,
      summaryMessageId: asString(value.summaryMessageId),
      metadata: nestedRecord(value, "metadata")
    };
  }
  if (type === "subagent" || type === "subtask") {
    const description = asString(value.description) ?? asString(value.name) ?? asString(value.agent) ?? "Subagent";
    return {
      ...identity,
      type: "subagent",
      text: description,
      agent: asString(value.agent),
      description,
      prompt: asString(value.prompt),
      model: modelReference(value.model),
      command: asString(value.command)
    };
  }
  if (type === "agent") {
    const name = asString(value.name) ?? asString(value.agent) ?? "Agent";
    return { ...identity, type: "agent", text: name, name };
  }
  const text = asString(value.text) ?? asString(value.content) ?? asString(value.value);
  return text ? { ...identity, type: "text", text } : undefined;
}

export function restoredMessages(value: unknown): RestoredMessage[] {
  if (!Array.isArray(value)) return [];
  const messages: RestoredMessage[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const info = nestedRecord(item, "info");
    const rawRole = asString(item.role) ?? (info && asString(info.role));
    const role = rawRole === "user"
      ? "user"
      : rawRole === "assistant" || rawRole === "agent"
        ? "assistant"
        : "system";
    const direct = asString(item.text) ?? asString(item.content);
    const model = modelReference(item.model)
      ?? modelReference({
        providerId: item.providerId ?? item.providerID ?? (info && (info.providerId ?? info.providerID)),
        modelId: item.modelId ?? item.modelID ?? (info && (info.modelId ?? info.modelID))
      });
    const structured = Array.isArray(item.parts)
      ? item.parts.map(normalizeRestoredPart).filter((part): part is RestoredPart => Boolean(part))
      : [];
    const hasTextPart = structured.some((part) => part.type === "text");
    const parts = direct && !hasTextPart ? [{ type: "text", text: direct } satisfies RestoredPart, ...structured] : structured;
    if (parts.length > 0) {
      messages.push({
        messageId: asString(item.messageId) ?? asString(item.messageID) ?? (info && (asString(info.messageId) ?? asString(info.id))),
        ...(model ? { model } : {}),
        role,
        parts
      });
    }
  }
  return messages;
}

export function historyText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (!isRecord(value)) return undefined;
  return asString(value.text) ?? asString(value.input) ?? asString(value.content);
}
