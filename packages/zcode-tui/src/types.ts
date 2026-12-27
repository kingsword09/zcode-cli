export type UnknownRecord = Record<string, unknown>;

export interface SlashCommandOption {
  name?: string;
  aliases?: string[];
  description?: string;
  summary?: string;
  inputHint?: string;
  argumentHint?: string;
  usage?: string;
}

export interface PromptCallOptions {
  abortSignal?: AbortSignal;
  delivery?: "auto" | "start_turn" | "steer_active_turn";
  /** Requested pending-input classification; steers need "guide" to be injected into the active turn. */
  queueDelivery?: "guide" | "queue";
  expectedTurnId?: string;
  inputId?: string;
  pendingInputReservationId?: string;
  pendingInputId?: string;
  queryId?: string;
  onEvent?: (event: unknown) => void | Promise<void>;
  requestPermission?: (request: unknown, context?: unknown) => Promise<unknown>;
}

export type PermissionRequester = (request: unknown, context?: unknown) => Promise<unknown>;

export interface InterruptTurnOptions {
  pendingInputIds?: string[];
  reason?: string;
  reservationId?: string;
  waitForIdle?: boolean;
}

export interface WorkspacePathSuggestionRequest {
  token: string;
  limit?: number;
  abortSignal?: AbortSignal;
}

export interface WorkspacePathSuggestion {
  kind: "file" | "directory";
  path: string;
}

export interface WorkspacePathSuggestionResult {
  items: WorkspacePathSuggestion[];
  truncated: boolean;
}

export type ListWorkspacePathSuggestions = (
  request: WorkspacePathSuggestionRequest
) => Promise<WorkspacePathSuggestionResult>;

export interface SkillSuggestion {
  name: string;
  description?: string;
  qualifiedName?: string;
  whenToUse?: string;
  source?: string;
  scope?: string;
}

export interface SkillSuggestionResult {
  skills: SkillSuggestion[];
  diagnostics?: unknown[];
  totalDiscovered?: number;
}

export interface TuiManagedWorktree {
  bucket: string;
  path: string;
  cwd?: string;
  branch?: string;
  head: string;
  dirty: boolean;
}

export type ListSkills = () => Promise<SkillSuggestionResult>;

export type ListPluginReferences = () => Promise<unknown>;

/** Stable boundary consumed by the local TUI; upstream details stay in the bridge. */
export interface RuntimeAdapter {
  readProviderConfig?: () => Promise<unknown>;
  createProvider?: (input: { templateId?: string; providerName: string; apiKey: string; apiType?: string; baseUrl?: string }) => Promise<unknown>;
  saveProviderConfig?: (input: { providerId: string; templateId?: string | null; providerName?: string; enabled?: boolean; config: unknown; revision?: string }) => Promise<unknown>;
  deleteProvider?: (providerId: string) => Promise<unknown>;
  addProviderModel?: (providerId: string, modelId: string, config?: unknown, smart?: boolean, revision?: string) => Promise<unknown>;
  resolveProviderModelConfig?: (providerId: string, modelId: string) => Promise<unknown>;
  deleteProviderModel?: (providerId: string, modelId: string) => Promise<unknown>;
  setProviderModelEnabled?: (providerId: string, modelId: string, enabled: boolean) => Promise<unknown>;
  saveProviderModelConfig?: (input: { providerId: string; modelId: string; config: unknown; smart: boolean; revision: string }) => Promise<unknown>;
  retuneWorkflowConcurrency?: (input: { runId: string; maxConcurrency: number | null }) => Promise<unknown>;
  saveWorkflowRun?: (input: { runId: string; name: string; scope: "project" | "global"; description: string; overwrite?: boolean }) => Promise<unknown>;
  listSavedWorkflows?: () => Promise<unknown>;
  readSavedWorkflow?: (input: { name: string; scope: "project" | "global" }) => Promise<unknown>;
  startSavedWorkflow?: (input: { name: string; scope: "project" | "global"; args?: Record<string, unknown> }) => Promise<unknown>;
  listWorkflowRuns?: () => Promise<unknown>;
  replayWorkflowRuns?: (input: { excludeRunIds: ReadonlySet<string> }) => Promise<unknown>;
  reduceWorkflowRuns?: (state: unknown, event: unknown) => unknown;
  getMainSessionId?: () => string | undefined;
  loadSessionTranscript?: () => Promise<unknown>;
  loadSessionContextMessages?: () => Promise<unknown>;
  listPluginReferences?: ListPluginReferences;
  listSkills?: ListSkills;
  listModelOptions?: () => Promise<unknown[]>;
  readDefaultModel?: () => Promise<string | undefined>;
  setDefaultModel?: (model: string) => Promise<unknown>;
  reloadModelOptions?: () => Promise<unknown[]>;
  setTransientModel?: (modelId: string) => Promise<unknown>;
  readSessionModel?: () => Promise<unknown>;
  recallPreviousInput?: (skip: number) => Promise<unknown>;
  readGoal?: () => Promise<unknown>;
  readTodos?: () => Promise<unknown>;
  readRuntimeProjection?: () => Promise<unknown>;
  readSessionUsage?: () => Promise<unknown>;
  readSessionResumeTarget?: () => Promise<string | undefined>;
  readSessionDatabasePath?: () => Promise<string | undefined>;
  cancelBackgroundTask?: (taskId: string, executionId?: string) => Promise<unknown>;
  sendBackgroundTaskMessage?: (options: {
    taskId: string;
    message: string;
    summary: string;
    restart?: boolean;
    executionId?: string;
  }) => Promise<unknown>;
  previewFileRewind?: (targetMessageIds: string[]) => Promise<unknown>;
  applyFileRewind?: (targetMessageIds: string[]) => Promise<unknown>;
  interruptTurn?: (options: InterruptTurnOptions) => Promise<unknown>;
  sendInput?: (input: unknown, options: PromptCallOptions) => Promise<unknown>;
  promoteQueuedInput?: (
    input: unknown,
    pendingInputIds: string[],
    options: PromptCallOptions
  ) => Promise<unknown>;
  submitPrompt: (input: unknown, options: PromptCallOptions) => Promise<unknown>;
  setMode?: (mode: string) => Promise<unknown>;
  /** Saves the session if needed, then persists a user-owned title (`title_source='custom'`). */
  setCustomSessionTitle?: (options: { title: string; traceContext?: unknown }) => Promise<unknown>;
  /** Returns the current session's custom title, or undefined for other title sources. */
  readCustomSessionTitle?: () => Promise<unknown>;
  readExecutionState?: () => Promise<unknown>;
  setPlanEnabled?: (enabled: boolean) => Promise<unknown>;
  listMcpServers?: () => Promise<unknown>;
  refreshWorkflowPanel?: (options: { runId?: string }) => Promise<unknown>;
  stopWorkflow?: (options: { runId: string }) => Promise<unknown>;
  subscribeWorkflowEvents?: (listener: (event: unknown) => void) => (() => void) | void;
  subscribeSessionEvents?: (listener: (event: unknown) => void | Promise<void>) => (() => void) | void;
  createManagedWorktree?: (directory: string) => Promise<TuiManagedWorktree>;
  listManagedWorktrees?: (directory: string) => Promise<TuiManagedWorktree[]>;
  restartTuiAtDirectory?: (directory: string) => void;
}

export interface TuiOptions extends RuntimeAdapter {
  registerPermissionRequester?: (requester: PermissionRequester) => () => void;
  loadStartupOptions?: () => Promise<TuiStartupOptions>;
  initialMode?: string;
  initialPlanEnabled?: boolean;
  initialModel?: unknown;
  initialThoughtLevel?: string;
  showReasoning?: boolean;
  initialTuiMode?: "regular" | "fullscreen";
  loginRequired?: boolean;
  locale?: string;
  theme?: string;
  developerMode?: boolean;
  version?: string;
  workspaceDirectory?: string;
  workspaceGitBranch?: string;
  noColor?: boolean;
  effortOptions?: unknown[];
  modelOptions?: unknown[];
  slashCommands?: SlashCommandOption[];
  stdin?: NodeJS.ReadStream;
  stdout?: NodeJS.WriteStream;
  stderr?: NodeJS.WriteStream;
  listWorkspacePathSuggestions?: ListWorkspacePathSuggestions;
  writeClipboardText?: (text: string) => Promise<void>;
  readClipboardText?: (options?: { abortSignal?: AbortSignal }) => Promise<string | undefined>;
  readClipboardImage?: (options?: { abortSignal?: AbortSignal }) => Promise<unknown>;
}

export type TuiStartupOptions = Pick<TuiOptions,
  | "initialMode"
  | "initialModel"
  | "initialThoughtLevel"
  | "loginRequired"
  | "locale"
  | "theme"
  | "modelOptions"
  | "effortOptions"
  | "slashCommands"
  | "workspaceGitBranch"
>;

export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
