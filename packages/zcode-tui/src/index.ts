import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { constants as osConstants } from "node:os";
import { basename } from "node:path";

import { missingCodingPlanKey } from "../../../src/prompt-preflight.ts";
import { writeTuiShowReasoning } from "../../../src/runtime-config-bridge.ts";
import {
  providerApiTypes,
  providerApiFormat,
  providerDisplayName,
  providerHasConfiguredKey,
  readEffectiveProviders,
  readManagedProviderTemplates,
  readManagedProviders,
  readManagedModelIds,
  validateProviderBaseUrl
} from "../../../src/provider-manager.ts";
import { editProviderModelSettings } from "./provider-model-settings.ts";
import { loadTuiStartupOptions } from "./startup.ts";
import { preflightSubmission } from "./prompt-preflight.ts";
import {
  clearSetupPending,
  readConfiguredModelAccess,
  hasConfiguredProviderAccess,
  readSetupPending
} from "../../../src/model-access.ts";

import {
  availableUpdateVersion,
  readStartupUpdate,
  refreshUpdateCache,
  type StartupUpdateCheck
} from "../../../src/update-check.ts";

import {
  Container,
  isKeyRelease,
  isViewportTUI,
  Markdown,
  matchesKey,
  ProcessTerminal,
  ScrollView,
  Spacer,
  Text,
  TuiAltScreen,
  TuiMainScreen,
  VStack,
  type TUI,
  type TuiMode,
  type Component,
  type OverlayHandle,
  type OverlayOptions,
  type SlashCommand
} from "@earendil-works/pi-tui";
import { AltScreenSearchComponent } from "@earendil-works/pi-tui/dist/alt-screen-search.js";

import {
  attachmentSummary,
  clipboardImageAttachment,
  promptInput,
  type PromptImageAttachment
} from "./attachments.ts";
import { AttachmentBar } from "./attachment-bar.ts";
import { AssistantStream } from "./assistant-stream.ts";
import { describeError, type ErrorDetails } from "./error-details.ts";
import { BackgroundTaskEventStore } from "./background-task-events.ts";
import { deliveredBackgroundTaskIds } from "./background-task-notifications.ts";
import { listRecentSessions, sessionChoiceItem } from "./session-picker.ts";
import { readBackgroundTaskOutput } from "./background-task-output.ts";
import { BoundedToolText, toolTextValue } from "./bounded-tool-text.ts";
import { choose, promptText, type ChoiceItem } from "./choice-dialog.ts";
import { promptForm, type FormField, type FormValues } from "./form-dialog.ts";
import {
  initialColorScheme,
  queryTerminalColorScheme,
  themePreference,
  type ZCodeThemePreference
} from "./color-scheme.ts";
import {
  createStreamEventRedeliveryFilter,
  historyText,
  isModelCancellationEvent,
  isToolCancellation,
  modelLabel,
  normalizeEvent,
  responseText,
  restoredMessages,
  type RestoredMessage,
  type RestoredPart,
  type StreamEvent
} from "./events.ts";
import { buildExitSummary } from "./exit-summary.ts";
import { PlanEditor } from "./plan-editor.ts";
import { FooterBar } from "./footer-bar.ts";
import {
  ContextDetailView,
  StatusDetailView,
  type ContextDetailRefreshData
} from "./context-status-view.ts";
import { estimateTranscriptContextBreakdown } from "./context-breakdown.ts";
import {
  extractContextCacheTrend,
  findActiveBranchMessageIds,
  type ContextCacheTrend
} from "./context-cache.ts";
import {
  DiffDetailPage,
  diffBrowserSources,
  diffFileDescription,
  type DiffBrowserSource
} from "./diff-browser.ts";
import { FileDiffView, type FileDiffData } from "./file-diff-view.ts";
import {
  formatTokens,
  goalStatusLabel,
  goalStatusText,
  normalizeGoal,
  type GoalState
} from "./goal-status.ts";
import {
  answeredQuestionInput,
  collectUserQuestionAnswers,
  defaultPermissionChoices,
  isAskUserQuestionTool,
  isExitPlanModeTool,
  parseUserQuestions,
  planText,
  type UserQuestionAnswerResult,
  type UserQuestion
} from "./interactions.ts";
import { PermissionPreview } from "./permission-view.ts";
import { PermissionRequestQueue, permissionRequestSignal } from "./permission-request-queue.ts";
import { createRuntimePluginReferenceLister } from "./plugin-references.ts";
import {
  formatWorkflowPanel,
  isMcpPickerRequest,
  isTerminalWorkflowStatus,
  mcpPicker,
  workflowRunPicker,
  workflowSelectedRunId,
  workflowStatus
} from "./panels.ts";
import {
  notificationDeliveryLabel,
  notificationSettings,
  readNotificationSettings,
  readStoredNotificationSettings,
  TurnNotifier,
  writeNotificationSettings,
  type NotificationCondition,
  type NotificationMethod,
  type NotificationSettings,
  type TerminalFocusState,
  type TurnNotificationKind
} from "./notifications.ts";
import { watchStreamErrors } from "./stream-error-guard.ts";
import { stopTui } from "./terminal-cleanup.ts";
import {
  readTuiMode,
  resolveTuiMode,
  writeTuiMode
} from "./tui-mode.ts";
import {
  readCopyOnSelect,
  writeCopyOnSelect
} from "./copy-on-select.ts";
import {
  readToolCallStyle,
  writeToolCallStyle,
  type ToolCallStyle
} from "./tool-call-style.ts";
import {
  effortPicker,
  explicitModelRequest,
  isEffortPickerRequest,
  isModePickerRequest,
  isModelDefaultRequest,
  isModelPickerRequest,
  modePicker,
  modelPicker,
  sessionRenameRequest,
  type PickerSpec
} from "./selectors.ts";
import { RichMarkdown } from "./rich-markdown.ts";
import {
  fileRewindPreview,
  rewindCommand,
  rewindTargetLabel,
  rewindTargets,
  type FileRewindPreview,
  type RewindScope,
  type RewindTarget
} from "./rewind.ts";
import { isVisibleProtocolPart, ProtocolPartView } from "./protocol-part-view.ts";
import { InputQueue, type QueuedSubmission } from "./input-queue.ts";
import { QueuedInputView } from "./queued-input-view.ts";
import { RuntimeActivityView } from "./runtime-activity-view.ts";
import { DynamicWorkflows, workflowRunDetail } from "./dynamic-workflows.ts";
import { requestWorkflowApproval, retuneWorkflow, saveWorkflow, showSavedWorkflows, workflowAdjustableSettings, type WorkflowDialogs } from "./workflow-management.ts";
import { RuntimeContextCache } from "./runtime-context-cache.ts";
import {
  runtimeActivityActive,
  runtimeContextChanged,
  runtimeContextRefreshNeeded,
  runtimePollInterval,
  runtimeRefreshNeeded,
  runtimePollStateChanged,
  type RuntimePollState
} from "./runtime-poll.ts";
import {
  parseSelectionCommand,
  protectSubmission,
  redactSecrets,
  selectionSubmission,
  type ProtectedSubmission,
  type SelectionCommand
} from "./selection-command.ts";
import {
  emitSessionTerminalTitle,
  normalizeSessionTitle,
  SESSION_TITLE_SPINNER_FRAME_DURATION_MS,
  sessionTitleFromFirstMessage,
  sessionTitleSpinnerFrame
} from "./session-title.ts";
import { SkillCatalog } from "./skills.ts";
import {
  isActiveBackgroundJob,
  mergeProjectionContextSummary,
  normalizeRuntimeProjection,
  normalizeTodoGroups,
  normalizeTodos,
  type RuntimeBackgroundJob,
  type RuntimeContextUsage,
  type RuntimeProjectionSnapshot,
  type RuntimeTodo,
  type RuntimeTodoGroup
} from "./runtime-projection.ts";
import {
  contextRemainingPercent,
  mergeMetrics,
  mergeProjectionMetrics,
  projectionMetrics,
  sessionIdFromUsage,
  usageMetrics,
  type SessionMetrics
} from "./session-status.ts";
import {
  appliesToSetting,
  modes,
  nextMode,
  nextPickerCommand,
  nextPickerValue,
  normalizedMode,
  settingTargetForCommand,
  transcriptPageDirection,
  type Mode,
  type SettingTarget
} from "./shortcuts.ts";
import { createTheme, type ZCodeTheme } from "./theme.ts";
import { StatusLine, type StatusLineField } from "./status-line.ts";
import { readQuotaStatusline } from "./quota-statusline.ts";
import { HelpSummaryView } from "./help-summary-view.ts";
import { QuotaView } from "./quota-view.ts";
import { loadCurrentQuotaOverview } from "../../../src/quota.ts";
import { SystemEventView, type SystemEventData } from "./system-event-view.ts";
import { sanitizeTerminalText, stripCaretHighlight } from "./terminal-text.ts";
import { ThinkingView } from "./thinking-view.ts";
import { ToolGroupView } from "./tool-group-view.ts";
import { ToolTreeView } from "./tool-tree-view.ts";
import { TurnDiffStore } from "./turn-diff-store.ts";
import {
  isAgentDispatchTool,
  isGroupedInformationTool,
  type ToolProgressData
} from "./tool-renderers.ts";
import {
  compactTerminalToolOptions,
  isTerminalToolState,
  ToolExecutionView,
  toolSucceeded
} from "./tool-view.ts";
import { Transcript } from "./transcript.ts";
import {
  TURN_TIMER_FRAME_DURATION_MS,
  turnStatusText,
  turnTimerAnimationEnabled
} from "./turn-status.ts";
import { TurnPresentationRegistry } from "./turn-presentation-registry.ts";
import { TurnWorkTracker } from "./turn-work-tracker.ts";
import { asString, isRecord, type PromptCallOptions, type TuiManagedWorktree, type TuiOptions } from "./types.ts";
import { UpdateAvailableView, updateCommand } from "./update-available-view.ts";
import {
  FullscreenHeader,
  SessionWelcome
} from "./fullscreen-header.ts";
import { WorkspaceAutocompleteProvider } from "./workspace-autocomplete.ts";
import { readWorkspaceDiff } from "./workspace-diff.ts";
import { workedDurationLabel, WorkDurationView } from "./work-duration-view.ts";

interface ToolViewState {
  id: string;
  blockId: string;
  name: string;
  view: ToolExecutionView;
  tree: ToolTreeView;
  group?: ToolGroupView;
  parentToolCallId?: string;
  nested: boolean;
  messageId?: string;
  partId?: string;
  input?: unknown;
  inputText: BoundedToolText;
  outputText?: BoundedToolText;
  state: string;
  result?: unknown;
  error?: unknown;
  progress?: ToolProgressData;
  diffs?: FileDiffData[];
  retainedPayloadTruncated?: boolean;
}

const toolLifecycleEventKinds = new Set([
  "tool_input_start",
  "tool_input_delta",
  "tool_input_end",
  "tool_call",
  "scheduled",
  "started",
  "progress",
  "result",
  "error",
  "closed"
]);

const runtimeCommandSummaries = new Map([
  [
    "login",
    "Sign in with Z.AI/BigModel OAuth or a Coding Plan API key (`/login` opens a method picker)"
  ],
  ["new", "Start a fresh session (alias: /clear)"],
  ["setup", "Run the first-run setup wizard (model access, desktop import)"]
]);

const terminalThemeQueryTimeoutMs = 100;
const exitUsageQueryTimeoutMs = 250;
const fullscreenWelcomeTransitionMs = 180;
const terminalFocusIn = "\x1b[I";
const updateAvailableBlockId = "update_available";
const modelStatusBlockIdPrefix = "model_status";
const questionBackValue = "__back__";
const questionOtherValue = "__other__";
const questionDoneValue = "__done__";
const backgroundTaskAttentionStatuses = new Set(["failed", "timed_out", "spawn_error", "lost"]);
const defaultBackgroundResumeMessage =
  "Continue the assigned task from the last completed step. Re-check the current workspace state and finish the remaining work.";

function isMouseMultiplexer(): boolean {
  const term = process.env.TERM?.toLowerCase() ?? "";
  return process.env.TMUX !== undefined
    || process.env.ZELLIJ !== undefined
    || process.env.STY !== undefined
    || term.startsWith("tmux")
    || term.startsWith("screen");
}

function scrollbarHoverProbe(data: string): string | undefined {
  if (!isMouseMultiplexer()) return undefined;
  const match = /^\x1b\[<(\d+);(\d+);(\d+)M$/u.exec(data);
  if (!match) return undefined;
  const button = Number(match[1]);
  if ((button & 32) !== 0 || (button & 3) !== 0) return undefined;
  return `\x1b[<35;${match[2]};${match[3]}M`;
}

function backgroundTaskKindLabel(job: RuntimeBackgroundJob): string {
  switch (job.taskKind) {
    case "local_agent": return job.agentType ? `Agent (${job.agentType})` : "Agent";
    case "local_bash": return "Bash";
    case "local_workflow": return "Workflow";
    case "monitor_mcp": return "Monitor";
    default: return job.toolName ?? "Task";
  }
}

function backgroundTaskSortRank(job: RuntimeBackgroundJob): number {
  if (isActiveBackgroundJob(job)) return 0;
  if (backgroundTaskAttentionStatuses.has(job.status)) return 1;
  return 2;
}

function backgroundAgentPart(part: RestoredPart): boolean {
  if (part.type !== "tool") return false;
  if (!isAgentDispatchTool(part.toolName)) return false;
  const input = isRecord(part.input) ? part.input : undefined;
  const output = isRecord(part.output) ? part.output : undefined;
  const nestedOutput = isRecord(output?.output) ? output.output : undefined;
  return input?.run_in_background === true
    || output?.isAsync === true
    || output?.status === "async_launched"
    || output?.status === "backgrounded"
    || typeof output?.backgroundTaskId === "string"
    || nestedOutput?.isAsync === true
    || nestedOutput?.status === "async_launched"
    || nestedOutput?.status === "backgrounded"
    || typeof nestedOutput?.backgroundTaskId === "string";
}

/**
 * Conversation-facing notice for a task-center action (resume / restart /
 * guidance). Side-channel task actions are invisible to the model otherwise —
 * surfacing them through the main conversation lets the coordinator wait on
 * the task with TaskOutput(block=true) instead of finalizing without it.
 */
function taskCoordinatorNotice(job: RuntimeBackgroundJob, restart: boolean, message: string): string {
  const label = job.description ? `${job.taskId} (${job.description})` : job.taskId;
  const lead = restart
    ? `Background task ${label} was restarted from the task center with the instruction:`
    : isActiveBackgroundJob(job)
      ? `Guidance was sent to background task ${label}:`
      : `Background task ${label} was resumed from the task center with the instruction:`;
  return [
    lead,
    `"${message}"`,
    "If your current work depends on this task, call TaskOutput with block=true to wait for its result before giving your final answer; otherwise continue and its completion notification will arrive automatically."
  ].join("\n");
}

function backgroundCancellationFailure(value: unknown): string | undefined {
  if (isRecord(value) && value.cancelled === true) return undefined;
  if (!isRecord(value)) return "cancellation was not confirmed";
  const reason = asString(value.reason)?.replaceAll("_", " ");
  const status = asString(value.status)?.replaceAll("_", " ");
  return [reason, status ? `status ${status}` : undefined].filter(Boolean).join(" · ")
    || "cancellation was not confirmed";
}

function backgroundToolPartIds(parts: readonly RestoredPart[]): Set<string> {
  const hidden = new Set<string>();
  for (const part of parts) {
    if (!backgroundAgentPart(part) || part.type !== "tool") continue;
    const id = part.toolCallId ?? part.partId;
    if (id) hidden.add(id);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const part of parts) {
      if (part.type !== "tool" || !part.parentToolCallId || !hidden.has(part.parentToolCallId)) continue;
      const id = part.toolCallId ?? part.partId;
      if (!id || hidden.has(id)) continue;
      hidden.add(id);
      changed = true;
    }
  }
  return hidden;
}

function modelRetryProgress(event: StreamEvent, phase: "scheduled" | "started"): string {
  const retryNumber = phase === "started"
    ? Math.max(1, (event.attempt ?? 2) - 1)
    : Math.max(1, (event.nextAttempt ?? ((event.attempt ?? 1) + 1)) - 1);
  const maxRetries = event.maxRetries
    ?? (event.maxAttempts !== undefined ? Math.max(1, event.maxAttempts - 1) : undefined);
  return `${retryNumber}${maxRetries !== undefined ? `/${maxRetries}` : ""}`;
}

const doubleEscapeTimeoutMs = 800;
const customProviderHelpCommand = "__zcode_custom_provider_help__";
const rewindEscapeHint = "Esc again to rewind conversation";
const recentSteerCommitGuardMs = 400;

interface SendInputDisposition {
  accepted: boolean;
  pendingInputId?: string;
  targetTurnId?: string;
  reason?: string;
}

interface PendingSteerInterrupt {
  abortController: AbortController;
  reservationId: string;
  turnEpoch: number;
}

export function shouldUseNoBrowserForLogin(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (env.SSH_CONNECTION?.trim() || env.SSH_TTY?.trim()) return true;
  if (platform !== "linux") return false;
  return !env.DISPLAY?.trim() && !env.WAYLAND_DISPLAY?.trim();
}

export function shouldSuspendForLoginCommand(command: string): boolean {
  return command === "/login zai-coding-plan";
}

export function suspendedZaiLoginCommand(
  env: NodeJS.ProcessEnv = process.env,
  runtimeExecutable = process.execPath,
  runtimeEntry = process.argv[1]
): { args: string[]; program: string } {
  const executable = env.ZCODE_APP_CLI_EXECUTABLE?.trim();
  const launcher = env.ZCODE_APP_CLI_ENTRY?.trim();
  if (executable && launcher) {
    return { args: [launcher, "login", "--oauth"], program: executable };
  }
  if (!runtimeEntry) throw new Error("Unable to locate the ZCode runtime entry point.");
  return { args: [runtimeEntry, "login"], program: runtimeExecutable };
}

export function loginFailureDiagnostic(stdout: string, stderr: string): string | undefined {
  const lines = (stderr || stdout).trim().split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
  return lines.find((line) => /^(?:error:|failed\b|invalid\b|unknown\b)/iu.test(line))
    ?? lines.at(-1);
}

function restoredToolState(status: string): string {
  switch (status.toLowerCase()) {
    case "pending": return "queued";
    case "running": return "running";
    case "completed": return "complete";
    case "success": return "complete";
    case "error": return "failed";
    case "failed": return "failed";
    case "cancelled": return "cancelled";
    case "rejected": return "rejected";
    case "interrupted": return "interrupted";
    default: return "interrupted";
  }
}

class ConditionalContainer extends Container {
  constructor(private readonly visible: () => boolean) {
    super();
  }

  override render(width: number): string[] {
    return this.visible() ? super.render(width) : [];
  }
}

/**
 * AI SDK emits its warning banner through console.info when no handler is
 * installed. In the interactive TUI that stdout write is terminal content,
 * so suppress only the default banner while preserving a runtime-provided
 * structured warning handler.
 */
export function suppressTuiAiSdkWarnings(): void {
  const global = globalThis as typeof globalThis & {
    AI_SDK_LOG_WARNINGS?: unknown;
  };
  if (typeof global.AI_SDK_LOG_WARNINGS === "function") return;
  try {
    global.AI_SDK_LOG_WARNINGS = false;
  } catch {
    // A host may expose a read-only global; warning suppression is optional.
  }
}

// The runtime loads this module before it initializes the interactive app.
// Install the TUI-safe default early enough to cover startup model discovery.
suppressTuiAiSdkWarnings();

/**
 * Give the composer priority for page navigation and modified Home/End keys
 * while editing. Bare Home/End are already editor keys in pi-tui 1.x.
 */
class ZCodeAltScreen extends TuiAltScreen {
  private viewportInputDeferral?: (data: string) => boolean;
  private currentInput?: string;

  setViewportInputDeferral(deferral: (data: string) => boolean): void {
    this.viewportInputDeferral = deferral;
  }

  setCurrentInput(data: string | undefined): void {
    this.currentInput = data;
  }

  override showOverlay(component: Component, options?: OverlayOptions): OverlayHandle {
    // pi-tui constructs its search Input internally. Decorate only that
    // overlay, before compositing, so transcript matches and selections retain
    // their inverse styles. The caret is also drawn when the search has lost
    // keyboard focus to the editor and no longer emits a cursor marker.
    if (component instanceof AltScreenSearchComponent) {
      const render = component.render.bind(component);
      component.render = (width) => {
        const lines = render(width);
        return this.getShowHardwareCursor() ? lines : lines.map(stripCaretHighlight);
      };
    }
    return super.showOverlay(component, options);
  }

  /**
   * The terminal can lose visible rows while this process is unfocused even
   * though pi-tui's logical frame remains unchanged. Invalidate its
   * differential cache so the next frame repaints every row.
   */
  forceFullRedraw(): void {
    // Resetting also clears the layout used by mouse events in this input batch.
    process.nextTick(() => this.requestRender(true));
  }

  protected override isOverlayFocused(): boolean {
    if (super.isOverlayFocused()) return true;
    return this.viewportInputDeferral?.(this.currentInput ?? "") === true;
  }
}

/** Feed focus reports to the notifier before the TUI's own input listeners. */
class NotifyingProcessTerminal extends ProcessTerminal {
  constructor(
    private readonly beforeInput: (data: string) => void,
    private readonly afterInput?: () => void,
    private readonly onFocusIn?: () => void,
    private readonly onTerminalResize?: () => void
  ) {
    super();
  }

  override start(onInput: (data: string) => void, onResize: () => void): void {
    super.start((data) => {
      this.beforeInput(data);
      try {
        // Multiplexers use button-motion tracking and do not report passive
        // pointer movement. Probe hover immediately before a press so a
        // hidden auto scrollbar can still claim a direct drag gesture.
        const hoverProbe = scrollbarHoverProbe(data);
        if (hoverProbe) onInput(hoverProbe);
        onInput(data);
      } finally {
        this.afterInput?.();
        if (data === terminalFocusIn) this.onFocusIn?.();
      }
    }, () => {
      onResize();
      this.onTerminalResize?.();
    });
  }
}

function signalExitCode(signal: NodeJS.Signals): number {
  const number = (osConstants.signals as Record<string, number>)[signal];
  return typeof number === "number" ? 128 + number : 1;
}

class ZCodeTui {
  private readonly animateTurnTimer: boolean;
  private readonly colorsEnabled: boolean;
  private readonly distributionVersion?: string;
  private readonly themePreference: ZCodeThemePreference;
  private readonly theme: ZCodeTheme;
  private ui: TUI;
  private readonly transcript: Transcript;
  private readonly choiceHost = new Container();
  private readonly composerHost = new ConditionalContainer(() => this.choiceDepth === 0);
  private readonly headerHost = new Container();
  private readonly transcriptHost = new Container();
  private readonly sessionWelcomeHost = new ConditionalContainer(
    () => this.tuiMode === "fullscreen" && this.fullscreenWelcomeVisible
  );
  private readonly editorHost = new Container();
  private readonly fullscreenHeader: FullscreenHeader;
  private readonly sessionWelcome: SessionWelcome;
  private fullscreenTranscript?: ScrollView;
  private fullscreenLayout?: VStack;
  private readonly runtimeActivity: RuntimeActivityView;
  private readonly status: StatusLine;
  private readonly turnStatus: FooterBar;
  private readonly queuedInputView: QueuedInputView;
  private readonly attachmentBar: AttachmentBar;
  private editor: PlanEditor;
  private readonly assistantStream: AssistantStream;
  // Subscription callbacks each forward every session event; only the
  // onEvent channel appends streamed content, so only it needs the guard.
  private readonly deliveredStreamEvents = createStreamEventRedeliveryFilter();
  private readonly notifications: TurnNotifier;
  private skillCatalog: SkillCatalog;
  private workspaceDirectory: string;
  private workspaceGitBranch?: string;
  private readonly done: Promise<void>;
  private resolveDone!: () => void;
  private stopped = false;
  private activeSubmissions = 0;
  private queuedSelectionCommand?: QueuedSubmission;
  private readonly inputQueue: InputQueue;
  private turnAbortController?: AbortController;
  private foregroundTurnInterrupt?: AbortController;
  private readonly steerAbortControllers = new Set<AbortController>();
  private primaryTurnActive = false;
  private primaryTurnInputId?: string;
  private activeTurnId?: string;
  private turnEpoch = 0;
  private activeTurnEpoch?: number;
  private modelStatusBlockId?: string;
  private modelFailure?: ErrorDetails;
  private turnFailure?: ErrorDetails;
  private pendingSteerInterrupt?: PendingSteerInterrupt;
  private recentSteerCommit?: { at: number; turnEpoch: number };
  private currentThinking?: ThinkingView;
  private currentThinkingPartId?: string;
  private currentTurnHasReasoning = false;
  private currentTurnReasoningPartId?: string;
  private currentTurnReasoningMessageId?: string;
  private readonly presentationRegistry = new TurnPresentationRegistry<ToolViewState>();
  private readonly thinkingParts = this.presentationRegistry.thinkingParts;
  private readonly protocolPartViews = this.presentationRegistry.protocolPartViews;
  private readonly protocolPartKinds = this.presentationRegistry.protocolPartKinds;
  private readonly protocolPartMessages = this.presentationRegistry.protocolPartMessages;
  private readonly protocolPartTools = this.presentationRegistry.protocolPartTools;
  private readonly toolViews = this.presentationRegistry.toolViews;
  private readonly pendingToolParents = this.presentationRegistry.pendingToolParents;
  private readonly pendingToolProgress = this.presentationRegistry.pendingToolProgress;
  private readonly turnDiffs = new TurnDiffStore();
  private currentToolGroup?: ToolGroupView;
  private currentToolGroupBlockId?: string;
  private currentToolGroupMessageId?: string;
  private pendingAttachments: PromptImageAttachment[] = [];
  private pendingRestartDirectory?: string;
  private readonly editorHistory: string[] = [];
  private mode: string;
  private planEnabled = false;
  private executionStateRevision = 0;
  private model: string;
  private tuiMode: TuiMode;
  private terminalFocus: TerminalFocusState = "unknown";
  private copyOnSelect = true;
  private toolCallStyle: ToolCallStyle = "regular";
  private quotaStatusPercent: number | undefined = undefined;
  private thoughtLevel?: string;
  private showReasoning: boolean;
  private modelOptions: unknown[];
  private effortOptions: unknown[];
  private lastAssistantText = "";
  private turnAssistantText = "";
  private unsubscribeWorkflow?: () => void;
  private unsubscribeSession?: () => void;
  private readonly backgroundTaskEvents = new BackgroundTaskEventStore();
  private readonly restoredNoticeSeen = new Set<string>();
  private readonly notifiedBackgroundTaskIds = new Set<string>();
  private transcriptNotificationsReady = false;
  private readonly turnWork = new TurnWorkTracker();
  private readonly backgroundCoordinatorMessageIds = new Set<string>();
  private workflowPanel?: Record<string, unknown>;
  private readonly dynamicWorkflows: DynamicWorkflows;
  private dynamicWorkflowView?: Text;
  private selectedDynamicWorkflow?: string;
  private workflowView?: Markdown;
  private workflowRefreshInFlight = false;
  private readonly permissionRequests = new PermissionRequestQueue();
  private choiceDepth = 0;
  private settingSwitchInFlight = false;
  private sessionModelIssue?: string;
  private sessionModelRecovery?: Promise<void>;
  private fullscreenWelcomeVisible = true;
  private fullscreenWelcomeTransitionTimer?: ReturnType<typeof setTimeout>;
  private sessionHasContent = false;
  private rewindEscapePending = false;
  private rewindEscapeTimer?: ReturnType<typeof setTimeout>;
  private rewindFlowActive = false;
  private activity?: string;
  private turnStartedAt?: number;
  private turnElapsedMilliseconds = 0;
  private turnTimingVisible = false;
  private turnHadWorkActivity = false;
  private turnTimer?: ReturnType<typeof setInterval>;
  private sessionTitleSpinnerTimer?: ReturnType<typeof setInterval>;
  private sessionTitleSpinnerStartedAt?: number;
  private pendingTurnNotification?: TurnNotificationKind;
  private pendingTurnNotificationDetail = "";
  private goal?: GoalState;
  private goalRefreshInFlight = false;
  private goalRefreshPending = false;
  private sessionId?: string;
  private sessionTitleEmitted = false;
  private sessionTerminalTitle?: string;
  private emittedSessionTerminalTitle?: string;
  private sessionMetrics: SessionMetrics = {};
  private usageRefreshInFlight = false;
  private usageRefreshPending = false;
  private runtimeProjection?: RuntimeProjectionSnapshot;
  private readonly runtimeContextCache = new RuntimeContextCache();
  private todos: RuntimeTodo[] = [];
  private todoGroups: RuntimeTodoGroup[] = [];
  private runtimeRefreshInFlight = false;
  private runtimeRefreshPending = false;
  private runtimeRefreshTimer?: ReturnType<typeof setTimeout>;
  private runtimePollTimer?: ReturnType<typeof setTimeout>;
  private backgroundDrainScheduled = false;
  private backgroundHandoffInterruptInFlight = false;
  private updateCheckAbortController?: AbortController;
  private loginRequired: boolean;
  private removeStreamErrorGuards?: () => void;

  constructor(private readonly options: TuiOptions) {
    this.dynamicWorkflows = new DynamicWorkflows(options);
    this.animateTurnTimer = turnTimerAnimationEnabled();
    this.colorsEnabled = !options.noColor && !process.env.NO_COLOR;
    this.themePreference = themePreference(options.theme);
    this.distributionVersion = sanitizeTerminalText(
      process.env.ZCODE_APP_CLI_VERSION?.trim() ?? "",
      { preserveSgr: false }
    ) || undefined;
    this.theme = createTheme(this.colorsEnabled, initialColorScheme(this.themePreference));
    this.transcript = new Transcript(this.theme.searchMatch);
    this.workspaceDirectory = options.workspaceDirectory ?? process.cwd();
    this.workspaceGitBranch = options.workspaceGitBranch;
    const runtimeVersion = sanitizeTerminalText(options.version ?? "unknown", { preserveSgr: false });
    this.fullscreenHeader = new FullscreenHeader(this.theme, {
      branch: this.workspaceGitBranch,
      distributionVersion: this.distributionVersion,
      runtimeVersion,
      workspace: this.workspaceDirectory
    });
    this.sessionWelcome = new SessionWelcome(
      this.theme,
      (width) => this.fullscreenHeader.location(width),
      (width) => this.fullscreenHeader.identity(width),
      { loginRequired: options.loginRequired === true, includeIdentity: true }
    );
    this.mode = options.initialMode ?? "build";
    this.planEnabled = options.initialPlanEnabled ?? false;
    this.model = modelLabel(options.initialModel);
    this.thoughtLevel = options.initialThoughtLevel;
    this.showReasoning = options.showReasoning ?? true;
    this.modelOptions = [...(options.modelOptions ?? [])];
    this.effortOptions = [...(options.effortOptions ?? [])];
    this.loginRequired = options.loginRequired === true;
    this.skillCatalog = new SkillCatalog(options.listSkills);
    this.tuiMode = resolveTuiMode(process.env, { ui: { tuiMode: options.initialTuiMode } });
    this.ui = this.createTui(this.tuiMode);
    this.notifications = new TurnNotifier({
      writeTerminal: (data) => this.ui.terminal.write(data),
      onFocusChange: (state) => {
        this.terminalFocus = state;
        this.applyTerminalFocus();
      }
    });
    this.status = new StatusLine();
    this.turnStatus = new FooterBar();
    this.queuedInputView = new QueuedInputView(this.theme);
    this.inputQueue = new InputQueue({
      onStateChanged: (state) => {
        this.queuedInputView.setState(state);
        this.ui.requestRender();
      },
      onSteerCommitted: (entries) => {
        this.completeThinking();
        this.assistantStream.breakSegment();
        for (const { messageId, displayInput } of entries) {
          this.addUserMessage(displayInput, 0, messageId);
        }
        if (!this.inputQueue.hasPendingSteers() && this.activeTurnEpoch !== undefined) {
          this.recentSteerCommit = { at: Date.now(), turnEpoch: this.activeTurnEpoch };
        }
      },
      onSteerDiscarded: (count, reason) => {
        const detail = reason ? ` (${reason.replaceAll("_", " ")})` : "";
        this.addNotice(
          `${count === 1 ? "Steer was" : `${count} steers were`} not consumed${detail}; queued for the next turn.`,
          "warning"
        );
      }
    });
    this.attachmentBar = new AttachmentBar(this.theme, {
      onExit: () => this.leaveAttachmentSelection(),
      onRemove: (index) => this.removePendingAttachment(index),
      onRender: () => this.ui.requestRender()
    });
    this.runtimeActivity = new RuntimeActivityView(this.theme);
    this.editor = this.createEditor(this.ui);
    this.assistantStream = new AssistantStream(
      this.theme,
      (component, blockOptions) => this.addTranscriptBlock(component, blockOptions)
    );
    this.done = new Promise((resolve) => {
      this.resolveDone = resolve;
    });
  }

  async run(): Promise<void> {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      throw new Error("ZCode TUI requires an interactive terminal.");
    }
    let notificationConfigError: string | undefined;
    try {
      this.notifications.setSettings(await readNotificationSettings());
    } catch (error) {
      notificationConfigError = error instanceof Error ? error.message : String(error);
    }
    // The constructor built the TUI before user config was readable; reconcile
    // copy-on-select here so a tuiMode rebuild below also carries the value.
    try {
      this.setCopyOnSelect(await readCopyOnSelect());
    } catch {
      // Config unreadable — keep the constructor's default (enabled).
    }
    try {
      this.setToolCallStyle(await readToolCallStyle());
    } catch {
      // Config unreadable — keep the default regular tool cards.
    }
    // Resolve the effective TUI mode from env > options > config. The vendor
    // runtime does not forward initialTuiMode, so read the persisted config
    // here and rebuild the TUI instance before start() when it differs from
    // the constructor's default.
    try {
      const configEnv = { ...process.env };
      delete configEnv.ZCODE_TUI_MODE;
      const fromConfig = await readTuiMode(configEnv);
      const effective = resolveTuiMode(process.env, {
        ui: { tuiMode: this.options.initialTuiMode ?? fromConfig }
      });
      if (effective !== this.tuiMode) {
        this.ui = this.createTui(effective);
        this.tuiMode = effective;
        this.editor = this.createEditor(this.ui);
      }
    } catch {
      // Config unreadable — keep the constructor's resolved mode.
    }
    const updateCheck = this.distributionVersion
      ? await readStartupUpdate({ currentVersion: this.distributionVersion }).catch(() => undefined)
      : undefined;
    // Ensure the TUI cleans up terminal state (alt screen, mouse, cursor)
    // even when the process is killed by an external signal.
    const onSigint = () => this.handleSignal("SIGINT");
    const onSigterm = () => this.handleSignal("SIGTERM");
    const onSighup = () => this.handleSignal("SIGHUP");
    this.installStreamErrorGuards();
    process.on("SIGINT", onSigint);
    process.on("SIGTERM", onSigterm);
    if (process.platform !== "win32") process.on("SIGHUP", onSighup);
    let startAttempted = false;
    let unregisterPermissionRequester: (() => void) | undefined;
    try {
      if (this.stopped) {
        await this.done;
        return;
      }
      unregisterPermissionRequester = this.options.registerPermissionRequester?.(
        (request, context) => this.requestPermission(request, context)
      );
      startAttempted = true;
      this.ui.start();
      if (this.stopped) {
        await this.done;
        return;
      }
      await this.resolveTerminalColorScheme();
      await this.refreshWorkspace();
      this.buildLayout();
      if (notificationConfigError) {
        this.addNotice(`Unable to load notification settings: ${notificationConfigError}`, "warning");
      }
      await this.restoreInitialTranscript();
      await this.refreshExecutionState();
      if (this.transcript.blockCount > 0) this.enterSessionRail(true);
      if (updateCheck?.availableVersion && this.distributionVersion) {
        this.addUpdateAvailable(this.distributionVersion, updateCheck.availableVersion);
      }
      this.bindInput();
      this.notifications.start();
      this.focusEditor();
      this.updateMetadata();
      this.updateTurnStatus();
      this.ui.requestRender(true);
      this.startUpdateRefresh(updateCheck);
      if (!this.loginRequired) void this.refreshGoal();
      if (!this.loginRequired) void this.refreshSessionUsage();
      if (await readSetupPending().catch(() => false)) {
        if (await hasConfiguredProviderAccess().catch(() => false)) {
          // The user already configured model access outside the wizard (for
          // example via `zcode login` or a hand-edited provider_config.json); honor that
          // as completed setup instead of showing the wizard again.
          await clearSetupPending().catch(() => {});
        } else {
          void this.runFirstRunSetup();
        }
      }
      this.scheduleRuntimePoll(0);
      void this.loadHistory();
      if (this.options.subscribeSessionEvents) {
        this.unsubscribeSession = this.options.subscribeSessionEvents((event) => {
          this.onSessionEvent(event);
        }) ?? undefined;
      }
      void this.dynamicWorkflows.hydrate().then(() => this.renderDynamicWorkflow());
      if (this.options.subscribeWorkflowEvents) {
        this.unsubscribeWorkflow = this.options.subscribeWorkflowEvents((event) => {
          this.debugEvent("workflow", event);
          void this.refreshWorkflowFromEvent();
        }) ?? undefined;
      }
      if (this.sessionModelIssue) void this.recoverSessionModel();
      await this.done;
    } finally {
      try {
        if (startAttempted) {
          this.stop();
          await this.done;
        }
      } finally {
        unregisterPermissionRequester?.();
        // Leave the guards installed through the I/O turn containing the final
        // terminal restore writes, which can report stream errors asynchronously.
        await new Promise<void>((resolve) => setImmediate(resolve));
        process.off("SIGINT", onSigint);
        process.off("SIGTERM", onSigterm);
        if (process.platform !== "win32") process.off("SIGHUP", onSighup);
        this.removeStreamErrorGuards?.();
        this.removeStreamErrorGuards = undefined;
      }
    }
  }

  private handleSignal(signal: NodeJS.Signals): void {
    process.exitCode = signalExitCode(signal);
    if (!this.stopped) this.stop();
  }

  /**
   * process.stdout/stderr stream errors (EIO when the pty is gone, EPIPE when
   * the reader disconnected) are emitted asynchronously, so the synchronous
   * try/catch around every terminal write cannot observe them. Without a
   * listener Node rethrows them and kills the process — a doomed notification
   * write after the pane closes would crash the whole TUI. Absorb stream
   * death here, stop notification writes, and let the run loop unwind through
   * the normal stop path.
   */
  private installStreamErrorGuards(): void {
    if (this.removeStreamErrorGuards) return;
    this.removeStreamErrorGuards = watchStreamErrors([process.stdout, process.stderr], () => {
      this.notifications.markTerminalUnavailable();
      if (!this.stopped) {
        process.exitCode = 1;
        this.stop();
      }
    });
  }

  private async resolveTerminalColorScheme(): Promise<void> {
    if (!this.colorsEnabled || this.themePreference !== "auto") return;
    try {
      const colorScheme = await queryTerminalColorScheme(this.ui, terminalThemeQueryTimeoutMs);
      if (colorScheme) this.theme.setColorScheme(colorScheme);
    } catch {
      // Terminal color probing is optional; COLORFGBG or the dark fallback remains active.
    }
  }

  /** The live fullscreen alt screen, when the active TUI is the fullscreen one. */
  private get fullscreenAltScreen(): ZCodeAltScreen | undefined {
    return this.ui instanceof ZCodeAltScreen ? this.ui : undefined;
  }

  private setCopyOnSelect(enabled: boolean): void {
    this.copyOnSelect = enabled;
    this.fullscreenAltScreen?.setCopyOnSelect(enabled);
  }

  private setToolCallStyle(style: ToolCallStyle): void {
    this.toolCallStyle = style;
    for (const tool of this.toolViews.values()) {
      tool.view.setCompact(style !== "regular");
      tool.view.setUltraCompact(style === "ultra");
    }
    this.ui.requestRender();
  }

  private setShowReasoning(enabled: boolean): void {
    this.showReasoning = enabled;
  }

  private resetTurnReasoningVisibility(): void {
    this.currentTurnHasReasoning = false;
    this.currentTurnReasoningPartId = undefined;
    this.currentTurnReasoningMessageId = undefined;
  }

  private shouldShowCurrentTurnReasoning(partId?: string, messageId?: string): boolean {
    if (!this.currentTurnHasReasoning) {
      this.currentTurnHasReasoning = true;
      this.currentTurnReasoningPartId = partId;
      this.currentTurnReasoningMessageId = messageId;
      return true;
    }
    if (this.showReasoning) return true;
    if (this.currentTurnReasoningPartId) return partId === this.currentTurnReasoningPartId;
    if (partId && this.currentTurnReasoningMessageId && messageId === this.currentTurnReasoningMessageId) {
      this.currentTurnReasoningPartId = partId;
      return true;
    }
    if (this.currentTurnReasoningMessageId) return messageId === this.currentTurnReasoningMessageId;
    return !partId && !messageId && this.currentThinking !== undefined;
  }

  /**
   * Mirror terminal focus onto the hardware cursor so multiplexer panes
   * (tmux/windows-style splits) only show a live cursor in the focused pane;
   * the state flip also schedules the render that re-evaluates the drawn
   * carets (editor and prompt inputs read isTerminalFocused at render time).
   * "unknown" keeps the cursor visible; terminals without focus reports
   * (mode 1004) never report focus loss in the first place.
   */
  private applyTerminalFocus(): void {
    this.ui.setShowHardwareCursor(this.terminalFocus !== "unfocused");
  }

  private createTui(mode: TuiMode): TUI {
    let fullscreenTui: ZCodeAltScreen | undefined;
    const terminal = new NotifyingProcessTerminal((data) => {
      fullscreenTui?.setCurrentInput(data);
      this.notifications?.handleInput(data);
    }, () => fullscreenTui?.setCurrentInput(undefined),
    () => fullscreenTui?.forceFullRedraw(),
    () => fullscreenTui?.forceFullRedraw());
    if (mode !== "fullscreen") return new TuiMainScreen(terminal, true);

    const tui = new ZCodeAltScreen(terminal, true, undefined, {
      copySelection: async (text) => {
        const writeClipboardText = this.options.writeClipboardText;
        if (!writeClipboardText) return false;
        try {
          await writeClipboardText(text);
          return true;
        } catch {
          return false;
        }
      },
      // pi-tui copies the selection on mouse release by default; ui.copyOnSelect
      // opts out so a drag only highlights and copying stays manual (/copy,
      // native terminal selection).
      copyOnSelect: this.copyOnSelect,
      mouse: true,
      wheelScrollLines: 3
    });
    fullscreenTui = tui;
    tui.setViewportInputDeferral((data) => {
      const focused = tui.getFocusedComponent();
      if (focused === this.attachmentBar) {
        return matchesKey(data, "home") || matchesKey(data, "end");
      }
      if (focused !== this.editor) return false;
      if (matchesKey(data, "home") || matchesKey(data, "end")
        || matchesKey(data, "ctrl+home") || matchesKey(data, "ctrl+end")) return true;
      return matchesKey(data, "pageUp") || matchesKey(data, "pageDown")
        || matchesKey(data, "ctrl+pageUp") || matchesKey(data, "ctrl+pageDown");
    });
    return tui;
  }

  private buildLayout(): void {
    const fullscreen = isViewportTUI(this.ui);
    this.fullscreenHeader.setPhase(
      fullscreen && this.fullscreenWelcomeVisible ? "welcome" : "rail"
    );
    this.sessionWelcome.setLoginRequired(this.loginRequired);
    this.sessionWelcome.setIncludeIdentity(!fullscreen);
    this.headerHost.clear();
    this.updateLoginWarning();
    if (!fullscreen) {
      // Regular mode owns terminal scrollback. Keep a single session intro at
      // the top so it naturally scrolls away as the conversation grows.
      if (!this.sessionHasContent) this.mountRegularSessionWelcome();
    }

    this.transcriptHost.clear();
    this.sessionWelcomeHost.clear();
    if (fullscreen) this.sessionWelcome.setIncludeIdentity(false);
    this.sessionWelcomeHost.addChild(this.sessionWelcome);
    if (fullscreen) this.transcriptHost.addChild(this.sessionWelcomeHost);
    this.transcriptHost.addChild(this.transcript);
    this.transcriptHost.addChild(this.runtimeActivity);
    this.transcriptHost.addChild(this.choiceHost);

    this.editorHost.clear();
    this.editorHost.addChild(this.editor);
    this.composerHost.clear();
    this.composerHost.addChild(this.turnStatus);
    this.composerHost.addChild(this.queuedInputView);
    this.composerHost.addChild(this.attachmentBar);
    this.composerHost.addChild(this.editorHost);
    this.composerHost.addChild(this.status);

    this.mountLayout();
  }

  private enterSessionRail(immediate = false): void {
    this.sessionHasContent = true;
    if (this.tuiMode !== "fullscreen") return;
    const phase = this.fullscreenHeader.getPhase();
    if (phase === "rail") {
      this.fullscreenWelcomeVisible = false;
      this.sessionWelcome.setTransitioning(false);
      return;
    }
    if (phase === "transition" && !immediate) return;
    if (this.fullscreenWelcomeTransitionTimer) {
      clearTimeout(this.fullscreenWelcomeTransitionTimer);
      this.fullscreenWelcomeTransitionTimer = undefined;
    }
    if (immediate || !this.animateTurnTimer) {
      this.fullscreenWelcomeVisible = false;
      this.sessionWelcome.setTransitioning(false);
      this.fullscreenHeader.setPhase("rail");
      this.ui.requestRender(true);
      return;
    }

    this.sessionWelcome.setTransitioning(true);
    this.fullscreenHeader.setPhase("transition");
    this.ui.requestRender();
    this.fullscreenWelcomeTransitionTimer = setTimeout(() => {
      this.fullscreenWelcomeTransitionTimer = undefined;
      if (this.stopped || this.tuiMode !== "fullscreen") return;
      this.fullscreenWelcomeVisible = false;
      this.sessionWelcome.setTransitioning(false);
      this.fullscreenHeader.setPhase("rail");
      this.ui.requestRender();
    }, fullscreenWelcomeTransitionMs);
    this.fullscreenWelcomeTransitionTimer.unref?.();
  }

  private resetSessionPresentation(): void {
    if (this.fullscreenWelcomeTransitionTimer) {
      clearTimeout(this.fullscreenWelcomeTransitionTimer);
      this.fullscreenWelcomeTransitionTimer = undefined;
    }
    this.sessionHasContent = false;
    this.fullscreenWelcomeVisible = true;
    this.fullscreenHeader.setPhase("welcome");
    this.sessionWelcome.setTransitioning(false);
    if (this.tuiMode === "regular") this.mountRegularSessionWelcome();
    this.ui.requestRender();
  }

  private mountRegularSessionWelcome(): void {
    this.headerHost.clear();
    this.sessionWelcome.setIncludeIdentity(true);
    this.headerHost.addChild(this.sessionWelcome);
    this.headerHost.addChild(new Spacer(1));
  }

  private addTranscriptBlock(
    component: Component,
    options: Parameters<Transcript["addBlock"]>[1] = {}
  ): string {
    this.enterSessionRail();
    return this.transcript.addBlock(component, options);
  }

  private mountLayout(): void {
    if (isViewportTUI(this.ui)) {
      this.fullscreenTranscript ??= new ScrollView(this.transcriptHost, {
        follow: "end",
        primary: true,
        overscroll: "chain",
        // Keep the chrome quiet until the transcript actually overflows and
        // the user scrolls. This is the default behavior used by pi-agent.
        scrollbar: "auto",
        scrollbarTrackStyle: this.theme.scrollbarTrack,
        scrollbarThumbStyle: this.theme.scrollbarThumb
      });
      this.fullscreenLayout ??= new VStack([
        { component: this.fullscreenHeader, basis: 1, shrink: 0, minSize: 1 },
        { component: this.fullscreenTranscript, basis: 0, grow: 1, minSize: 1 },
        { component: this.composerHost, basis: "auto", shrink: 1, minSize: 1 }
      ]);
      this.ui.setLayoutRoot(this.fullscreenLayout);
      return;
    }
    this.ui.clear();
    this.ui.addChild(this.headerHost);
    this.ui.addChild(this.transcriptHost);
    this.ui.addChild(this.composerHost);
  }

  private createEditor(tui: TUI): PlanEditor {
    const editor = new PlanEditor(tui, this.theme.editor, { paddingX: 1, autocompleteMaxVisible: 7 });
    editor.planEnabled = this.planEnabled;
    editor.planColor = this.theme.accent;
    editor.hintColor = this.theme.muted;
    editor.isTerminalFocused = () => this.terminalFocus !== "unfocused";
    if (this.options.locale?.startsWith("zh")) editor.planHint = "先调研与规划，再开始修改";
    for (const input of [...this.editorHistory].reverse()) editor.addToHistory(input);
    this.configureWorkspaceAutocomplete(editor);
    editor.onSubmit = (text) => void this.submit(text);
    return editor;
  }

  private configureWorkspaceAutocomplete(editor: PlanEditor): void {
    const commands = this.autocompleteCommands();
    editor.setAutocompleteProvider(
      new WorkspaceAutocompleteProvider(
        commands,
        this.workspaceDirectory,
        this.options.listWorkspacePathSuggestions,
        this.skillCatalog,
        this.options.listPluginReferences ?? createRuntimePluginReferenceLister(this.workspaceDirectory),
        (this.options.slashCommands ?? []).flatMap((command) => command.aliases ?? [])
      )
    );
  }

  private applyWorkspace(workspace: RuntimeProjectionSnapshot["workspace"]): void {
    if (!workspace) return;
    const directoryChanged = workspace.directory !== this.workspaceDirectory;
    if (!directoryChanged && workspace.branch === this.workspaceGitBranch) return;
    this.workspaceDirectory = workspace.directory;
    this.workspaceGitBranch = workspace.branch;
    this.fullscreenHeader.setWorkspace(this.workspaceDirectory, this.workspaceGitBranch);
    if (directoryChanged) {
      this.skillCatalog = new SkillCatalog(this.options.listSkills);
      this.configureWorkspaceAutocomplete(this.editor);
    }
    this.ui.requestRender(true);
  }

  private async refreshWorkspace(): Promise<void> {
    const revision = this.executionStateRevision;
    try {
      const projection = normalizeRuntimeProjection(await this.options.readRuntimeProjection?.());
      if (revision === this.executionStateRevision) this.applyWorkspace(projection?.workspace);
    } catch {}
  }

  private focusEditor(): void {
    this.ui.setFocus(this.editor);
  }

  private rememberEditorHistory(input: string): void {
    const trimmed = input.trim();
    if (!trimmed || this.editorHistory[0] === trimmed) return;
    this.editorHistory.unshift(trimmed);
    if (this.editorHistory.length > 100) this.editorHistory.pop();
  }

  private async switchTuiMode(next: TuiMode): Promise<void> {
    if (this.settingSwitchInFlight) return;
    if (next === this.tuiMode) return;
    // Background tasks do not block a display switch, but any active
    // foreground or suspended submission does.
    if (this.activeSubmissions > 0 || this.turnAbortController) {
      this.addNotice("Wait for the active turn before switching display mode.", "warning");
      return;
    }
    this.settingSwitchInFlight = true;
    const savedDraft = this.editor.getText();
    const hadSessionContent = this.sessionHasContent || this.transcript.blockCount > 0;
    const previousUi = this.ui;
    const previousMode = this.tuiMode;
    let previousStopped = false;
    try {
      this.notifications.stop();
      previousStopped = true;
      this.ui.stop({ preserveScreen: true });
      this.ui = this.createTui(next);
      this.tuiMode = next;
      this.sessionHasContent = hadSessionContent;
      this.fullscreenWelcomeVisible = !hadSessionContent;
      this.fullscreenHeader.setPhase(hadSessionContent ? "rail" : "welcome");
      this.editor = this.createEditor(this.ui);
      this.fullscreenTranscript = undefined;
      this.fullscreenLayout = undefined;
      this.buildLayout();
      this.ui.start();
      this.bindInput();
      this.focusEditor();
      if (savedDraft) this.editor.setText(savedDraft);
      this.ui.requestRender(true);
      this.notifications.start();
      this.applyTerminalFocus();
      try {
        await writeTuiMode(next);
      } catch (error) {
        this.addNotice(error instanceof Error ? error.message : String(error), "error");
      }
    } catch (error) {
      if (this.ui !== previousUi || previousStopped) {
        if (this.ui !== previousUi) {
          try {
            this.ui.stop({ preserveScreen: true });
          } catch {
            // Continue with the best-effort rollback below.
          }
        }
        this.ui = previousUi;
        this.tuiMode = previousMode;
        this.sessionHasContent = hadSessionContent;
        this.fullscreenWelcomeVisible = previousMode === "fullscreen" ? !hadSessionContent : true;
        this.fullscreenHeader.setPhase(hadSessionContent ? "rail" : "welcome");
        this.fullscreenTranscript = undefined;
        this.fullscreenLayout = undefined;
        this.editor = this.createEditor(this.ui);
        if (savedDraft) this.editor.setText(savedDraft);
        this.buildLayout();
        try {
          this.ui.start();
          this.bindInput();
          this.focusEditor();
          this.notifications.start();
          this.applyTerminalFocus();
          this.ui.requestRender(true);
        } catch {
          // Preserve the original switch failure in the user-facing notice.
        }
      }
      this.addNotice(`Display mode switch failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    } finally {
      this.settingSwitchInFlight = false;
    }
  }

  private updateLoginWarning(): void {
    this.sessionWelcome.setLoginRequired(this.loginRequired);
  }

  private setLoginRequired(required: boolean): void {
    const changed = this.loginRequired !== required;
    this.loginRequired = required;
    this.updateLoginWarning();
    this.ui.requestRender();
    if (changed && !required) {
      void this.refreshGoal();
      void this.refreshSessionUsage();
    }
  }

  private async runSuspendedLogin(displayInput: string, overrideCommand?: string): Promise<void> {
    this.transcript.clearSearch();
    this.transcript.clearCursor();
    this.addUserMessage(displayInput);
    this.beginTurn(displayInput);
    this.activeSubmissions += 1;
    this.updateActivity("signing in…");
    this.notifications.stop();
    this.ui.stop();

    let code = 1;
    let failure: string | undefined;
    let childStdout = "";
    let childStderr = "";
    try {
      let program: string;
      let args: string[];
      if (overrideCommand) {
        program = process.platform === "win32"
          ? process.env.ComSpec ?? "cmd.exe"
          : process.env.SHELL ?? "/bin/sh";
        args = process.platform === "win32"
          ? ["/d", "/s", "/c", overrideCommand]
          : ["-lc", overrideCommand];
      } else {
        const command = suspendedZaiLoginCommand();
        program = command.program;
        args = command.args;
        if (shouldUseNoBrowserForLogin()) args.push("--no-browser");
      }
      code = await new Promise<number>((resolve, reject) => {
        const child = spawn(program, args, {
          cwd: process.cwd(),
          env: process.env,
          stdio: overrideCommand ? "inherit" : ["inherit", "pipe", "pipe"]
        });
        if (!overrideCommand) {
          child.stdout?.on("data", (data: Buffer | string) => {
            const text = String(data);
            childStdout = `${childStdout}${text}`.slice(-16_384);
            process.stdout.write(text);
          });
          child.stderr?.on("data", (data: Buffer | string) => {
            const text = String(data);
            childStderr = `${childStderr}${text}`.slice(-16_384);
            process.stderr.write(text);
          });
        }
        child.once("error", reject);
        child.once("close", (exitCode, signal) => {
          resolve(exitCode ?? (signal ? 128 : 1));
        });
      });
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    } finally {
      if (!this.stopped) {
        this.ui.start();
        this.notifications.start();
        this.applyTerminalFocus();
        this.focusEditor();
        this.ui.requestRender(true);
      }
    }

    const access = code === 0 ? await readConfiguredModelAccess() : null;
    if (access) {
      this.model = access.model;
      this.setLoginRequired(false);
      this.addNotice(`Model access configured via ${access.configPath}.`, "muted");
      await this.adoptLoginModel();
    } else if (failure) {
      this.addNotice(`Login command failed: ${failure}`, "error");
    } else if (code !== 0) {
      const diagnostic = loginFailureDiagnostic(childStdout, childStderr);
      this.addNotice(
        diagnostic
          ? `Login failed: ${diagnostic.replace(/^Error:\s*/u, "")}`
          : `Login command exited with status ${code}.`,
        "error"
      );
    } else {
      this.addNotice("Login command finished, but no configured model access was found.", "warning");
    }
    this.activeSubmissions = Math.max(0, this.activeSubmissions - 1);
    this.finishTurn(code === 0 && access ? "completed" : "failed");
    this.updateMetadata();
    this.ui.requestRender(true);
  }

  private autocompleteCommands(): SlashCommand[] {
    const commands: SlashCommand[] = [];
    for (const command of this.options.slashCommands ?? []) {
      const name = command.name?.replace(/^\//, "");
      if (!name) continue;
      commands.push({
        name,
        description: command.description ?? runtimeCommandSummaries.get(name) ?? command.summary,
        argumentHint: command.argumentHint ?? command.inputHint ?? command.usage
      });
    }
    for (const command of [
      { name: "plan", description: "Toggle planning independently of permissions", argumentHint: "[on|off]" },
      { name: "cls", description: "Clear the visible transcript (the runtime's /clear starts a new session)" },
      { name: "copy", description: "Copy the active fullscreen selection or latest assistant response" },
      { name: "paste-image", description: "Attach an image from the system clipboard" },
      { name: "attachments", description: "Manage or clear pending attachments", argumentHint: "[clear]" },
      { name: "activity", description: "Inspect every active tool and open task" },
      { name: "queue", description: "Manage queued drafts", argumentHint: "[pause|resume]" },
      { name: "edit-message", description: "Restore an earlier question for editing" },
      { name: "retry", description: "Retry an earlier question from a conversation rewind" },
      { name: "workflows", description: "Inspect, tune and save workflow runs", argumentHint: "[list|saved]" },
      {
        name: "tasks",
        description: "Inspect, message or recover background tasks",
        argumentHint: "[message|resume|stop <task-id>]"
      },
      { name: "diff", description: "Browse current and per-turn file changes" },
      { name: "worktree", description: "Open a managed Git Worktree in a new session" },
      { name: "sessions", description: "Browse and resume past sessions (desktop and CLI)" },
      { name: "context", description: "Inspect context usage and prompt composition" },
      { name: "status", description: "Inspect detailed runtime and session status" },
      { name: "quota", description: "Inspect plan quota and balances for the signed-in account" },
      { name: "rename", description: "Rename the current session", argumentHint: "<title>" },
      { name: "config", description: "Configure ZCode TUI settings" },
      { name: "settings", description: "Configure ZCode TUI settings" },
      { name: "search", description: "Search the retained transcript", argumentHint: "<text>|next|prev|clear" },
      { name: "transcript", description: "Navigate and expand individual transcript blocks", argumentHint: "next|prev|latest|close" },
      { name: "exit", description: "Exit ZCode" }
    ]) {
      if (!commands.some((item) => item.name === command.name)) commands.push(command);
    }
    return commands;
  }

  private bindInput(): void {
    this.ui.addInputListener((data) => {
      if (this.notifications.handleInput(data)) return { consume: true };
      if (this.attachmentBar.isActive()) return undefined;
      if (this.choiceDepth > 0) return undefined;
      if (this.rewindFlowActive) return { consume: true };
      // Input listeners run before TUI's key-release filter; avoid repeating global actions.
      if (isKeyRelease(data)) return undefined;
      if (!matchesKey(data, "escape")) {
        this.clearRewindEscape();
        this.recentSteerCommit = undefined;
      }
      const focusedComponent = (this.ui as TUI & {
        getFocusedComponent?: () => Component | null;
      }).getFocusedComponent?.();
      if (this.tuiMode === "fullscreen"
        && this.fullscreenTranscript
        && focusedComponent === this.editor
        && !this.editor.getText()
        && (matchesKey(data, "pageUp") || matchesKey(data, "pageDown"))) {
        if (matchesKey(data, "pageUp")) {
          this.fullscreenTranscript.scrollBy(-Math.max(1, this.fullscreenTranscript.viewportHeight - 4));
        } else {
          this.fullscreenTranscript.scrollBy(Math.max(1, this.fullscreenTranscript.viewportHeight - 4));
        }
        this.ui.requestRender();
        return { consume: true };
      }
      if (matchesKey(data, "up") && this.canEnterAttachmentSelection()) {
        this.enterAttachmentSelection();
        return { consume: true };
      }
      if (matchesKey(data, "ctrl+o")) {
        this.prepareTranscriptViewport();
        if (this.transcript.toggleFocusedExpanded() === undefined) this.transcript.toggleExpanded();
        this.updateMetadata();
        this.ui.requestRender(true);
        return { consume: true };
      }
      if (!this.editor.getText() && this.transcript.searchStatus() && (data === "n" || data === "N")) {
        this.prepareTranscriptViewport();
        this.transcript.nextSearchMatch(data === "n" ? 1 : -1);
        this.updateMetadata();
        this.ui.requestRender(true);
        return { consume: true };
      }
      if (!this.editor.getText()
        && this.inputQueue.hasFollowUps()
        && (matchesKey(data, "alt+up") || matchesKey(data, "shift+left"))) {
        this.editLatestQueuedFollowUp();
        return { consume: true };
      }
      if (!this.editor.getText() && matchesKey(data, "shift+left")) {
        this.addNotice(
          this.inputQueue.hasPendingSteers()
            ? "A steer waiting in the runtime cannot be edited. Use Tab before Enter to keep input editable."
            : "No editable next-turn input is queued. During an active turn, press Tab instead of Enter to queue a draft.",
          "muted"
        );
        return { consume: true };
      }
      if (!this.editor.getText() && matchesKey(data, "alt+up")) {
        this.prepareTranscriptViewport();
        this.transcript.moveCursor(-1);
        this.updateMetadata();
        this.ui.requestRender(true);
        return { consume: true };
      }
      if (!this.editor.getText() && matchesKey(data, "alt+down")) {
        this.prepareTranscriptViewport();
        this.transcript.moveCursor(1);
        this.updateMetadata();
        this.ui.requestRender(true);
        return { consume: true };
      }
      const transcriptPage = transcriptPageDirection(data);
      if (!this.editor.getText() && (this.transcript.searchStatus() || this.transcript.cursorStatus())
        && transcriptPage !== undefined) {
        this.prepareTranscriptViewport();
        this.transcript.movePage(transcriptPage, this.ui.terminal.columns);
        this.ui.requestRender(true);
        return { consume: true };
      }
      if (matchesKey(data, "ctrl+f")) {
        this.editor.setText("/search ");
        this.ui.requestRender();
        return { consume: true };
      }
      if (matchesKey(data, "shift+tab")) {
        void this.switchMode();
        return { consume: true };
      }
      if (matchesKey(data, "ctrl+n")) {
        void this.switchModel();
        return { consume: true };
      }
      if (matchesKey(data, "ctrl+t")) {
        void this.switchEffort();
        return { consume: true };
      }
      if (matchesKey(data, "tab")
        && (this.turnAbortController || this.inputQueue.paused)
        && Boolean(this.editor.getText().trim())
        && !this.editor.isShowingAutocomplete()) {
        this.queueCurrentEditorInput();
        return { consume: true };
      }
      if (matchesKey(data, "tab") && !this.editor.getText()) {
        void this.switchEffort();
        return { consume: true };
      }
      if (matchesKey(data, "ctrl+v")) {
        void this.pasteClipboard();
        return { consume: true };
      }
      if (matchesKey(data, "alt+v")) {
        void this.attachClipboardImage();
        return { consume: true };
      }
      if (matchesKey(data, "ctrl+c")) {
        if (this.editor.getText()) {
          this.editor.setText("");
          this.ui.requestRender();
        } else if (this.turnAbortController) {
          this.pendingSteerInterrupt = undefined;
          this.turnAbortController.abort();
          this.updateActivity("cancelling…");
        } else {
          this.stop();
        }
        return { consume: true };
      }
      if (matchesKey(data, "ctrl+d") && !this.editor.getText() && !this.turnAbortController) {
        this.stop();
        return { consume: true };
      }
      if (matchesKey(data, "escape")) {
        if (this.backgroundTaskEvents.hasActiveHandoffs()) {
          this.clearRewindEscape();
          return { consume: true };
        }
        // Clear search/cursor state before interrupting so Esc dismisses the
        // /search view first; a second Esc (or ctrl+c) interrupts the turn.
        if (this.transcript.searchStatus() || this.transcript.cursorStatus()) {
          this.clearRewindEscape();
          this.transcript.clearSearch();
          this.transcript.clearCursor();
          this.updateMetadata();
          this.ui.requestRender(true);
          return { consume: true };
        }
        if (this.turnAbortController) {
          this.clearRewindEscape();
          const pendingSteer = this.inputQueue.hasPendingSteers();
          if (!pendingSteer && this.consumeRecentSteerCommitGuard()) {
            this.addNotice("Message received; Esc was ignored. Press Esc again to interrupt.", "muted");
            return { consume: true };
          }
          if (pendingSteer) {
            this.requestPendingSteerInterrupt();
          } else {
            this.requestForegroundTurnInterrupt();
          }
          return { consume: true };
        }
        if (!this.editor.getText() && this.activeSubmissions === 0) {
          this.handleRewindEscape();
          return { consume: true };
        }
      }
      return undefined;
    });
  }

  private async submit(rawInput: string, queuedSubmission?: QueuedSubmission): Promise<boolean | undefined> {
    const input = (queuedSubmission?.input ?? rawInput).trim();
    if (!input || this.stopped) return false;
    const submission = queuedSubmission ?? protectSubmission(input);
    if (!input.startsWith("/") && !this.primaryTurnActive) {
      const allowed = await preflightSubmission({
        validate: () => this.sessionModelIssue
          ? Promise.resolve(`${this.sessionModelIssue} Choose a model with /model before continuing.`)
          : missingCodingPlanKey({
          model: this.model,
          workingDirectory: this.workspaceDirectory
        }),
        isStopped: () => this.stopped,
        submission,
        queued: queuedSubmission !== undefined,
        editor: {
          getText: () => this.editor.getText(),
          setText: (text) => this.editor.setText(text)
        },
        inputQueue: this.inputQueue,
        warn: (message) => this.addNotice(message, "warning")
      });
      if (!allowed) return false;
    }
    if (submission.recordHistory) {
      this.rememberEditorHistory(input);
      this.editor.addToHistory(input);
    }

    if (input === "/exit" || input === "/quit") {
      this.stop();
      return;
    }
    if (input === "/cls") {
      this.clearTranscriptProjection();
      this.workflowView = undefined;
      this.dynamicWorkflowView = undefined;
      this.ui.requestRender(true);
      return;
    }
    if (input === "/search" || input.startsWith("/search ")) {
      this.handleTranscriptSearch(input.slice("/search".length).trim());
      return;
    }
    if (input === "/transcript" || input.startsWith("/transcript ")) {
      this.handleTranscriptNavigation(input.slice("/transcript".length).trim());
      return;
    }
    if (input === "/copy") {
      await this.copySelectionOrLastResponse();
      return;
    }
    if (input === "/paste-image") {
      await this.attachClipboardImage();
      return;
    }
    if (input === "/attachments" || input === "/attachments list") {
      if (this.pendingAttachments.length === 0) {
        this.addNotice("No pending attachments.", "muted");
      } else {
        this.enterAttachmentSelection();
      }
      return;
    }
    if (input === "/attachments clear") {
      this.clearPendingAttachments(true);
      return;
    }
    if (input === "/activity") {
      await this.showActivityDetails();
      return;
    }
    if (input === "/queue" || input === "/queue list") {
      await this.manageInputQueue();
      return;
    }
    if (input === "/queue pause" || input === "/queue resume") {
      this.inputQueue.paused = input === "/queue pause";
      if (!this.inputQueue.paused) this.inputQueue.resetAutoSend();
      this.addNotice(this.inputQueue.paused ? "Queue paused. Use /queue resume to continue." : "Queue resumed.", "muted");
      this.drainInputAfterBackgroundHandoff();
      return;
    }
    if (input === "/edit-message" || input === "/retry") {
      await this.editOrRetryMessage(input === "/retry");
      return;
    }
    if ((input === "/workflows" || input === "/workflows list") && this.options.listWorkflowRuns) {
      await this.showDynamicWorkflows();
      return;
    }
    if (input === "/workflows saved") {
      try {
        await showSavedWorkflows(this.options, this.workflowDialogs());
        await this.dynamicWorkflows.hydrate();
        this.renderDynamicWorkflow();
      } catch (error) { this.addNotice(error instanceof Error ? error.message : String(error), "error"); }
      return;
    }
    if (input === "/tasks" || input === "/tasks list") {
      await this.showBackgroundTasks();
      return;
    }
    if (input.startsWith("/tasks stop ")) {
      await this.stopBackgroundTask(input.slice("/tasks stop ".length).trim());
      return;
    }
    if (input.startsWith("/tasks message ")) {
      await this.sendTaskCommand(input.slice("/tasks message ".length), false);
      return;
    }
    if (input.startsWith("/tasks resume ")) {
      await this.sendTaskCommand(input.slice("/tasks resume ".length), true);
      return;
    }
    if (input === "/diff") {
      await this.showDiffBrowser();
      return;
    }
    if (input === "/sessions") {
      await this.showSessionPicker();
      return;
    }
    if (input.startsWith("/") && this.activeSubmissions > 0) {
      this.addNotice("Wait for the active turn or press Ctrl+C before running a slash command.", "warning");
      return;
    }
    if (input === "/new" && this.options.createManagedWorktree && this.options.restartTuiAtDirectory) {
      const choice = await this.showChoice({
        title: "Start a new session",
        prompt: "Choose where the new session should run.",
        help: "Up/Down choose · Enter confirm · Esc cancel",
        items: [
          { value: "checkout", label: "Current checkout", description: "Start in the current project directory" },
          { value: "worktree", label: "New Worktree", description: "Create an isolated checkout from the current HEAD" }
        ]
      });
      if (!choice) return false;
      if (choice.value === "worktree") {
        try {
          this.addNotice("Creating a detached Worktree from the current HEAD…", "muted");
          this.ui.requestRender(true);
          const worktree = await this.options.createManagedWorktree(this.workspaceDirectory);
          this.pendingRestartDirectory = worktree.cwd ?? worktree.path;
          this.addNotice(`Starting a new session in Worktree ${worktree.bucket}.`, "muted");
          this.stop();
        } catch (error) {
          this.addNotice(error instanceof Error ? error.message : String(error), "error");
        }
        return false;
      }
    }
    if (input === "/worktree" || input === "/worktree list") {
      await this.showManagedWorktrees();
      return;
    }
    if (input === "/context") {
      await this.showContextDetails();
      return;
    }
    if (input === "/status") {
      await this.showStatusDetails();
      return;
    }

    if (input === "/help") {
      await this.showHelpSummary();
      return;
    }

    if (input === "/quota") {
      await this.showQuotaDetails();
      return;
    }
    const renameRequest = sessionRenameRequest(input);
    if (renameRequest !== undefined) {
      await this.handleSessionRename(renameRequest);
      return;
    }
    if (input === "/config" || input === "/settings") {
      await this.showConfiguration();
      return;
    }
    if (input === "/setup") {
      await this.runFirstRunSetup(true);
      return;
    }
    if (isMcpPickerRequest(input) && await this.showMcpPicker()) {
      return;
    }
    if (isModelPickerRequest(input) && await this.showModelPicker()) {
      return;
    }
    if (isModePickerRequest(input) && await this.showModePicker()) {
      return;
    }
    if (/^\/mode(?:\s|$)/iu.test(input)) {
      const mode = input.slice(5).trim().toLowerCase();
      if (!modes.includes(mode as Mode)) {
        this.addNotice("Choose /mode build, edit, guarded or yolo. Use /plan on or /plan off for planning.", "warning");
      } else {
        await this.applyModeShortcut(mode as Mode, true);
      }
      return;
    }
    if (/^\/plan(?:\s|$)/iu.test(input)) {
      const argument = input.slice(5).trim().toLowerCase();
      if (argument && argument !== "on" && argument !== "off") {
        this.addNotice("Use /plan to toggle, or /plan on and /plan off.", "warning");
      } else {
        await this.switchPlan(argument === "on" ? true : argument === "off" ? false : undefined);
      }
      return;
    }
    // `/model default` opens the default-model picker: it persists the shared
    // default (used by new sessions) via the runtime's saveConfiguredDefault.
    if (isModelDefaultRequest(input)) {
      this.addUserMessage(submission.displayInput);
      await this.showModelProviderSettings();
      return;
    }
    // Explicit `/model <provider/model>` is also a session-only switch — the
    // bridge persists the native session selection without changing the shared default.
    const explicitModel = explicitModelRequest(input);
    if (explicitModel) {
      this.addUserMessage(submission.displayInput);
      await this.refreshModelOptions();
      await this.switchTransientModel(explicitModel);
      return;
    }
    if (isEffortPickerRequest(input) && await this.showCommandPicker(
      "Select reasoning effort",
      `Current reasoning effort: ${this.thoughtLevel ?? "default"}.`,
      effortPicker(this.effortOptions, this.thoughtLevel),
      "effort"
    )) {
      return;
    }

    const loginOverride = input === "/login" ? process.env.ZCODE_TUI_LOGIN_CMD?.trim() : undefined;
    if (loginOverride) {
      await this.runSuspendedLogin(submission.displayInput, loginOverride);
      return;
    }
    if (queuedSubmission?.externalLogin || shouldSuspendForLoginCommand(input)) {
      await this.runSuspendedLogin(submission.displayInput);
      return;
    }

    const skillPrompt = input.startsWith("/")
      ? undefined
      : await this.skillCatalog.preparePrompt(input);
    const skillCommand = input.startsWith("/")
      ? await this.skillCatalog.prepareSlashCommand(input, [
          ...this.autocompleteCommands().map((command) => command.name),
          ...(this.options.slashCommands ?? []).flatMap((command) => command.aliases ?? [])
        ])
      : undefined;
    const runtimeInput = skillCommand ?? skillPrompt?.text ?? input;

    this.transcript.clearSearch();
    this.transcript.clearCursor();

    const steering = this.primaryTurnActive;
    if (!steering && this.activeSubmissions > 0) {
      this.inputQueue.queueFollowUp({ ...submission, recordHistory: false });
      return true;
    }
    if (!steering && this.backgroundTaskEvents.hasActiveHandoffs()) {
      this.inputQueue.queueFollowUp({ ...submission, recordHistory: false });
      this.interruptBackgroundHandoffForInput();
      return true;
    }
    if (!steering && !input.startsWith("/") && !this.sessionTitleEmitted) {
      const sessionTitle = sessionTitleFromFirstMessage(submission.displayInput);
      if (sessionTitle !== null) {
        this.sessionTerminalTitle = sessionTitle;
        this.sessionTitleEmitted = true;
        this.refreshSessionTerminalTitle();
      }
    }
    const turnEpoch = steering ? this.activeTurnEpoch : ++this.turnEpoch;
    if (turnEpoch === undefined) {
      this.inputQueue.queueFollowUp({ ...submission, recordHistory: false });
      return true;
    }
    // Pending images belong to the editor, never to a previously queued draft.
    const attachments = !queuedSubmission && !steering && !input.startsWith("/") ? [...this.pendingAttachments] : [];
    if (steering && !this.options.sendInput) {
      this.inputQueue.queueFollowUp({ ...submission, recordHistory: false });
      return true;
    }
    if (attachments.length > 0) this.clearPendingAttachments(false);

    const abortController = new AbortController();
    const inputId = `input_${crypto.randomUUID()}`;
    const pendingInputId = steering ? `pending_${crypto.randomUUID()}` : undefined;
    const callOptions: PromptCallOptions = {
      abortSignal: abortController.signal,
      delivery: steering ? "steer_active_turn" : "start_turn",
      // Steers must request guide delivery; the runtime only injects
      // guide-classified pending inputs into the active turn.
      queueDelivery: steering ? "guide" : undefined,
      expectedTurnId: steering ? this.activeTurnId : undefined,
      inputId,
      pendingInputReservationId: queuedSubmission?.pendingInputReservationId,
      pendingInputId,
      queryId: `query_${crypto.randomUUID()}`,
      onEvent: (event) => this.onEvent(event, turnEpoch),
      requestPermission: (request, context) => this.requestPermission(request, context)
    };
    const pendingSteer = steering
      ? this.inputQueue.trackSteer(
          submission,
          inputId,
          callOptions.expectedTurnId,
          pendingInputId
        )
      : undefined;
    if (steering) this.recentSteerCommit = undefined;
    if (!steering) {
      this.backgroundCoordinatorMessageIds.clear();
      this.addUserMessage(submission.displayInput, attachments.length);
    }
    if (submission.pending) {
      this.addNotice([
        submission.pending.primary,
        submission.pending.secondary,
        submission.pending.help
      ].filter(Boolean).join("\n"), "muted");
    }
    if (!steering) this.beginTurn(submission.displayInput);

    if (!steering) {
      this.turnAbortController = abortController;
      this.primaryTurnActive = true;
      this.primaryTurnInputId = inputId;
      this.activeTurnId = undefined;
      this.activeTurnEpoch = turnEpoch;
      this.pendingSteerInterrupt = undefined;
      this.recentSteerCommit = undefined;
      this.activeSubmissions += 1;
    } else {
      this.steerAbortControllers.add(abortController);
    }
    if (!steering || submission.status) this.updateActivity(submission.status ?? "working…");
    const notificationEligible = !steering && !input.startsWith("/")
      && queuedSubmission?.suppressCompletionNotification !== true;
    if (notificationEligible) this.pendingTurnNotification = "completed";

    let accepted = false;
    let unfinishedToolState = "interrupted";
    let nextCommand: QueuedSubmission | undefined;
    try {
      if (input.startsWith("/") || !this.options.sendInput) {
        const result = await this.options.submitPrompt(
          input.startsWith("/") ? runtimeInput : promptInput(runtimeInput, attachments),
          callOptions
        );
        await this.handleResult(result, true, settingTargetForCommand(input));
        if (/^\/login\s+\S/iu.test(input) && isRecord(result) && result.loginRequired === false) await this.adoptLoginModel();
        accepted = true;
      } else {
        const preparedInput = promptInput(runtimeInput, attachments);
        const outcome = queuedSubmission?.pendingInputIds?.length && this.options.promoteQueuedInput
          ? await this.options.promoteQueuedInput(
              preparedInput,
              queuedSubmission.pendingInputIds,
              callOptions
            )
          : await this.options.sendInput(preparedInput, callOptions);
        if (steering && this.activeTurnEpoch !== turnEpoch) return false;
        const disposition = await this.handleSendOutcome(outcome);
        if (steering && this.activeTurnEpoch !== turnEpoch) return false;
        if (steering && disposition.targetTurnId) this.activeTurnId = disposition.targetTurnId;
        if (pendingSteer && disposition.pendingInputId) {
          this.inputQueue.associateSteer(
            pendingSteer.inputId,
            disposition.pendingInputId,
            disposition.targetTurnId
          );
        }
        accepted = disposition.accepted;
        if (!accepted && steering) {
          const retained = this.inputQueue.removeSteer(pendingSteer?.inputId);
          if (retained) this.inputQueue.queueFollowUp({ ...retained.submission, recordHistory: false });
          const reason = disposition.reason ? ` (${disposition.reason.replaceAll("_", " ")})` : "";
          this.addNotice(`Steer was not accepted${reason}; queued for the next turn.`, "warning");
        } else if (!accepted) {
          this.inputQueue.autoSend = false;
          this.addNotice(
            `Input rejected: ${disposition.reason?.replaceAll("_", " ") ?? "unknown reason"}.`,
            "warning"
          );
        }
      }
      if (!accepted && notificationEligible) this.pendingTurnNotification = undefined;
    } catch (error) {
      if (steering && this.activeTurnEpoch !== turnEpoch) return;
      const interruptedForSteer = !steering
        && this.isPendingSteerInterrupt(turnEpoch, abortController);
      const interruptedForeground = !steering && this.foregroundTurnInterrupt === abortController;
      if (abortController.signal.aborted || interruptedForSteer || interruptedForeground) {
        unfinishedToolState = "cancelled";
        if (!steering) {
          this.inputQueue.autoSend = false;
          if (notificationEligible) this.pendingTurnNotification = undefined;
          this.addNotice(
            interruptedForSteer
              ? "Model interrupted to submit steer instructions."
              : submission.cancelStatus ?? "Turn cancelled.",
            "muted"
          );
        }
      } else {
        unfinishedToolState = "failed";
        if (!steering) this.inputQueue.autoSend = false;
        const failure = describeError(error, steering ? undefined : this.turnFailure ?? this.modelFailure);
        const detail = redactSecrets(failure.detail ?? failure.message ?? "No error details were provided.", submission.secrets);
        let steerRecoveryDetail: string | undefined;
        if (steering) {
          const retained = this.inputQueue.findSteer(pendingSteer?.inputId);
          if (retained?.admitted) {
            steerRecoveryDetail = "Steer remains queued for the active turn.";
          } else if (retained) {
            const removed = this.inputQueue.removeSteer(pendingSteer?.inputId);
            if (removed) this.inputQueue.queueFollowUp({ ...removed.submission, recordHistory: false });
            steerRecoveryDetail = "Steer retained for the next turn.";
          } else {
            steerRecoveryDetail = "Steer state was already resolved by the runtime.";
          }
        }
        if (notificationEligible) {
          this.pendingTurnNotification = "failed";
          this.pendingTurnNotificationDetail = detail;
        }
        if (steering) {
          this.addNotice(`${detail}\n${steerRecoveryDetail}`, "warning");
        } else {
          this.turnFailure = failure;
          this.addSystemEvent({ tone: "error", title: "Turn failed", detail }, this.modelStatusBlockId);
        }
      }
    } finally {
      if (steering) this.steerAbortControllers.delete(abortController);
      else nextCommand = this.finishPrimaryTurnSubmission(turnEpoch, abortController, unfinishedToolState);
      void this.refreshGoal();
      void this.refreshSessionUsage();
    }
    if (nextCommand) await this.submit(nextCommand.input, nextCommand);
    return accepted;
  }

  private finishPrimaryTurnSubmission(
    turnEpoch: number,
    abortController: AbortController,
    unfinishedToolState: string
  ): QueuedSubmission | undefined {
    this.activeSubmissions = Math.max(0, this.activeSubmissions - 1);
    if (this.activeTurnEpoch !== turnEpoch) return undefined;

    const turnFinishState = abortController.signal.aborted ? "cancelled" : unfinishedToolState;
    const recoveryReason = turnFinishState === "cancelled"
      ? "turn_cancelled"
      : turnFinishState === "failed"
        ? "turn_failed"
        : "turn_ended";
    const targetTurnId = this.activeTurnId;
    this.turnWork.bindTurn(targetTurnId);
    const pendingSteerInterrupt = this.isPendingSteerInterrupt(turnEpoch, abortController)
      ? this.pendingSteerInterrupt
      : undefined;
    const autoSendRecoveredSteers = turnFinishState === "cancelled"
      && pendingSteerInterrupt !== undefined;

    this.primaryTurnActive = false;
    this.primaryTurnInputId = undefined;
    this.activeTurnId = undefined;
    this.activeTurnEpoch = undefined;
    this.pendingSteerInterrupt = undefined;
    if (this.foregroundTurnInterrupt === abortController) this.foregroundTurnInterrupt = undefined;
    this.recentSteerCommit = undefined;
    if (this.turnAbortController === abortController) this.turnAbortController = undefined;
    for (const controller of this.steerAbortControllers) controller.abort();
    this.steerAbortControllers.clear();

    const recoveredSteerCount = this.inputQueue.requeuePendingSteers(
      recoveryReason,
      targetTurnId,
      autoSendRecoveredSteers,
      pendingSteerInterrupt?.reservationId
    );
    if (autoSendRecoveredSteers && recoveredSteerCount > 0) this.inputQueue.resetAutoSend();

    let nextCommand = this.queuedSelectionCommand;
    this.queuedSelectionCommand = undefined;
    if (!nextCommand && this.inputQueue.autoSend) {
      nextCommand = this.inputQueue.takeNextFollowUp();
      if (nextCommand) {
        this.pendingTurnNotification = undefined;
        this.pendingTurnNotificationDetail = "";
      }
    }
    this.finishTurn(turnFinishState);
    return nextCommand;
  }

  private requestPendingSteerInterrupt(): void {
    const abortController = this.turnAbortController;
    const turnEpoch = this.activeTurnEpoch;
    if (!abortController || turnEpoch === undefined) return;
    if (this.isPendingSteerInterrupt(turnEpoch, abortController)) return;

    const request: PendingSteerInterrupt = {
      abortController,
      reservationId: `steer_interrupt_${crypto.randomUUID()}`,
      turnEpoch
    };
    this.pendingSteerInterrupt = request;
    this.updateActivity("submitting steer…");

    const interruptTurn = this.options.interruptTurn;
    if (!interruptTurn) {
      abortController.abort();
      return;
    }

    void interruptTurn({
      pendingInputIds: this.inputQueue.admittedPendingInputIds(),
      reason: "TUI interrupted the active model step to submit steer instructions.",
      reservationId: request.reservationId
    }).then(() => {
      if (!this.isPendingSteerInterrupt(turnEpoch, abortController)) return;
      abortController.abort();
    }).catch(() => {
      if (this.isPendingSteerInterrupt(turnEpoch, abortController)) {
        abortController.abort();
      }
    });
  }

  private requestForegroundTurnInterrupt(): void {
    const abortController = this.turnAbortController;
    if (!abortController || abortController.signal.aborted) return;
    if (this.foregroundTurnInterrupt === abortController) return;
    this.pendingSteerInterrupt = undefined;
    this.foregroundTurnInterrupt = abortController;
    this.updateActivity("cancelling…");
    this.cancelActiveBackgroundAgentTasks();
    const interruptTurn = this.options.interruptTurn;
    if (!interruptTurn) {
      abortController.abort();
      return;
    }
    void interruptTurn({ reason: "TUI interrupted the active foreground turn." }).then(() => {
      if (this.turnAbortController !== abortController || abortController.signal.aborted) return;
      abortController.abort();
    }).catch(() => {
      if (this.turnAbortController === abortController && !abortController.signal.aborted) {
        abortController.abort();
      }
    });
  }

  /**
   * Backgrounded agents owned by the interrupted turn are detached from its
   * abort signal, so cancel those explicitly. Older agents and non-agent tasks
   * remain independent and continue running.
   */
  private cancelActiveBackgroundAgentTasks(): void {
    const cancelBackgroundTask = this.options.cancelBackgroundTask;
    if (!cancelBackgroundTask) return;
    const jobs = this.runtimeProjection?.backgroundJobs ?? [];
    const active = jobs.filter((job) => isActiveBackgroundJob(job)
      && job.taskKind === "local_agent"
      && job.cancellable !== false
      && (this.turnWork.ownsTask(job.taskId)
        || Boolean(this.activeTurnId && job.turnId === this.activeTurnId)));
    const activeIds = new Set(active.map((job) => job.taskId));
    const surviving = jobs.filter((job) => isActiveBackgroundJob(job) && !activeIds.has(job.taskId));
    if (active.length === 0 && surviving.length === 0) return;
    void (async () => {
      const stopped: string[] = [];
      const failed: Array<{ detail: string; taskId: string }> = [];
      for (const job of active) {
        try {
          const result = await cancelBackgroundTask(job.taskId, job.executionId);
          const failure = backgroundCancellationFailure(result);
          if (failure) {
            failed.push({ detail: failure, taskId: job.taskId });
            this.backgroundTaskEvents.recordSystemMessage(
              job.taskId,
              `Task was not cancelled: ${failure}.`,
              true
            );
            continue;
          }
          stopped.push(job.taskId);
          this.backgroundTaskEvents.recordSystemMessage(job.taskId, "Task cancelled by Esc interrupt.");
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          failed.push({ detail, taskId: job.taskId });
          this.backgroundTaskEvents.recordSystemMessage(job.taskId, detail, true);
        }
      }
      if (stopped.length > 0) {
        this.addNotice(
          `Esc also stopped background task${stopped.length > 1 ? "s" : ""}: ${stopped.join(", ")}.`,
          "muted"
        );
      }
      for (const failure of failed) {
        this.addNotice(
          `Esc could not stop background task ${failure.taskId}: ${failure.detail}.`,
          "warning"
        );
      }
      if (surviving.length > 0) {
        const ids = surviving.map((job) => job.taskId).join(", ");
        this.addNotice(
          `Background task${surviving.length > 1 ? "s" : ""} ${ids} keep${surviving.length > 1 ? "" : "s"} running — /tasks stop <task-id> to stop.`,
          "muted"
        );
      }
      if (active.length > 0) await this.refreshRuntimeState();
    })();
  }

  private isPendingSteerInterrupt(
    turnEpoch: number,
    abortController: AbortController
  ): boolean {
    const pending = this.pendingSteerInterrupt;
    return pending?.turnEpoch === turnEpoch && pending.abortController === abortController;
  }

  private consumeRecentSteerCommitGuard(): boolean {
    const recent = this.recentSteerCommit;
    this.recentSteerCommit = undefined;
    return recent !== undefined
      && recent.turnEpoch === this.activeTurnEpoch
      && Date.now() - recent.at <= recentSteerCommitGuardMs;
  }

  private async handleSendOutcome(outcome: unknown): Promise<SendInputDisposition> {
    if (!isRecord(outcome)) return { accepted: true };
    const kind = asString(outcome.kind);
    if (kind === "started_turn") {
      await this.handleResult(outcome.result);
      const result = isRecord(outcome.result) ? outcome.result : undefined;
      return {
        accepted: true,
        targetTurnId: asString(result?.turnId)
          ?? asString(result?.targetTurnId)
          ?? asString(outcome.turnId)
          ?? asString(outcome.targetTurnId)
      };
    }
    if (kind === "queued") {
      return {
        accepted: true,
        pendingInputId: asString(outcome.pendingInputId) ?? asString(outcome.pendingInputID),
        targetTurnId: asString(outcome.turnId)
          ?? asString(outcome.turnID)
          ?? asString(outcome.targetTurnId)
      };
    } else if (kind === "rejected") {
      return {
        accepted: false,
        targetTurnId: asString(outcome.activeTurnId) ?? asString(outcome.targetTurnId),
        reason: asString(outcome.reason) ?? "unknown reason"
      };
    }
    return { accepted: true };
  }

  private async handleResult(
    result: unknown,
    renderResponse = true,
    settingTarget?: SettingTarget
  ): Promise<void> {
    if (!isRecord(result)) return;
    this.runtimeContextCache.invalidate();
    if (result.resetSessionProjection === true) {
      this.dynamicWorkflows.reset();
      this.dynamicWorkflowView = undefined;
      this.selectedDynamicWorkflow = undefined;
      this.runtimeContextCache.reset();
      this.executionStateRevision++;
      this.clearTranscriptProjection();
      this.workflowView = undefined;
      this.sessionId = undefined;
      this.sessionTitleEmitted = false;
      this.sessionTerminalTitle = undefined;
      this.stopSessionTitleSpinner();
      this.emittedSessionTerminalTitle = "";
      emitSessionTerminalTitle(this.options.stdout ?? process.stdout, "");
      this.sessionMetrics = {};
      await this.refreshWorkspace();
      await this.restoreCustomSessionTitle();
      this.restoreTranscript(restoredMessages(result.restoredMessages));
      if (this.transcript.blockCount > 0) this.enterSessionRail(true);
    }

    const response = responseText(result);
    if (renderResponse && response) {
      this.completeThinking();
      this.recordAssistantText(this.assistantStream.reconcile(response));
    }
    if (appliesToSetting(settingTarget, "mode") && typeof result.mode === "string") {
      this.mode = result.mode;
    }
    if (typeof result.planEnabled === "boolean") this.planEnabled = result.planEnabled;
    if (appliesToSetting(settingTarget, "model")
      && result.model !== undefined) {
      this.model = modelLabel(result.model);
      this.sessionModelIssue = undefined;
    }
    if (typeof result.loginRequired === "boolean") {
      this.setLoginRequired(result.loginRequired);
      if (!result.loginRequired
        && result.model === undefined
        && appliesToSetting(settingTarget, "model")) {
        const access = await readConfiguredModelAccess();
        if (access) this.model = access.model;
      }
    }
    if (appliesToSetting(settingTarget, "effort") && typeof result.thoughtLevel === "string") {
      this.thoughtLevel = result.thoughtLevel;
    }
    if (Array.isArray(result.modelOptions)) this.modelOptions = [...result.modelOptions];
    if (Array.isArray(result.effortOptions)) this.effortOptions = [...result.effortOptions];
    this.sessionMetrics = mergeProjectionMetrics(
      this.sessionMetrics,
      projectionMetrics(result.projection),
      Boolean(this.options.readSessionUsage)
    );
    if (Array.isArray(result.todos)) this.todos = normalizeTodos(result.todos);
    if (Array.isArray(result.todoGroups)) this.todoGroups = normalizeTodoGroups(result);
    this.applyRuntimeProjection(normalizeRuntimeProjection(result));
    this.updateMetadata();
    this.ui.requestRender();

    if (isRecord(result.workflowPanel)) await this.showWorkflowPanel(result.workflowPanel);
    if (isRecord(result.selection)) await this.showSelection(result.selection);
    if (result.resetSessionProjection === true) {
      await this.refreshExecutionState();
      await this.restoreSessionModel();
      this.updateMetadata();
      this.ui.requestRender();
      if (this.sessionModelIssue) await this.recoverSessionModel();
      void this.dynamicWorkflows.hydrate().then(() => this.renderDynamicWorkflow());
    }
    this.scheduleRuntimeRefresh(0);
  }

  private onEvent(value: unknown, turnEpoch?: number): void {
    this.debugEvent("session", value);
    if (turnEpoch !== undefined && turnEpoch !== this.activeTurnEpoch) return;
    const event = normalizeEvent(value);
    if (!event || this.isForeignSessionEvent(event)) return;
    if (this.deliveredStreamEvents.duplicate(event.raw, event)) return;
    if (runtimeContextRefreshNeeded(event)) this.runtimeContextCache.invalidate();
    if (this.handleDynamicWorkflowEvent(value, event.type)) return;
    const taskScoped = this.backgroundTaskEvents.isTaskScoped(event);
    this.applyBackgroundTaskEvent(event);
    if (!taskScoped && event.kind && toolLifecycleEventKinds.has(event.kind)) this.turnHadWorkActivity = true;
    const backgroundToolScoped = this.backgroundTaskEvents.isBackgroundToolScoped(event);
    if (backgroundToolScoped) {
      this.suppressBackgroundToolTranscript(event);
      this.suppressBackgroundCoordinatorMessage(event.messageId);
    }
    if (taskScoped || this.backgroundTaskEvents.isTaskScoped(event)) {
      if (runtimeRefreshNeeded(event)) this.scheduleRuntimeRefresh();
      return;
    }
    if (this.isBackgroundCoordinatorReasoning(event)) return;
    const steerQueued = event.type === "turn_steer_queued" || event.type === "turn.steerQueued";
    if (this.turnAbortController
      && steerQueued
      && event.inputId
      && this.inputQueue.findSteer(event.inputId)
      && event.targetTurnId
      && !this.activeTurnId) {
      this.activeTurnId = event.targetTurnId;
    }
    if ((event.type === "turn_started" || event.type === "turn.started")
      && event.inputId === this.primaryTurnInputId) {
      this.activeTurnId = event.turnId ?? event.targetTurnId ?? this.activeTurnId;
      this.turnWork.bindTurn(this.activeTurnId);
    }
    if (runtimeRefreshNeeded(event)) this.scheduleRuntimeRefresh();
    if (this.inputQueue.handleLifecycleEvent(event)) {
      this.requestStreamRender();
      return;
    }
    if (this.handleSubagentLifecycle(event)) {
      this.requestStreamRender();
      return;
    }
    if (this.handleProtocolPartEvent(event)) {
      this.requestStreamRender();
      return;
    }
    if (event.kind && toolLifecycleEventKinds.has(event.kind)) {
      this.completeThinking();
      this.assistantStream.breakSegment();
    }
    if (event.kind === "text_start") {
      this.currentToolGroup = undefined;
    } else if (event.kind === "text_delta" && event.delta) {
      this.currentToolGroup = undefined;
      this.recordAssistantText(this.assistantStream.append(event.delta, undefined, event.messageId));
    } else if (event.kind === "text_end") {
      // Provider content blocks are transport boundaries. Tool and turn events
      // define the visible transcript boundaries.
    } else if (event.kind === "reasoning_start") {
      this.currentToolGroup = undefined;
      this.updateActivity("thinking…", false);
    } else if (event.kind === "reasoning_delta") {
      this.currentToolGroup = undefined;
      this.updateActivity("thinking…", false);
      if (event.delta && (this.currentThinking || event.delta.trim())) {
        this.appendThinking(event.delta, undefined, event.messageId);
      }
    } else if (event.kind === "reasoning_end") {
      this.settleThinking();
    } else if (event.kind === "tool_input_start") {
      const tool = this.ensureToolView(event.toolCallId, event.toolName, event.partId, event.messageId);
      tool.input = undefined;
      tool.inputText.clear();
      this.updateToolView(tool, "preparing");
      this.updateActivity(`preparing ${tool.name}…`, false);
    } else if (event.kind === "tool_input_delta" && event.delta) {
      const tool = this.ensureToolView(event.toolCallId, event.toolName, event.partId, event.messageId);
      tool.inputText.append(event.delta);
      this.updateToolView(tool, "preparing");
    } else if (event.kind === "tool_input_end") {
      const tool = this.ensureToolView(event.toolCallId, event.toolName, event.partId, event.messageId);
      this.updateToolView(tool, "prepared");
    } else if (event.kind === "tool_call" || event.kind === "scheduled" || event.kind === "started") {
      const tool = this.ensureToolView(event.toolCallId, event.toolName, event.partId, event.messageId);
      if (event.input !== undefined) {
        tool.input = event.input;
        tool.inputText.clear();
      }
      this.updateToolView(tool, event.kind === "scheduled" ? "queued" : "running", undefined, undefined, event.progress);
      this.updateActivity(`running ${tool.name}…`, false);
    } else if (event.kind === "progress") {
      const tool = this.ensureToolView(event.toolCallId, event.toolName, event.partId, event.messageId);
      this.updateToolView(tool, "running", event.result, undefined, event.progress);
    } else if (event.kind === "result") {
      const tool = this.ensureToolView(event.toolCallId, event.toolName, event.partId, event.messageId);
      const cancelled = isToolCancellation(event.result);
      this.updateToolView(
        tool,
        cancelled ? "cancelled" : toolSucceeded(event.result) ? "complete" : "failed",
        event.result,
        undefined,
        event.progress
      );
    } else if (event.kind === "error" && (event.toolCallId || event.toolName)) {
      const tool = this.ensureToolView(event.toolCallId, event.toolName, event.partId, event.messageId);
      this.updateToolView(
        tool,
        isToolCancellation(event.error ?? event.result) ? "cancelled" : "failed",
        event.result,
        event.error,
        event.progress
      );
    } else if (event.kind === "closed" && (event.toolCallId || event.toolName)) {
      const tool = this.ensureToolView(event.toolCallId, event.toolName, event.partId, event.messageId);
      if (!tool.view.isTerminal()) this.updateToolView(tool, "complete", event.result, event.error, event.progress);
    } else if (event.kind === "error") {
      this.addSystemEvent({
        tone: "error",
        title: "Model stream failed",
        detail: event.errorDetail ?? event.message
      });
    } else if (event.type === "model_request_started") {
      this.updateActivity(
        event.attempt !== undefined && event.attempt > 1
          ? `retrying model request · ${modelRetryProgress(event, "started")}…`
          : "waiting for model…",
        false
      );
    } else if (event.type === "turn.failed" || event.type === "turn_error") {
      const failure = describeError({ message: event.message, detail: event.errorDetail }, this.modelFailure);
      this.turnFailure = failure;
      this.finalizeUnresolvedTools("failed", failure.message ?? "Turn failed.");
      this.addSystemEvent({
        tone: "error", title: "Turn failed", detail: failure.detail ?? "No error details were provided."
      }, this.modelStatusBlockId);
    } else if (event.type === "model_retry_scheduled" || event.type === "streamRecovery.updated") {
      const retry = modelRetryProgress(event, "scheduled");
      const delay = event.delayMs !== undefined ? `in ${Math.ceil(event.delayMs / 1_000)}s` : undefined;
      this.updateActivity(
        ["retrying model request", retry, delay].filter(Boolean).join(" · ") + "…",
        false
      );
      this.addSystemEvent({
        tone: "warning",
        title: event.type === "streamRecovery.updated" ? "Recovering model stream" : "Retrying model request",
        summary: [retry, delay].filter(Boolean).join(" · "),
        detail: event.errorDetail ?? event.message
      }, this.modelStatusBlockId);
    } else if (event.type === "model_request_failed") {
      if (!isModelCancellationEvent(event)) {
        this.modelFailure = { message: event.message, detail: event.errorDetail };
        this.updateActivity(
          event.retryable === true ? "model request failed · waiting to retry…" : "model request failed…",
          false
        );
        // A failed attempt is turn status, not a transcript record: the runtime
        // can still recover it (stream recovery, model fallback), so it updates the
        // per-turn status row instead of appending one error row per attempt.
        if (event.retryable !== true) {
          this.addSystemEvent({
            tone: "error",
            title: "Model request failed",
            detail: event.errorDetail ?? event.message
          }, this.modelStatusBlockId);
        }
      }
    } else if (event.type === "model_stream_stalled") {
      this.updateActivity("model stream stalled · waiting to retry…", false);
      const idle = event.idleMs !== undefined ? `idle ${Math.ceil(event.idleMs / 1_000)}s` : undefined;
      this.addSystemEvent({
        tone: "warning",
        title: "Model stream stalled",
        summary: idle,
        detail: event.errorDetail ?? event.message
      }, this.modelStatusBlockId);
    } else if (event.type === "model_request_completed") {
      this.updateActivity("processing model response…", false);
      this.clearModelStatus();
    } else if (event.type === "compact_boundary" || event.type === "session_compacted") {
      this.addSystemEvent({
        tone: "muted",
        title: "Conversation compacted",
        summary: "Earlier context remains in transcript history"
      });
    } else if (event.type === "rewind.triggered") {
      this.addSystemEvent({ tone: "muted", title: "Conversation rewound", detail: event.message });
    }
    this.requestStreamRender();
  }

  private onSessionEvent(value: unknown): void {
    this.debugEvent("session-subscription", value);
    const event = normalizeEvent(value);
    if (!event || this.isForeignSessionEvent(event)) return;
    if (runtimeContextRefreshNeeded(event)) this.runtimeContextCache.invalidate();
    if (this.handleDynamicWorkflowEvent(value, event.type)) return;
    this.applyBackgroundTaskEvent(event);
    if (runtimeRefreshNeeded(event)) this.scheduleRuntimeRefresh();
  }

  private isForeignSessionEvent(event: StreamEvent): boolean {
    const sessionId = this.options.getMainSessionId?.() ?? this.sessionId;
    return Boolean(sessionId && event.sessionId && event.sessionId !== sessionId);
  }

  private handleDynamicWorkflowEvent(value: unknown, type: string | undefined): boolean {
    if (type !== "dynamic_workflow_run_progress" || !isRecord(value)) return false;
    if (this.dynamicWorkflows.accept(value.payload)) this.renderDynamicWorkflow();
    return true;
  }

  private renderDynamicWorkflow(): void {
    if (!this.dynamicWorkflowView || !this.selectedDynamicWorkflow) return;
    const run = this.dynamicWorkflows.runs().find((run) => run.runId === this.selectedDynamicWorkflow);
    if (run) this.dynamicWorkflowView.setText(workflowRunDetail(run));
    this.ui.requestRender();
  }

  private async showDynamicWorkflows(): Promise<void> {
    if (!this.options.listWorkflowRuns) {
      this.addNotice("Workflow inspection is unavailable in this runtime.", "warning");
      return;
    }
    const dialogs = this.workflowDialogs();
    await this.dynamicWorkflows.hydrate();
    if (this.dynamicWorkflows.error) this.addNotice(this.dynamicWorkflows.error, "warning");
    const runs = this.dynamicWorkflows.runs();
    if (runs.length === 0) {
      this.addNotice("No workflow runs in this session.", "muted");
      if (this.options.listSavedWorkflows) await showSavedWorkflows(this.options, dialogs);
      return;
    }
    const choice = await this.showChoice({
      title: "Workflow runs", prompt: "Select a run to inspect its progress and results.",
      items: runs.map((run) => ({ value: String(run.runId), label: asString(run.label) || String(run.runId),
        description: [run.status, run.resumable === true ? "resumable" : undefined].filter(Boolean).join(" · ") })).concat(
          this.options.listSavedWorkflows ? [{ value: "$saved", label: "Saved workflows", description: "Run a reusable definition" }] : []
        )
    });
    if (!choice || !dialogs.isCurrent()) return;
    if (choice.value === "$saved") {
      await showSavedWorkflows(this.options, dialogs);
      await this.dynamicWorkflows.hydrate();
      return;
    }
    this.selectedDynamicWorkflow = choice.value;
    const run = this.dynamicWorkflows.runs().find((run) => run.runId === choice.value);
    if (!run) {
      this.addNotice("This run is no longer in the current workflow list. Open /workflows again.", "muted");
      return;
    }
    this.dynamicWorkflowView = new Text(workflowRunDetail(run), 1, 0);
    this.transcript.addBlock(this.dynamicWorkflowView);
    this.ui.requestRender();
    const action = await this.showChoice({
      title: "Workflow actions", prompt: "Progress remains visible in the transcript.", filterMode: "substring",
      items: [
        { value: "close", label: "Back to prompt" },
        ...(["pending", "running"].includes(String(run.status)) ? [{ value: "cancel", label: "Stop workflow" }] : []),
        ...(run.resumable === true ? [{ value: "resume", label: "Resume workflow" }] : []),
        ...(this.options.retuneWorkflowConcurrency && ["pending", "running"].includes(String(run.status)) ? [{ value: "concurrency", label: "Adjust concurrency" }] : []),
        ...(this.options.saveWorkflowRun ? [{ value: "save", label: "Save workflow" }] : [])
      ]
    });
    if (!action || action.value === "close" || !dialogs.isCurrent()) return;
    // The upstream command owns cancellation/resume validation and operates on
    // this same app. Never spawn another app-server to control the live run.
    if (!/^[A-Za-z0-9_.:-]+$/u.test(choice.value)) {
      this.addNotice("This workflow ID cannot be passed to the runtime command.", "error");
      return;
    }
    try {
      if (action.value === "concurrency" || action.value === "save") {
        if (action.value === "concurrency") await retuneWorkflow(choice.value, this.options, dialogs);
        else await saveWorkflow(run, this.options, dialogs);
        await this.dynamicWorkflows.hydrate();
        this.renderDynamicWorkflow();
        return;
      }
      const result = await this.options.submitPrompt(`/dwf ${action.value} ${choice.value}`, {});
      await this.handleResult(result);
      await this.dynamicWorkflows.hydrate();
      this.renderDynamicWorkflow();
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
    }
  }

  private isBackgroundCoordinatorReasoning(event: StreamEvent): boolean {
    if (!event.messageId || !this.backgroundCoordinatorMessageIds.has(event.messageId)) return false;
    return event.kind === "reasoning_start"
      || event.kind === "reasoning_delta"
      || event.kind === "reasoning_end"
      || event.part?.type === "thought"
      || event.field === "reasoning";
  }

  private suppressBackgroundCoordinatorMessage(messageId: string | undefined): void {
    if (!messageId) return;
    this.backgroundCoordinatorMessageIds.add(messageId);
    let changed = false;
    for (const [partId, thinking] of [...this.thinkingParts]) {
      if (this.protocolPartMessages.get(partId) !== messageId) continue;
      this.thinkingParts.delete(partId);
      this.protocolPartKinds.delete(partId);
      this.protocolPartMessages.delete(partId);
      changed = this.transcript.removeBlock(partId) || changed;
      if (this.currentThinking === thinking) {
        this.currentThinking = undefined;
        this.currentThinkingPartId = undefined;
      }
    }
    if (changed) this.ui.requestRender();
  }

  private suppressBackgroundToolTranscript(event: StreamEvent): void {
    const part = event.part?.type === "tool" ? event.part : undefined;
    const toolId = event.toolCallId ?? part?.toolCallId ?? part?.partId;
    let tool = toolId ? this.toolViews.get(toolId) : undefined;
    const visited = new Set<string>();
    while (tool?.parentToolCallId && !visited.has(tool.id)) {
      visited.add(tool.id);
      tool = this.toolViews.get(tool.parentToolCallId) ?? tool;
      if (visited.has(tool.id)) break;
    }
    if (tool && this.transcript.removeBlock(tool.blockId)) this.ui.requestRender();
  }

  private applyBackgroundTaskEvent(event: StreamEvent): void {
    const taskId = event.taskId ?? event.agentId ?? event.progress?.agentId;
    const startsTask = event.type === "background_task_started"
      || event.type === "background_task_updated"
      || event.type === "subagent_spawned";
    if (this.turnStartedAt !== undefined) {
      const wasOwned = this.turnWork.ownsTask(taskId);
      const remainsActive = this.turnWork.handle(event);
      if (startsTask && !wasOwned && this.turnWork.ownsTask(taskId)) this.turnHadWorkActivity = true;
      if (!remainsActive) this.settleTurnTiming();
    }
    const update = this.backgroundTaskEvents.handle(event);
    if (update.changed) {
      this.scheduleRuntimeRefresh(0);
      this.updateRuntimeActivity();
    }
    for (const notice of update.notices) {
      this.addSystemEvent({
        tone: notice.tone,
        title: notice.title,
        summary: notice.summary,
        detail: notice.detail
      });
      void this.notifications.notify(notice.notification, notice.detail ?? `${notice.title} · ${notice.summary}`);
    }
    if (update.handoffSettled) {
      this.renderSettledHandoffResponse(update.settledTurnId);
      this.drainInputAfterBackgroundHandoff();
    }
    if (update.changed || update.notices.length > 0) this.requestStreamRender();
  }

  /**
   * Turns that a background task handed off to are task-scoped out of the
   * main transcript while they run, so without this the response to a
   * completed task is only reachable from /tasks and the assistant appears to
   * stay silent after "Background task completed".
   */
  private renderSettledHandoffResponse(turnId: string | undefined): void {
    if (!turnId) return;
    const text = this.backgroundTaskEvents.takeHandoffText(turnId);
    if (text && text.trim()) this.addAssistantMessage(text);
  }

  private drainInputAfterBackgroundHandoff(): void {
    if (this.backgroundDrainScheduled) return;
    this.backgroundDrainScheduled = true;
    queueMicrotask(() => {
      this.backgroundDrainScheduled = false;
      if (this.stopped
        || this.activeSubmissions > 0
        || this.backgroundHandoffInterruptInFlight
        || this.backgroundTaskEvents.hasActiveHandoffs()
        || !this.inputQueue.autoSend) return;
      const next = this.inputQueue.takeNextFollowUp();
      if (next) void this.submit(next.input, next);
    });
  }

  private interruptBackgroundHandoffForInput(): void {
    if (this.backgroundHandoffInterruptInFlight) return;
    if (!this.options.interruptTurn) {
      this.addNotice("The background result turn cannot be interrupted in this runtime.", "warning");
      return;
    }

    this.backgroundHandoffInterruptInFlight = true;
    this.updateActivity("interrupting background result processing…");
    void this.options.interruptTurn({
      pendingInputIds: [],
      reason: "User input preempted background result processing.",
      reservationId: `background_handoff_${crypto.randomUUID()}`,
      waitForIdle: true
    }).then((outcome) => {
      const kind = isRecord(outcome) ? asString(outcome.kind) : undefined;
      if (kind !== "stopped" && kind !== "idle") {
        throw new Error(`Runtime returned ${kind ?? "an unsupported response"}.`);
      }
      const settled = this.backgroundTaskEvents.settleActiveHandoffs();
      this.inputQueue.resetAutoSend();
      if (settled > 0) {
        this.addNotice("Background result processing was interrupted; starting your queued input.", "muted");
      }
    }).catch((error) => {
      const detail = error instanceof Error ? error.message : String(error);
      this.addNotice(`Unable to interrupt background result processing: ${detail}`, "error");
    }).finally(() => {
      this.backgroundHandoffInterruptInFlight = false;
      this.updateActivity(undefined);
      this.drainInputAfterBackgroundHandoff();
    });
  }

  private handleProtocolPartEvent(event: StreamEvent): boolean {
    if ((event.type === "part.started" || event.type === "part.upserted") && event.part) {
      this.upsertProtocolPart(event.part);
      return true;
    }
    if (event.type === "part.delta" && event.partId && event.delta !== undefined) {
      this.applyProtocolPartDelta(event.partId, event.field, event.delta, event.messageId);
      return true;
    }
    if (event.type === "part.removed" && event.partId) {
      this.removeProtocolPart(event.partId);
      return true;
    }
    if (event.type === "message.removed" && event.messageId) {
      this.removeProtocolMessage(event.messageId);
      return true;
    }
    return false;
  }

  private upsertProtocolPart(part: RestoredPart): void {
    if (part.partId) {
      this.protocolPartKinds.set(part.partId, part.type);
      if (part.messageId) this.protocolPartMessages.set(part.partId, part.messageId);
    }

    if (part.type === "text") {
      if (part.partId) {
        this.recordAssistantText(this.assistantStream.upsert(part.text, part.partId, part.messageId));
      } else if (part.text) {
        this.addAssistantMessage(part.text);
      }
      return;
    }

    if (part.type === "thought") {
      if (!part.partId || !this.shouldShowCurrentTurnReasoning(part.partId, part.messageId)) return;
      let view = this.thinkingParts.get(part.partId);
      if (!view) {
        view = new ThinkingView(this.theme);
        this.thinkingParts.set(part.partId, view);
        this.transcript.addBlock(view, {
          id: part.partId,
          kind: "thinking",
          messageId: part.messageId
        });
      }
      view.setText(part.text);
      this.currentThinking = view;
      this.currentThinkingPartId = part.partId;
      this.currentToolGroup = undefined;
      return;
    }

    if (part.type === "tool") {
      const toolId = part.toolCallId ?? part.partId;
      if (!toolId) return;
      const tool = this.ensureToolView(toolId, part.toolName, part.partId, part.messageId);
      if (part.input !== undefined) {
        tool.input = part.input;
        tool.inputText.clear();
      }
      const result = part.resultDisplay !== undefined
        ? { output: part.output, display: part.resultDisplay }
        : part.output;
      if (part.output !== undefined || part.resultDisplay !== undefined) tool.outputText = undefined;
      this.updateToolView(tool, isToolCancellation(part.error ?? result)
        ? "cancelled"
        : restoredToolState(part.status), result, part.error, {
        parentToolCallId: part.parentToolCallId,
        childToolCallId: part.childToolCallId,
        agentId: part.agentId,
        agentType: part.agentType,
        childSessionId: part.childSessionId
      });
      if (part.partId) this.protocolPartTools.set(part.partId, tool.id);
      return;
    }

    if (!part.partId || !isVisibleProtocolPart(part)) return;
    const existing = this.protocolPartViews.get(part.partId);
    if (existing) {
      existing.update(part);
      if (part.messageId) this.transcript.associateBlockWithMessage(part.partId, part.messageId);
    } else {
      const view = new ProtocolPartView(this.theme, part);
      this.protocolPartViews.set(part.partId, view);
      this.transcript.addBlock(view, {
        id: part.partId,
        kind: part.type,
        messageId: part.messageId
      });
    }
    this.currentToolGroup = undefined;
  }

  private applyProtocolPartDelta(
    partId: string,
    field: StreamEvent["field"],
    delta: string,
    messageId?: string
  ): void {
    const kind = this.protocolPartKinds.get(partId);
    if (messageId) this.protocolPartMessages.set(partId, messageId);
    if (field === "text" || (!field && kind === "text")) {
      this.recordAssistantText(this.assistantStream.append(delta, partId, messageId));
      return;
    }
    if (field === "reasoning" || (!field && kind === "thought")) {
      this.appendThinking(delta, partId, messageId);
      return;
    }
    if (field !== "input" && field !== "output") return;
    const toolId = this.protocolPartTools.get(partId);
    const tool = toolId ? this.toolViews.get(toolId) : undefined;
    if (!tool) return;
    if (field === "input") {
      tool.inputText.append(delta);
      this.updateToolView(tool, tool.state === "queued" ? "queued" : "preparing");
    } else {
      if (!tool.outputText) {
        tool.outputText = new BoundedToolText(
          typeof tool.result === "string" ? tool.result : ""
        );
        if (typeof tool.result === "string") tool.result = undefined;
      }
      tool.outputText.append(delta);
      this.updateToolView(tool, "running");
    }
  }

  private removeProtocolPart(partId: string): void {
    this.assistantStream.removePart(partId);
    const thinking = this.thinkingParts.get(partId);
    if (thinking) {
      this.thinkingParts.delete(partId);
      if (this.currentThinking === thinking) {
        this.currentThinking = undefined;
        this.currentThinkingPartId = undefined;
      }
    }
    this.protocolPartViews.delete(partId);

    const toolId = this.protocolPartTools.get(partId);
    const tool = toolId ? this.toolViews.get(toolId) : undefined;
    if (tool) {
      this.promoteToolChildren(tool);
      this.detachToolFromLocation(tool);
      this.toolViews.delete(tool.id);
      this.pendingToolParents.delete(tool.id);
      for (const [childId, parentId] of [...this.pendingToolParents]) {
        if (parentId === tool.id) this.pendingToolParents.delete(childId);
      }
    } else {
      this.transcript.removeBlock(partId);
    }

    this.protocolPartKinds.delete(partId);
    this.protocolPartMessages.delete(partId);
    this.protocolPartTools.delete(partId);
  }

  private removeProtocolMessage(messageId: string): void {
    const partIds = Array.from(this.protocolPartMessages.entries())
      .filter(([, candidate]) => candidate === messageId)
      .map(([partId]) => partId);
    for (const partId of partIds) this.removeProtocolPart(partId);
    this.transcript.removeMessage(messageId);
  }

  private beginTurn(prompt?: string): void {
    this.completeThinking();
    this.resetTurnReasoningVisibility();
    this.presentationRegistry.beginTurn();
    this.modelStatusBlockId = `${modelStatusBlockIdPrefix}_${this.turnEpoch}`;
    this.modelFailure = undefined;
    this.turnFailure = undefined;
    this.currentThinking = undefined;
    this.currentThinkingPartId = undefined;
    this.currentToolGroup = undefined;
    this.currentToolGroupBlockId = undefined;
    this.currentToolGroupMessageId = undefined;
    this.assistantStream.beginTurn();
    this.turnAssistantText = "";
    this.inputQueue.resetAutoSend();
    this.pendingTurnNotification = undefined;
    this.pendingTurnNotificationDetail = "";
    this.currentToolGroup = undefined;
    this.turnDiffs.beginTurn(prompt);
    this.turnStartedAt = performance.now();
    this.turnElapsedMilliseconds = 0;
    this.turnTimingVisible = true;
    this.turnHadWorkActivity = false;
    this.turnWork.begin();
    if (this.turnTimer) clearInterval(this.turnTimer);
    this.turnTimer = setInterval(
      () => this.updateTurnStatus(),
      TURN_TIMER_FRAME_DURATION_MS
    );
    this.turnTimer.unref?.();
    this.rescheduleRuntimePoll();
    this.updateTurnStatus();
  }

  private clearTranscriptProjection(): void {
    this.transcript.clear();
    this.resetSessionPresentation();
    this.assistantStream.clear();
    this.currentThinking = undefined;
    this.currentThinkingPartId = undefined;
    this.resetTurnReasoningVisibility();
    this.backgroundCoordinatorMessageIds.clear();
    this.presentationRegistry.clear();
    this.turnDiffs.clear();
    this.currentToolGroup = undefined;
    this.currentToolGroupBlockId = undefined;
    this.currentToolGroupMessageId = undefined;
  }

  private appendThinking(delta: string, partId?: string, messageId?: string): void {
    if (!this.shouldShowCurrentTurnReasoning(partId, messageId)) return;
    if (delta.trim()) this.enterSessionRail();
    if (partId) {
      let view = this.thinkingParts.get(partId);
      if (!view) {
        view = new ThinkingView(this.theme);
        this.thinkingParts.set(partId, view);
        this.protocolPartKinds.set(partId, "thought");
        if (messageId) this.protocolPartMessages.set(partId, messageId);
        this.transcript.addBlock(view, { id: partId, kind: "thinking", messageId });
      }
      this.currentThinking = view;
      this.currentThinkingPartId = partId;
    } else if (!this.currentThinking || this.currentThinkingPartId) {
      this.currentThinking = new ThinkingView(this.theme);
      this.currentThinkingPartId = undefined;
      this.transcript.addBlock(this.currentThinking, { kind: "thinking", messageId });
    }
    this.currentThinking.append(delta);
  }

  private settleThinking(partId?: string): ThinkingView | undefined {
    const thinking = partId ? this.thinkingParts.get(partId) : this.currentThinking;
    if (!thinking) return undefined;
    thinking.complete();
    return thinking;
  }

  private completeThinking(partId?: string): void {
    const thinking = this.settleThinking(partId);
    if (!thinking) return;
    if (this.currentThinking === thinking) {
      this.currentThinking = undefined;
      this.currentThinkingPartId = undefined;
    }
  }

  private addUserMessage(text: string, attachmentCount = 0, messageId?: string): void {
    const safeText = sanitizeTerminalText(text, { preserveSgr: false });
    this.enterSessionRail();
    const suffix = attachmentCount > 0 ? `  [${attachmentCount} image${attachmentCount === 1 ? "" : "s"}]` : "";
    this.currentToolGroup = undefined;
    this.transcript.addBlock(
      new Text(`${this.theme.accent("›")} ${safeText}${this.theme.muted(suffix)}`, 1, 0),
      { kind: "user", messageId, searchText: safeText }
    );
    this.ui.requestRender();
  }

  private addAssistantMessage(text: string, partId?: string, messageId?: string): void {
    this.enterSessionRail();
    this.currentToolGroup = undefined;
    this.transcript.addBlock(new RichMarkdown(text, 1, this.theme), {
      id: partId,
      kind: "assistant",
      messageId
    });
    this.recordAssistantText(text);
    this.ui.requestRender();
  }

  private recordAssistantText(text: string): void {
    this.lastAssistantText = text;
    if (this.turnStartedAt !== undefined) this.turnAssistantText = text;
  }

  private addNotice(
    text: string,
    style: "warning" | "error" | "muted",
    partId?: string,
    messageId?: string
  ): void {
    const safeText = sanitizeTerminalText(text, { preserveSgr: false });
    this.currentToolGroup = undefined;
    this.transcript.addBlock(new Text(this.theme[style](safeText), 1, 0), {
      id: partId,
      kind: "notice",
      messageId,
      searchText: safeText
    });
    this.ui.requestRender();
  }

  private addSystemEvent(event: SystemEventData, blockId?: string): void {
    this.currentToolGroup = undefined;
    this.transcript.addBlock(new SystemEventView(this.theme, event), {
      id: blockId,
      kind: "system-event"
    });
    this.ui.requestRender();
  }

  /**
   * The model status row reports the current attempt (stalled, failed, retrying).
   * A completed request proves the connection is back, so the row must not outlive it.
   */
  private clearModelStatus(): void {
    this.modelFailure = undefined;
    if (!this.modelStatusBlockId || !this.transcript.removeBlock(this.modelStatusBlockId)) return;
    this.ui.requestRender();
  }

  private addUpdateAvailable(currentVersion: string, latestVersion: string): void {
    this.transcript.addBlock(new UpdateAvailableView(this.theme, currentVersion, latestVersion), {
      id: updateAvailableBlockId,
      kind: "update",
      searchText: `Update available: ${currentVersion} -> ${latestVersion}\n${updateCommand}`
    });
    this.ui.requestRender();
  }

  private startUpdateRefresh(updateCheck: StartupUpdateCheck | undefined): void {
    if (!updateCheck?.refreshRequired || !this.distributionVersion) return;
    const currentVersion = this.distributionVersion;
    const controller = new AbortController();
    this.updateCheckAbortController = controller;
    void refreshUpdateCache({
      cachePath: updateCheck.cachePath,
      currentVersion,
      signal: controller.signal
    }).then((latestVersion) => {
      const availableVersion = availableUpdateVersion(currentVersion, latestVersion);
      if (availableVersion) {
        this.addUpdateAvailable(currentVersion, availableVersion);
      } else if (updateCheck.availableVersion && this.transcript.removeBlock(updateAvailableBlockId)) {
        this.ui.requestRender();
      }
    }).catch(() => {
      // Update discovery is optional and must never interrupt the TUI.
    }).finally(() => {
      if (this.updateCheckAbortController === controller) this.updateCheckAbortController = undefined;
    });
  }

  private ensureToolView(
    toolCallId?: string,
    toolName?: string,
    partId?: string,
    messageId?: string
  ): ToolViewState {
    this.enterSessionRail();
    const anonymous = !toolCallId
      ? Array.from(this.toolViews.values()).findLast((tool) => tool.name === (toolName ?? "tool") && !tool.view.isTerminal())
      : undefined;
    if (anonymous) {
      if (partId) {
        anonymous.partId = partId;
        this.protocolPartTools.set(partId, anonymous.id);
        this.protocolPartKinds.set(partId, "tool");
        if (messageId) this.protocolPartMessages.set(partId, messageId);
      }
      if (messageId) {
        anonymous.messageId = messageId;
        this.transcript.associateBlockWithMessage(anonymous.blockId, messageId);
      }
      return anonymous;
    }
    const id = toolCallId ?? partId ?? `${toolName ?? "tool"}-${this.toolViews.size}`;
    const existing = this.toolViews.get(id);
    if (existing) {
      if (toolName) existing.name = toolName;
      if (partId) {
        existing.partId = partId;
        this.protocolPartTools.set(partId, existing.id);
        this.protocolPartKinds.set(partId, "tool");
      }
      if (messageId) {
        existing.messageId = messageId;
        this.transcript.associateBlockWithMessage(existing.blockId, messageId);
      }
      this.attachPendingToolRelationships(existing);
      return existing;
    }
    const view = new ToolExecutionView(this.theme, {
      name: toolName ?? "tool",
      state: "preparing"
    });
    view.setCompact(this.toolCallStyle !== "regular");
    view.setUltraCompact(this.toolCallStyle === "ultra");
    const tree = new ToolTreeView(this.theme, view);
    let blockId: string;
    let group: ToolGroupView | undefined;
    if (this.toolCallStyle !== "ultra" && isGroupedInformationTool(toolName ?? "tool")) {
      if (!this.currentToolGroup || (messageId && this.currentToolGroupMessageId !== messageId)) {
        this.currentToolGroup = new ToolGroupView(this.theme);
        this.currentToolGroupMessageId = messageId;
        this.currentToolGroupBlockId = this.transcript.addBlock(this.currentToolGroup, {
          kind: "tool-group",
          messageId
        });
      }
      group = this.currentToolGroup;
      blockId = this.currentToolGroupBlockId!;
      group.addTool(view);
    } else {
      this.currentToolGroup = undefined;
      this.currentToolGroupBlockId = undefined;
      this.currentToolGroupMessageId = undefined;
      blockId = this.transcript.addBlock(tree, {
        id: partId ?? id,
        kind: "tool",
        messageId
      });
    }
    const tool: ToolViewState = {
      id,
      blockId,
      name: toolName ?? "tool",
      view,
      tree,
      group,
      nested: false,
      messageId,
      partId,
      inputText: new BoundedToolText(),
      state: "preparing"
    };
    this.toolViews.set(id, tool);
    if (partId) {
      this.protocolPartTools.set(partId, id);
      this.protocolPartKinds.set(partId, "tool");
      if (messageId) this.protocolPartMessages.set(partId, messageId);
    }
    this.attachPendingToolRelationships(tool);
    const pendingProgress = this.pendingToolProgress.get(tool.id);
    if (pendingProgress) {
      this.pendingToolProgress.delete(tool.id);
      this.updateToolView(tool, tool.state, undefined, undefined, pendingProgress);
    }
    return tool;
  }

  private updateToolView(
    tool: ToolViewState,
    state: string,
    result?: unknown,
    error?: unknown,
    progress?: ToolProgressData
  ): void {
    tool.state = state;
    if (result !== undefined) {
      tool.result = result;
      tool.outputText = undefined;
    }
    if (error !== undefined) tool.error = error;
    if (progress) tool.progress = { ...tool.progress, ...progress };
    if (progress?.parentToolCallId) this.setToolParent(tool, progress.parentToolCallId);
    if (progress?.childToolCallId) {
      const child = this.toolViews.get(progress.childToolCallId);
      if (child) this.setToolParent(child, tool.id);
      else this.pendingToolParents.set(progress.childToolCallId, tool.id);
    }
    const terminal = isTerminalToolState(state);
    const visibleResult = tool.outputText ?? tool.result;
    const succeeded = toolSucceeded(visibleResult);
    const retained = compactTerminalToolOptions({
      name: tool.name,
      state,
      input: tool.input,
      inputText: tool.inputText,
      result: visibleResult,
      error: tool.error,
      progress: tool.progress,
      diffs: tool.diffs,
      retainedPayloadTruncated: tool.retainedPayloadTruncated,
      ...(terminal ? {} : { previewRows: () => this.activeToolPreviewRows() })
    });
    if (terminal) {
      tool.input = retained.input;
      tool.inputText.replace(toolTextValue(retained.inputText) ?? "");
      tool.result = retained.result;
      tool.outputText = undefined;
      tool.error = retained.error;
      tool.progress = retained.progress;
      tool.diffs = retained.diffs;
      tool.retainedPayloadTruncated = retained.retainedPayloadTruncated;
    }
    tool.view.update(retained);
    if (["complete", "completed", "success"].includes(state.toLowerCase()) && succeeded) {
      this.turnDiffs.upsertTool(tool.id, retained.diffs ?? []);
    }
  }

  private activeToolPreviewRows(): number | undefined {
    if (isViewportTUI(this.ui)) return undefined;
    const rows = this.ui.terminal?.rows;
    if (!Number.isFinite(rows) || (rows ?? 0) <= 0) return undefined;
    const width = this.ui.terminal.columns;
    const chromeRows = this.composerHost.render(width).length
      + this.runtimeActivity.render(width).length
      + this.choiceHost.render(width).length;
    const activeCount = Math.max(1, [...this.toolViews.values()]
      .filter((view) => !isTerminalToolState(view.state)).length);
    return Math.max(1, Math.floor(((rows as number) - chromeRows) / activeCount) - 1);
  }

  private attachPendingToolRelationships(tool: ToolViewState): void {
    const parentId = this.pendingToolParents.get(tool.id) ?? tool.parentToolCallId;
    if (parentId) this.setToolParent(tool, parentId);
    for (const [childId, candidateParentId] of [...this.pendingToolParents]) {
      if (candidateParentId !== tool.id) continue;
      const child = this.toolViews.get(childId);
      if (child) this.setToolParent(child, tool.id);
    }
  }

  private handleSubagentLifecycle(event: StreamEvent): boolean {
    if (event.type !== "subagent_spawned" && event.type !== "subagent_stopped") return false;
    const parentId = event.progress?.parentToolCallId;
    if (!parentId) return true;
    const progress = event.progress ?? {};
    const parent = this.toolViews.get(parentId);
    if (!parent) {
      this.pendingToolProgress.set(parentId, { ...this.pendingToolProgress.get(parentId), ...progress });
      return true;
    }
    this.updateToolView(parent, parent.state, undefined, undefined, progress);
    return true;
  }

  private setToolParent(tool: ToolViewState, parentToolCallId: string): void {
    if (!parentToolCallId || parentToolCallId === tool.id) return;
    const parent = this.toolViews.get(parentToolCallId);
    if (!parent) {
      this.pendingToolParents.set(tool.id, parentToolCallId);
      return;
    }
    if (this.toolRelationshipWouldCycle(tool.id, parent)) {
      this.pendingToolParents.delete(tool.id);
      return;
    }
    if (tool.nested && tool.parentToolCallId === parent.id
      && parent.tree.getChildren().includes(tool.tree)) {
      this.pendingToolParents.delete(tool.id);
      return;
    }

    this.detachToolFromLocation(tool);
    parent.tree.addChild(tool.tree);
    tool.parentToolCallId = parent.id;
    tool.nested = true;
    tool.group = undefined;
    this.pendingToolParents.delete(tool.id);
  }

  private toolRelationshipWouldCycle(childId: string, parent: ToolViewState): boolean {
    let current: ToolViewState | undefined = parent;
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      if (current.id === childId) return true;
      visited.add(current.id);
      current = current.parentToolCallId ? this.toolViews.get(current.parentToolCallId) : undefined;
    }
    return false;
  }

  private detachToolFromLocation(tool: ToolViewState): void {
    if (tool.nested && tool.parentToolCallId) {
      this.toolViews.get(tool.parentToolCallId)?.tree.removeChild(tool.tree);
      tool.nested = false;
      tool.parentToolCallId = undefined;
      return;
    }
    if (tool.group) {
      tool.group.removeTool(tool.view);
      if (tool.group.size === 0) {
        this.transcript.removeBlock(tool.blockId);
        if (this.currentToolGroup === tool.group) this.currentToolGroup = undefined;
      }
      tool.group = undefined;
      return;
    }
    this.transcript.removeBlock(tool.blockId);
  }

  private attachToolAtRoot(tool: ToolViewState): void {
    tool.parentToolCallId = undefined;
    tool.nested = false;
    tool.group = undefined;
    tool.blockId = this.transcript.addBlock(tool.tree, {
      id: tool.partId ?? tool.id,
      kind: "tool",
      messageId: tool.messageId
    });
  }

  private promoteToolChildren(tool: ToolViewState): void {
    for (const childTree of [...tool.tree.getChildren()]) {
      const child = Array.from(this.toolViews.values()).find((candidate) => candidate.tree === childTree);
      if (!child) continue;
      tool.tree.removeChild(childTree);
      child.parentToolCallId = undefined;
      child.nested = false;
      this.attachToolAtRoot(child);
    }
  }

  private finalizeUnresolvedTools(state: string, error?: unknown): void {
    for (const tool of this.toolViews.values()) {
      if (!tool.view.isTerminal()) this.updateToolView(tool, state, undefined, error);
    }
  }

  private handleTranscriptSearch(argument: string): void {
    this.prepareTranscriptViewport();
    const normalized = argument.toLowerCase();
    let status;
    if (normalized === "clear" || normalized === "close") {
      this.transcript.clearSearch();
    } else if (normalized === "next") {
      status = this.transcript.nextSearchMatch(1);
    } else if (normalized === "prev" || normalized === "previous") {
      status = this.transcript.nextSearchMatch(-1);
    } else if (argument) {
      status = this.transcript.searchFor(argument);
    } else {
      this.addNotice("Usage: /search <text>|next|prev|clear", "muted");
      return;
    }
    this.updateMetadata();
    this.ui.requestRender(true);
    if (status?.total === 0) this.updateActivity(`no matches for ${JSON.stringify(status.query)}`);
    else this.updateActivity(undefined);
  }

  private handleTranscriptNavigation(argument: string): void {
    this.prepareTranscriptViewport();
    const command = argument.toLowerCase();
    if (!command || command === "latest") this.transcript.selectLatest();
    else if (command === "next") this.transcript.moveCursor(1);
    else if (command === "prev" || command === "previous") this.transcript.moveCursor(-1);
    else if (command === "close" || command === "clear") this.transcript.clearCursor();
    else {
      this.addNotice("Usage: /transcript next|prev|latest|close", "muted");
      return;
    }
    this.updateMetadata();
    this.ui.requestRender(true);
  }

  private prepareTranscriptViewport(): void {
    this.transcript.setNavigationViewportRows(Math.max(4, this.ui.terminal.rows - 10));
  }

  private restoreTranscript(messages: RestoredMessage[]): void {
    this.resetTurnReasoningVisibility();
    let firstUserMessageText: string | undefined;
    let lastAssistantModel: string | undefined;
    for (const message of messages) {
      this.currentToolGroup = undefined;
      this.currentToolGroupBlockId = undefined;
      this.currentToolGroupMessageId = undefined;
      this.assistantStream.breakSegment();
      if (message.role === "user") {
        this.resetTurnReasoningVisibility();
        const text = message.parts.map((part) => part.type === "text" || part.type === "file" ? part.text : "")
          .filter(Boolean)
          .join("\n");
        if (text) {
          if (!firstUserMessageText) firstUserMessageText = text;
          this.addUserMessage(text, 0, message.messageId);
        }
        continue;
      }
      if (message.role === "assistant" && message.model) lastAssistantModel = message.model;
      const hiddenToolIds = message.role === "assistant"
        ? backgroundToolPartIds(message.parts)
        : new Set<string>();
      const coordinatesBackgroundAgents = message.parts.some(backgroundAgentPart);
      for (const part of message.parts) {
        if (coordinatesBackgroundAgents && part.type === "thought") continue;
        if (part.type === "tool") {
          const toolId = part.toolCallId ?? part.partId;
          if (backgroundAgentPart(part) || Boolean(toolId && hiddenToolIds.has(toolId))) continue;
        }
        this.restorePart(part, message.role, message.messageId);
      }
    }
    if (firstUserMessageText && !this.sessionTitleEmitted) {
      const sessionTitle = sessionTitleFromFirstMessage(firstUserMessageText);
      if (sessionTitle !== null) {
        this.sessionTerminalTitle = sessionTitle;
        this.sessionTitleEmitted = true;
        this.refreshSessionTerminalTitle();
      }
    }
    this.currentToolGroup = undefined;
    this.currentToolGroupBlockId = undefined;
    this.currentToolGroupMessageId = undefined;
    this.assistantStream.breakSegment();
    for (const taskId of deliveredBackgroundTaskIds(messages)) this.notifiedBackgroundTaskIds.add(taskId);
    this.transcriptNotificationsReady = true;
    if (lastAssistantModel) this.model = lastAssistantModel;
  }

  private restorePart(part: RestoredPart, role: "assistant" | "system", fallbackMessageId?: string): void {
    const messageId = part.messageId ?? fallbackMessageId;
    const identifiedPart = messageId && !part.messageId ? { ...part, messageId } as RestoredPart : part;
    if (part.type === "text") {
      if (role === "assistant") {
        if (part.partId) {
          this.upsertProtocolPart(identifiedPart);
          this.assistantStream.breakSegment();
        } else {
          this.addAssistantMessage(part.text, undefined, messageId);
        }
      } else {
        this.addNotice(part.text, "muted", part.partId, messageId);
      }
      return;
    }
    if (part.type === "thought") {
      if (!this.shouldShowCurrentTurnReasoning(part.partId, messageId)) return;
      if (part.partId) {
        this.upsertProtocolPart(identifiedPart);
        this.completeThinking(part.partId);
      } else {
        const thinking = new ThinkingView(this.theme);
        thinking.setText(part.text);
        thinking.complete();
        this.transcript.addBlock(thinking, { kind: "thinking", messageId });
      }
      return;
    }
    if (part.type === "tool") {
      this.upsertProtocolPart(identifiedPart);
      return;
    }
    if (part.partId && isVisibleProtocolPart(part)) {
      this.upsertProtocolPart(identifiedPart);
      return;
    }
    if (part.type === "step-start" || part.type === "step-finish" || part.type === "snapshot" || part.type === "patch") {
      return;
    }
    const style = part.type === "retry" ? "warning" : "muted";
    this.addNotice(part.text, style, part.partId, messageId);
  }

  private queueCurrentEditorInput(): void {
    const input = this.editor.getText().trim();
    if (!input) return;
    if (this.pendingAttachments.length > 0) {
      this.addNotice("Send or remove pending images before queueing a text draft.", "warning");
      return;
    }
    this.editor.setText("");
    this.inputQueue.queueFollowUp(protectSubmission(input));
  }

  private async manageInputQueue(): Promise<void> {
    const wasPaused = this.inputQueue.paused;
    this.inputQueue.paused = true;
    try {
      while (true) {
        const entries = this.inputQueue.entries();
        if (!entries.length) { this.addNotice("No queued inputs.", "muted"); return; }
        const selected = await this.showChoice({
          title: "Queued inputs", prompt: "Select a draft. Sending pauses while this panel is open.",
          items: entries.map((entry) => ({ value: String(entry.id), label: entry.displayInput,
            description: entry.editable ? "Editable draft" : "Accepted by runtime · cannot edit here" }))
        });
        if (!selected) return;
        const entry = entries.find((entry) => String(entry.id) === selected.value);
        if (!entry?.editable) { this.addNotice("This input is already owned by the runtime.", "warning"); continue; }
        const action = await this.showChoice({
          title: "Queued draft", prompt: "Choose an action.", items: [
            { value: "edit", label: "Move to editor" },
            { value: "up", label: "Move earlier" },
            { value: "down", label: "Move later" },
            { value: "delete", label: "Delete draft" },
            { value: "back", label: "Back" }
          ]
        });
        if (!action || action.value === "back") continue;
        if (action.value === "edit" && (this.editor.getText().trim() || this.pendingAttachments.length > 0)) {
          this.addNotice("Save or clear the current draft before editing a queued input.", "warning");
          return;
        }
        if (action.value === "up" || action.value === "down") {
          if (!this.inputQueue.move(entry.id, action.value === "up" ? -1 : 1)) this.addNotice("The draft cannot move further in that direction.", "muted");
        } else {
          const removed = this.inputQueue.remove(entry.id);
          if (!removed) { this.addNotice("The queued input changed. Select it again.", "warning"); continue; }
          if (action.value === "edit") {
            this.editor.setText(removed.input);
            this.focusEditor();
            return;
          }
        }
      }
    } finally {
      this.inputQueue.paused = wasPaused;
      this.drainInputAfterBackgroundHandoff();
    }
  }

  private async editOrRetryMessage(retry: boolean): Promise<void> {
    if (this.activeSubmissions > 0 || this.backgroundTaskEvents.hasActiveHandoffs()) {
      this.addNotice("Wait for the active turn before changing conversation history.", "warning");
      return;
    }
    if (this.editor.getText().trim() || this.pendingAttachments.length > 0) {
      this.addNotice("Save or clear the current draft before changing conversation history.", "warning");
      return;
    }
    if (!this.options.loadSessionTranscript) {
      this.addNotice("Message history is unavailable in this runtime.", "warning");
      return;
    }
    try {
      const targets = rewindTargets(await this.options.loadSessionTranscript());
      if (!targets.length) { this.addNotice("No earlier questions to select.", "muted"); return; }
      const selected = await this.showChoice({
        title: retry ? "Retry a question" : "Edit an earlier question",
        prompt: "Select the question to return to.",
        items: targets.map((target) => ({ value: target.messageId, label: rewindTargetLabel(target.text) }))
      });
      const target = targets.find((target) => target.messageId === selected?.value);
      if (!target) return;
      const confirmation = await this.showChoice({
        title: retry ? "Retry this question?" : "Edit this question?",
        prompt: "Later conversation turns will be removed. Workspace files stay as they are. "
          + (retry ? "Only question text will be sent again; original images are not included."
            : "Only question text is restored; reattach any images before sending."),
        items: [{ value: "cancel", label: "Cancel" }, { value: "confirm", label: retry ? "Rewind and send again" : "Rewind and move to editor" }]
      });
      if (confirmation?.value !== "confirm") return;
      if (this.activeSubmissions > 0 || this.backgroundTaskEvents.hasActiveHandoffs()) {
        this.addNotice("The conversation became active. Wait for it to finish and select the question again.", "warning");
        return;
      }
      await this.applyConversationRewind(target, "conversation");
      if (retry) { this.editor.setText(""); await this.submit(target.text); }
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
    }
  }

  private editLatestQueuedFollowUp(): void {
    if (this.pendingAttachments.length > 0) {
      this.addNotice("Send or remove pending images before restoring a queued draft.", "warning");
      return;
    }
    const submission = this.inputQueue.editLatestFollowUp();
    if (!submission) return;
    this.editor.setText(submission.input);
    this.focusEditor();
  }

  private async attachClipboardImage(): Promise<void> {
    if (!this.options.readClipboardImage) {
      this.addNotice("Clipboard image support is unavailable in this runtime.", "warning");
      return;
    }
    if (this.activeSubmissions > 0) {
      this.addNotice("Wait for the active turn before attaching an image.", "warning");
      return;
    }
    this.updateActivity("reading clipboard…");
    try {
      const attachment = clipboardImageAttachment(await this.options.readClipboardImage());
      if (!attachment) {
        this.addNotice("No supported image found in the clipboard.", "warning");
        return;
      }
      this.pendingAttachments.push(attachment);
      this.syncAttachmentBar();
      this.addNotice(`${attachmentSummary([attachment])}.`, "muted");
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
    } finally {
      this.updateActivity(undefined);
    }
  }

  private async pasteClipboard(): Promise<void> {
    const readClipboardImage = this.options.readClipboardImage;
    const readClipboardText = this.options.readClipboardText;
    if (!readClipboardImage && !readClipboardText) {
      this.addNotice("Clipboard access is unavailable; use your terminal paste shortcut for text or /paste-image for images.", "warning");
      return;
    }

    this.updateActivity("reading clipboard…");
    let imageReadError: unknown;
    try {
      if (readClipboardImage) {
        try {
          const attachment = clipboardImageAttachment(await readClipboardImage());
          if (attachment) {
            if (this.activeSubmissions > 0) {
              this.addNotice("Wait for the active turn before attaching an image.", "warning");
              return;
            }
            this.pendingAttachments.push(attachment);
            this.syncAttachmentBar();
            this.addNotice(`${attachmentSummary([attachment])}.`, "muted");
            return;
          }
        } catch (error) {
          imageReadError = error;
        }
      }

      if (readClipboardText) {
        const text = await readClipboardText();
        if (text) {
          this.editor.insertTextAtCursor(text);
          this.ui.requestRender();
          return;
        }
      }

      if (imageReadError) throw imageReadError;
      this.addNotice("No supported clipboard content found. Text paste from the terminal is still available.", "warning");
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
    } finally {
      this.updateActivity(undefined);
    }
  }

  private canEnterAttachmentSelection(): boolean {
    if (this.pendingAttachments.length === 0
      || this.activeSubmissions > 0
      || this.turnAbortController
      || this.editor.isShowingAutocomplete()) return false;
    const cursor = this.editor.getCursor();
    return cursor.line === 0 && cursor.col === 0;
  }

  private enterAttachmentSelection(): boolean {
    if (this.pendingAttachments.length === 0) return false;
    if (this.activeSubmissions > 0 || this.turnAbortController) {
      this.addNotice("Wait for the active turn before managing attachments.", "warning");
      return false;
    }
    if (!this.attachmentBar.activate()) return false;
    this.ui.setFocus(this.attachmentBar);
    this.ui.requestRender();
    return true;
  }

  private leaveAttachmentSelection(): void {
    this.attachmentBar.deactivate();
    this.focusEditor();
    this.ui.requestRender();
  }

  private removePendingAttachment(index: number): void {
    if (index < 0 || index >= this.pendingAttachments.length) return;
    this.pendingAttachments.splice(index, 1);
    this.syncAttachmentBar();
  }

  private clearPendingAttachments(notify: boolean): void {
    this.pendingAttachments = [];
    this.syncAttachmentBar();
    if (notify) this.addNotice("Pending attachments cleared.", "muted");
  }

  private syncAttachmentBar(): void {
    const wasActive = this.attachmentBar.isActive();
    this.attachmentBar.setAttachments(this.pendingAttachments);
    if (wasActive && !this.attachmentBar.isActive()) this.focusEditor();
    this.ui.requestRender();
  }

  private requestPermission(requestValue: unknown, context?: unknown): Promise<unknown> {
    const signal = permissionRequestSignal(context) ?? this.turnAbortController?.signal;
    return this.permissionRequests.run(
      () => this.requestPermissionUnqueued(requestValue, signal)
    );
  }

  private async requestPermissionUnqueued(requestValue: unknown, signal?: AbortSignal): Promise<unknown> {
    // A hook may have settled this request while it waited in the queue.
    // Preserve any tool state the runtime already reported for it.
    if (signal?.aborted) return { decision: "deny", reason: "Permission request cancelled" };

    const request = isRecord(requestValue) ? requestValue : {};
    const toolName = asString(request.toolName) ?? "tool";
    const asksUserQuestion = isAskUserQuestionTool(toolName);
    const toolCallId = asString(request.toolCallId) ?? asString(request.toolUseId) ?? asString(request.callId);
    const tool = toolCallId
      ? this.toolViews.get(toolCallId)
      : Array.from(this.toolViews.values()).findLast((candidate) => candidate.name === toolName && !candidate.view.isTerminal());
    if (tool) this.updateToolView(tool, "waiting_permission");

    let response: unknown;
    if (asksUserQuestion) {
      response = await this.requestUserQuestions(request.input, signal);
    } else if (isExitPlanModeTool(toolName)) {
      response = await this.requestPlanApproval(request.input, signal);
    } else if (workflowAdjustableSettings(toolName, request.input)) {
      response = await requestWorkflowApproval(request, this.workflowDialogs(), this.permissionPreview(toolName, request.input), signal);
    } else {
      response = await this.requestToolPermission(request, toolName, signal);
    }

    // The runtime aborts a request's signal when another responder (a
    // PermissionRequest hook) settled it first. That decision is not this
    // dialog's to report: the runtime's own tool events update the view.
    const settledElsewhere = signal?.aborted === true && this.turnAbortController?.signal.aborted !== true;
    if (tool && !settledElsewhere) {
      const record = isRecord(response) ? response : undefined;
      const decision = asString(record?.decision)?.toLowerCase();
      const allowed = decision === "allow" || decision === "modify";
      if (asksUserQuestion && allowed && record?.modifiedInput !== undefined) {
        tool.input = record.modifiedInput;
        tool.inputText.clear();
      }
      this.updateToolView(tool, allowed ? "running" : decision === "deny" ? "rejected" : "cancelled");
    }
    return response;
  }

  private workflowDialogs(): WorkflowDialogs {
    const sessionId = this.options.getMainSessionId?.();
    return {
      choose: options => this.showChoice(options),
      prompt: options => this.showTextPrompt(options),
      notice: (message, tone) => this.addNotice(message, tone),
      models: async () => this.options.listModelOptions ? await this.options.listModelOptions() : this.modelOptions,
      isCurrent: () => sessionId === this.options.getMainSessionId?.()
    };
  }

  private async requestToolPermission(
    request: Record<string, unknown>,
    toolName: string,
    signal?: AbortSignal
  ): Promise<unknown> {
    const rawOptions = request.approvalMode !== "user-once" && Array.isArray(request.options) ? request.options : [];
    const items: ChoiceItem[] = rawOptions.flatMap((option, index) => {
      if (!isRecord(option)) return [];
      const response = isRecord(option.response) ? option.response : undefined;
      const value = asString(option.optionId) ?? asString(option.kind) ?? String(index);
      return [{
        value,
        label: asString(option.name) ?? asString(option.label) ?? value,
        description: asString(option.description),
        payload: response
      }];
    });
    if (items.length === 0) {
      items.push(...defaultPermissionChoices(toolName, request.input, request.approvalMode).map((choice) => ({
        value: choice.value,
        label: choice.label,
        description: choice.description,
        payload: choice.response
      })));
    }
    const selected = await this.showChoice({
      title: `Permission · ${toolName}`,
      prompt: asString(request.reason) ?? `${toolName} requests permission to continue.`,
      items,
      signal,
      numberShortcuts: true,
      content: this.permissionPreview(toolName, request.input, asString(request.riskLevel))
    });
    if (!selected) return { decision: "deny", reason: "Cancelled by user" };
    if (selected.value === "deny_feedback") {
      const reason = await this.showTextPrompt({
        title: `Deny · ${toolName}`,
        prompt: "Tell ZCode what should change before retrying.",
        signal
      });
      return { decision: "deny", reason: reason?.trim() || "Denied by user" };
    }
    return selected.payload ?? { decision: "deny", reason: "Denied by user" };
  }

  private async requestUserQuestions(input: unknown, signal?: AbortSignal): Promise<unknown> {
    const questions = parseUserQuestions(input);
    if (questions.length === 0) {
      return { decision: "deny", reason: "AskUserQuestion did not include any valid questions" };
    }

    const answers = await collectUserQuestionAnswers(
      questions,
      async (question, index, total, previousAnswer) => question.multiSelect
        ? await this.requestMultipleChoice(question, index, total, previousAnswer, signal)
        : await this.requestSingleChoice(question, index, total, previousAnswer, signal)
    );
    if (!answers) return { decision: "deny", reason: "AskUserQuestion was cancelled" };
    return {
      decision: "modify",
      modifiedInput: answeredQuestionInput(input, answers),
      reason: "Questions answered interactively"
    };
  }

  private async requestSingleChoice(
    question: UserQuestion,
    index: number,
    total: number,
    previousAnswer?: string,
    signal?: AbortSignal
  ): Promise<UserQuestionAnswerResult> {
    const canGoBack = index > 0;
    const optionItems = question.options.map((option) => ({
      value: option.value,
      label: option.label,
      description: option.description,
      payload: option.label,
      preview: option.preview ? new RichMarkdown(option.preview, 1, this.theme) : undefined
    }));
    const selectedOptionIndex = previousAnswer
      ? question.options.findIndex((option) => option.label === previousAnswer)
      : -1;
    const items: ChoiceItem[] = [
      ...optionItems,
      ...(canGoBack ? [{
        value: questionBackValue,
        label: "Back",
        description: "Revise the previous question"
      }] : []),
      {
        value: questionOtherValue,
        label: "Other...",
        description: previousAnswer && selectedOptionIndex < 0 ? previousAnswer : "Enter a different answer"
      }
    ];
    const otherIndex = optionItems.length + (canGoBack ? 1 : 0);
    const selectedIndex = selectedOptionIndex >= 0
      ? selectedOptionIndex
      : previousAnswer
        ? otherIndex
        : 0;

    while (!signal?.aborted) {
      const selected = await this.showChoice({
        title: `${question.header} · ${index + 1}/${total}`,
        prompt: question.question,
        help: this.questionChoiceHelp(canGoBack),
        items,
        selectedIndex,
        contentLabel: "Option details",
        showSelectedItemDetails: true,
        signal
      });
      if (!selected) return canGoBack && !signal?.aborted ? { kind: "back" } : { kind: "cancel" };
      if (selected.value === questionBackValue) return { kind: "back" };
      if (selected.value !== questionOtherValue) {
        return {
          kind: "answer",
          answer: typeof selected.payload === "string" ? selected.payload : selected.label
        };
      }
      const custom = await this.showTextPrompt({
        title: question.header,
        prompt: question.question,
        initialValue: previousAnswer && selectedOptionIndex < 0 ? previousAnswer : undefined,
        signal
      });
      if (signal?.aborted) return { kind: "cancel" };
      const answer = custom?.trim();
      if (answer) return { kind: "answer", answer };
    }
    return { kind: "cancel" };
  }

  private async requestMultipleChoice(
    question: UserQuestion,
    index: number,
    total: number,
    previousAnswer?: string,
    signal?: AbortSignal
  ): Promise<UserQuestionAnswerResult> {
    const canGoBack = index > 0;
    const optionLabels = new Set(question.options.map((option) => option.label));
    const previousValues = previousAnswer?.split(", ")
      .map((value) => value.trim())
      .filter(Boolean) ?? [];
    const selected = new Set(previousValues.filter((value) => optionLabels.has(value)));
    let custom = previousValues.filter((value) => !optionLabels.has(value)).join(", ") || undefined;
    while (!signal?.aborted) {
      const choice = await this.showChoice({
        title: `${question.header} · ${index + 1}/${total}`,
        prompt: `${question.question} Toggle choices, then select Done.`,
        help: this.questionChoiceHelp(canGoBack),
        items: [
          ...question.options.map((option) => ({
            value: option.value,
            label: `${selected.has(option.label) ? "[x]" : "[ ]"} ${option.label}`,
            description: option.description,
            payload: option.label,
            preview: option.preview ? new RichMarkdown(option.preview, 1, this.theme) : undefined
          })),
          {
            value: questionOtherValue,
            label: `${custom ? "[x]" : "[ ]"} Other...`,
            description: custom || "Enter another answer"
          },
          ...(canGoBack ? [{
            value: questionBackValue,
            label: "Back",
            description: "Revise the previous question"
          }] : []),
          {
            value: questionDoneValue,
            label: "Done",
            description: `${selected.size + (custom ? 1 : 0)} selected`
          }
        ],
        contentLabel: "Option details",
        showSelectedItemDetails: true,
        signal
      });
      if (!choice) return canGoBack && !signal?.aborted ? { kind: "back" } : { kind: "cancel" };
      if (choice.value === questionBackValue) return { kind: "back" };
      if (choice.value === questionDoneValue) {
        const values = [...selected, ...(custom ? [custom] : [])];
        if (values.length > 0) return { kind: "answer", answer: values.join(", ") };
        continue;
      }
      if (choice.value === questionOtherValue) {
        const value = await this.showTextPrompt({
          title: question.header,
          prompt: question.question,
          initialValue: custom,
          signal
        });
        if (signal?.aborted) return { kind: "cancel" };
        if (value?.trim()) custom = value.trim();
        continue;
      }
      const label = typeof choice.payload === "string" ? choice.payload : choice.label.replace(/^\[[ x]\]\s*/u, "");
      if (selected.has(label)) selected.delete(label);
      else selected.add(label);
    }
    return { kind: "cancel" };
  }

  private questionChoiceHelp(canGoBack: boolean): string {
    return canGoBack
      ? "Type to filter · Up/Down choose · Ctrl+O details · ←/→ or PgUp/PgDn scroll · Enter confirm · Esc back"
      : "Type to filter · Up/Down choose · Ctrl+O details · ←/→ or PgUp/PgDn scroll · Enter confirm · Esc cancel";
  }

  private async requestPlanApproval(input: unknown, signal?: AbortSignal): Promise<unknown> {
    const plan = planText(input);
    const selected = await this.showChoice({
      title: "Ready to implement?",
      prompt: "Review the plan and choose how ZCode should continue.",
      items: [
        { value: "approve", label: "Approve and continue", description: "Exit plan mode and start implementation" },
        {
          value: "approve_feedback",
          label: "Continue with instructions",
          description: "Send implementation guidance, then review the updated plan"
        },
        { value: "refine", label: "Keep planning", description: "Tell ZCode what to revise" },
        { value: "deny", label: "Cancel", description: "Stay in plan mode without feedback" }
      ],
      signal,
      contentLabel: "Plan",
      help: "Up/Down choose · Ctrl+O full plan · ←/→ or PgUp/PgDn scroll · Enter confirm · Esc cancel",
      content: plan ? new RichMarkdown(plan, 1, this.theme) : this.permissionPreview("ExitPlanMode", input)
    });
    if (!selected || selected.value === "deny") return { decision: "deny", reason: "Plan approval cancelled" };
    if (selected.value === "approve") return { decision: "allow", reason: "Plan approved" };

    const feedback = await this.showTextPrompt({
      title: selected.value === "refine" ? "Refine plan" : "Implementation instructions",
      prompt: selected.value === "refine"
        ? "What should ZCode change in the plan?"
        : "What should ZCode keep in mind while implementing?",
      signal
    });
    if (!feedback?.trim()) return { decision: "deny", reason: "Plan approval cancelled" };
    const reason = selected.value === "refine"
      ? feedback.trim()
      : `The plan is approved with these implementation instructions: ${feedback.trim()}`;
    // ExitPlanMode only queues a follow-up model turn when this source is present.
    return {
      decision: "deny",
      reason,
      reasonSource: "plan_approval_feedback"
    };
  }

  private permissionPreview(toolName: string, input: unknown, riskLevel?: string): Component {
    return new PermissionPreview(this.theme, toolName, input, riskLevel);
  }

  private async showSelection(selection: Record<string, unknown>): Promise<void> {
    const rawItems = Array.isArray(selection.items) ? selection.items : [];
    const commands = rawItems.flatMap((item, index) => {
      const parsed = parseSelectionCommand(item, index);
      return parsed ? [parsed] : [];
    });
    if (commands.some((command) => /^\/login\s+(?:zai|bigmodel)-/u.test(command.command))) {
      commands.push({
        command: customProviderHelpCommand,
        description: "Add an API-key provider without signing in",
        label: "Custom provider"
      });
    }
    const items: ChoiceItem[] = commands.map((parsed) => ({
      value: parsed.command,
      label: parsed.label,
      description: parsed.description,
      payload: parsed
    }));
    while (true) {
      const selected = await this.showChoice({
        title: asString(selection.title) ?? "Choose",
        prompt: asString(selection.prompt) ?? "Select an item.",
        help: asString(selection.help),
        items,
        selectedIndex: typeof selection.selectedIndex === "number" ? selection.selectedIndex : 0
      });
      const command = selected?.payload as SelectionCommand | undefined;
      if (!command?.command) return;
      if (command.command === customProviderHelpCommand) {
        await this.showProviderManager();
        return;
      }
      if (!command.input) {
        const submission = selectionSubmission(command) ?? undefined;
        this.queuedSelectionCommand = shouldSuspendForLoginCommand(command.command) && submission
          ? { ...submission, externalLogin: true }
          : submission;
        return;
      }

      while (true) {
        const value = await this.showTextPrompt({
          title: command.input.primary ?? command.label,
          prompt: command.input.secondary ?? "Enter a value.",
          help: command.input.help,
          mask: command.input.mask,
          placeholder: command.input.placeholder
        });
        if (value === null) {
          if (command.input.cancelStatus) this.addNotice(command.input.cancelStatus, "muted");
          break;
        }
        const submission = selectionSubmission(command, value);
        if (submission) {
          this.queuedSelectionCommand = submission;
          return;
        }
        this.addNotice(command.input.emptyStatus ?? "A value is required.", "warning");
      }
    }
  }

  private async showCommandPicker(
    title: string,
    prompt: string,
    picker: PickerSpec,
    settingTarget?: SettingTarget
  ): Promise<boolean> {
    if (picker.items.length === 0) return false;
    const selected = await this.showChoice({
      title,
      prompt,
      items: picker.items.map((item) => ({ ...item, payload: item.command })),
      selectedIndex: picker.selectedIndex
    });
    if (typeof selected?.payload === "string") {
      if (settingTarget) await this.applySettingCommand(selected.payload, settingTarget);
      else await this.submit(selected.payload);
    }
    return true;
  }

  /**
   * Permission-mode picker for the bare `/mode` command. Switches via the
   * setMode bridge so the runtime owns the exact mode-switching semantics.
   */
  private async showModePicker(): Promise<boolean> {
    const picker = modePicker(this.mode, modes);
    if (picker.items.length === 0) return false;
    const selected = await this.showChoice({
      title: "Select mode",
      prompt: `Current mode: ${this.mode}. Plan ${this.planEnabled ? "on" : "off"} · toggle with /plan`,
      help: "Up/Down choose · Enter switch · Esc cancel",
      items: picker.items.map((item) => ({ ...item, payload: item.value })),
      selectedIndex: picker.selectedIndex
    });
    const mode = selected?.payload;
    if (typeof mode !== "string") return true;

    await this.applyModeShortcut(normalizedMode(mode));
    return true;
  }

  /**
   * Login writes credentials and the default model behind the running provider
   * registry, which only re-reads them on refresh. Reload it and move this
   * session onto the new default, or the next turn starts without a model.
   */
  private async adoptLoginModel(): Promise<void> {
    await this.refreshModelOptions();
    const access = await readConfiguredModelAccess().catch(() => null);
    if (!access || !this.options.setTransientModel) return;
    try {
      await this.handleResult(await this.options.setTransientModel(access.model), false);
    } catch (error) {
      this.addNotice(
        `Could not switch this session to ${access.model}: ${error instanceof Error ? error.message : String(error)}`,
        "warning"
      );
    }
  }

  /** All model selectors re-read the catalog, including after first-run login. */
  private async refreshModelOptions(): Promise<void> {
    const load = this.options.reloadModelOptions;
    if (load) {
      try {
        const refreshed = await load();
        if (Array.isArray(refreshed)) {
          this.modelOptions = [...refreshed];
        }
      } catch (error) {
        this.addNotice(
          `Could not load model options: ${error instanceof Error ? error.message : String(error)}`,
          "warning"
        );
      }
    }
  }

  /** Switch this session while preserving the shared default model. */
  private async showModelPicker(): Promise<boolean> {
    await this.refreshModelOptions();
    if (this.stopped) return true;
    const picker = modelPicker(this.modelOptions, this.model);
    if (picker.items.length === 0) {
      if (!this.sessionModelIssue) return false;
      this.addNotice(`${this.sessionModelIssue} No models are available. Run /login or configure a provider in /settings, then use /model.`, "warning");
      return true;
    }
    const selected = await this.showChoice({
      title: this.sessionModelIssue ? "Select a replacement model" : "Select model",
      prompt: this.sessionModelIssue
        ? `${this.sessionModelIssue} Choose a model for this session.`
        : `Current model: ${this.model}. · session only — saved defaults are unchanged`,
      help: "Up/Down choose · Enter switch · Esc cancel",
      items: picker.items.map((item) => ({ ...item, payload: item.value })),
      filterMode: "substring",
      selectedIndex: picker.selectedIndex
    });
    const modelId = selected?.payload;
    if (typeof modelId !== "string") {
      if (this.sessionModelIssue && !this.stopped) {
        this.addNotice("Model selection unchanged. Choose a model with /model before continuing.", "warning");
      }
      return true;
    }

    await this.switchTransientModel(modelId);
    return true;
  }

  private async switchTransientModel(modelId: string): Promise<void> {
    if (!this.options.setTransientModel) {
      this.addNotice(
        "Session model switching is unavailable in this runtime · use /settings → Model providers.",
        "muted"
      );
      return;
    }
    if (this.settingSwitchInFlight) return;
    this.settingSwitchInFlight = true;
    try {
      const previousModel = this.model;
      const recovering = this.sessionModelIssue !== undefined;
      const result = await this.options.setTransientModel(modelId);
      await this.handleResult(result, false);
      const status = !recovering && this.model === previousModel ? "already active" : "now";
      this.addNotice(
        `Session model ${status}: ${this.model} · saved defaults unchanged · /model default saves it for new sessions.`,
        "muted"
      );
    } catch (error) {
      this.addNotice(
        `Could not switch model: ${error instanceof Error ? error.message : String(error)}`,
        "error"
      );
    } finally {
      this.settingSwitchInFlight = false;
    }
  }

  private async showProviderManager(): Promise<void> {
    if (!this.options.readProviderConfig || !this.options.createProvider
      || !this.options.saveProviderConfig || !this.options.deleteProvider) {
      this.addNotice("Provider management is unavailable in this runtime. Update ZCode and restart the TUI.", "warning");
      return;
    }
    while (!this.stopped) {
      try {
        const snapshot = await this.options.readProviderConfig();
        const providers = readManagedProviders(snapshot);
        const effective = readEffectiveProviders(snapshot);
        const items: ChoiceItem[] = [
          { value: "__add_provider__", label: "Add provider", description: "Open the provider setup panel · API format, endpoint and key" },
          { value: "__default_model__", label: "Default model", description: "Choose the model used by new sessions and this session" },
          ...providers.map(provider => {
            const live = effective.find(item => item.providerId === provider.providerId);
            return {
              value: provider.providerId,
              label: providerDisplayName(provider),
              description: [
                provider.providerId,
                provider.templateId ? "template " + provider.templateId : "API provider",
                provider.enabled === false ? "disabled" : "enabled",
                live?.apiType ?? providerApiFormat(provider.config),
                providerHasConfiguredKey(provider) ? "API key configured · hidden" : "API key missing"
              ].join(" · ")
            };
          })
        ];
        const selected = await this.showChoice({
          title: "Model providers",
          prompt: "Providers, model configuration and capabilities are shared with Desktop.",
          help: "Up/Down choose · Enter manage · Esc close",
          items,
          filterMode: "substring"
        });
        if (!selected) return;
        if (selected.value === "__add_provider__") {
          await this.createManagedProvider(snapshot);
          continue;
        }
        if (selected.value === "__default_model__") {
          await this.showModelProviderSettings();
          continue;
        }
        const provider = providers.find(item => item.providerId === selected.value);
        if (provider) await this.editManagedProvider(provider.providerId);
      } catch (error) {
        this.addNotice("Could not load provider settings: " + (error instanceof Error ? error.message : String(error)), "error");
        return;
      }
    }
  }

  private async createManagedProvider(snapshot: unknown): Promise<void> {
    const locale = this.options.locale ?? "en-US";
    const templates = readManagedProviderTemplates(snapshot).filter(template => {
      const access = template.config.access as Record<string, unknown> | undefined;
      return access?.type === "api-key" || access?.type === "zhipu-coding-plan-api-key";
    });
    const choice = await this.showChoice({
      title: "Choose provider type",
      prompt: "Start with a Desktop provider template or a custom API endpoint.",
      help: "Up/Down choose · Enter open setup panel · Esc cancel",
      items: [
        ...templates.map(template => ({
          value: template.templateId,
          label: template.templateNameMap?.[locale] ?? template.templateNameMap?.["en-US"] ?? template.templateId,
          description: String((template.config.api as Record<string, unknown> | undefined)?.type ?? "Provider template")
        })),
        { value: "__custom__", label: "Custom endpoint", description: "Configure API format, endpoint and key" }
      ],
      filterMode: "substring"
    });
    if (!choice) return;
    const template = templates.find(item => item.templateId === choice.value);
    const templateApi = template?.config.api as Record<string, unknown> | undefined;
    const suggestedName = template?.templateNameMap?.[locale] ?? template?.templateNameMap?.["en-US"] ?? "";
    const fields: FormField[] = [
      { id: "providerName", label: "Provider name", kind: "text", description: "Name shown in model and provider settings." },
      { id: "apiType", label: "API format", kind: "choice", values: providerApiTypes.map(type => ({ value: type, label: type })) },
      { id: "baseUrl", label: "API endpoint", kind: "text", placeholder: "https://api.example.com/v1" },
      { id: "apiKey", label: "API key", kind: "secret", placeholder: "Required · hidden in this terminal" }
    ];
    const values: FormValues = {
      providerName: suggestedName,
      apiType: String(templateApi?.type ?? "openai-chat-completions"),
      baseUrl: String(templateApi?.baseUrl ?? ""),
      apiKey: ""
    };
    await this.showForm({
      title: "Add provider",
      description: template ? `Desktop template · ${template.templateId}` : "Custom provider · save the connection settings together",
      fields,
      initialValues: values,
      actions: [{ id: "save", label: "Add provider", style: "primary" }, { id: "cancel", label: "Cancel" }],
      help: "↑/↓ Tab move · ←/→ API format · Ctrl+S save · Esc cancel",
      submit: async draft => {
        const name = String(draft.providerName ?? "").trim();
        const apiType = String(draft.apiType ?? "");
        const baseUrl = String(draft.baseUrl ?? "").trim();
        const apiKey = String(draft.apiKey ?? "").trim();
        if (!name) throw Object.assign(new Error("Provider name is required."), { field: "providerName" });
        if (!apiKey) throw Object.assign(new Error("Enter an API key to add this provider."), { field: "apiKey" });
        const urlError = validateProviderBaseUrl(baseUrl);
        if (urlError) throw Object.assign(new Error(urlError), { field: "baseUrl" });
        await this.options.createProvider!({
          ...(template ? { templateId: template.templateId } : {}),
          providerName: name, apiKey, apiType, baseUrl
        });
        await this.refreshModelOptions();
        this.addNotice("Provider added: " + name + ". Add its models from Models and capabilities.", "muted");
      }
    });
  }

  private async editManagedProvider(providerId: string): Promise<void> {
    const read = this.options.readProviderConfig;
    if (!read || !this.options.saveProviderConfig) return;
    while (!this.stopped) {
      try {
        const snapshot = await read();
        const provider = readManagedProviders(snapshot).find(item => item.providerId === providerId);
        if (!provider) {
          this.addNotice("Provider was removed from the shared registry.", "warning");
          return;
        }
        const live = readEffectiveProviders(snapshot).find(item => item.providerId === providerId);
        const modelIds = live?.models.map(model => model.modelId) ?? readManagedModelIds(snapshot, providerId);
        const choice = await this.showChoice({
          title: providerDisplayName(provider),
          prompt: providerId + (provider.templateId ? " · template " + provider.templateId : " · custom API endpoint"),
          help: "Up/Down choose · Enter open panel · Esc back to providers",
          items: [
            { value: "settings", label: "Provider settings", description: "Name, API format, endpoint, masked API key and availability" },
            { value: "models", label: "Models and capabilities", description: modelIds.length + " model(s) · add, configure, enable or remove" },
            { value: "default", label: "Set default model", description: "Choose a model for new sessions" },
            { value: "delete", label: "Delete provider", description: "Remove this personal provider and its model overrides" }
          ]
        });
        if (!choice) return;
        if (choice.value === "settings") {
          await this.editProviderPanel(provider);
          continue;
        }
        if (choice.value === "models") {
          await this.manageProviderModels(provider);
          await this.refreshModelOptions();
          continue;
        }
        if (choice.value === "default") {
          const options = this.modelOptions.map(item => {
            const label = modelLabel(item);
            return label.startsWith(providerId + "/") ? label : undefined;
          }).filter((label): label is string => Boolean(label));
          if (!options.length) {
            this.addNotice("No selectable models are currently available for this provider.", "warning");
            continue;
          }
          const selected = await this.showChoice({
            title: "Default model · " + providerDisplayName(provider),
            prompt: "This model will be used for new sessions.",
            items: options.map(value => ({ value, label: value }))
          });
          if (selected && this.options.setDefaultModel) {
            await this.handleResult(await this.options.setDefaultModel(selected.value), false);
            await this.refreshModelOptions();
            this.addNotice("Default model saved: " + selected.value + ".", "muted");
          }
          continue;
        }
        if (choice.value === "delete") {
          const confirm = await this.showChoice({
            title: "Delete " + providerDisplayName(provider) + "?",
            prompt: "This removes the personal provider overlay. Built-in provider definitions remain available.",
            items: [{ value: "cancel", label: "Cancel" }, { value: "delete", label: "Delete provider" }]
          });
          if (confirm?.value === "delete") {
            if (!(await this.protectModelReferences(providerId))) continue;
            await this.options.deleteProvider?.(providerId);
            await this.refreshModelOptions();
            this.addNotice("Provider deleted: " + providerDisplayName(provider) + ".", "muted");
            return;
          }
        }
      } catch (error) {
        this.addNotice("Provider change failed: " + (error instanceof Error ? error.message : String(error)), "error");
      }
    }
  }

  private async editProviderPanel(provider: ReturnType<typeof readManagedProviders>[number]): Promise<void> {
    const snapshot = await this.options.readProviderConfig?.();
    const current = readManagedProviders(snapshot).find(item => item.providerId === provider.providerId);
    if (!current) return;
    const effective = readEffectiveProviders(snapshot).find(item => item.providerId === provider.providerId);
    const api = current.config.api as Record<string, unknown> | undefined;
    const access = current.config.access as Record<string, unknown> | undefined;
    const keyConfigured = providerHasConfiguredKey(current);
    const fields: FormField[] = [
      { id: "providerName", label: "Provider name", kind: "text", description: "Name shown in Desktop and model pickers." },
      { id: "apiType", label: "API format", kind: "choice", values: providerApiTypes.map(type => ({ value: type, label: type })) },
      { id: "baseUrl", label: "API endpoint", kind: "text", placeholder: "https://api.example.com/v1" },
      { id: "apiKey", label: "Replace API key", kind: "secret", placeholder: keyConfigured ? "Key configured · leave blank to keep it" : "No key configured" },
      ...(keyConfigured ? [{ id: "removeApiKey", label: "Remove configured API key", kind: "toggle" as const }] : []),
      { id: "enabled", label: "Provider enabled", kind: "toggle", description: "Disabled providers stay visible here but are unavailable for model selection." }
    ];
    const initialValues: FormValues = {
      providerName: providerDisplayName(current),
      apiType: String(effective?.apiType ?? api?.type ?? providerApiFormat(current.config)),
      baseUrl: String(effective?.baseUrl ?? api?.baseUrl ?? ""),
      apiKey: "",
      removeApiKey: false,
      enabled: current.enabled !== false
    };
    await this.showForm({
      title: "Provider settings · " + providerDisplayName(current),
      description: [provider.providerId, provider.templateId ? "Desktop template · " + provider.templateId : "Custom endpoint"].join(" · "),
      fields,
      initialValues,
      actions: [{ id: "save", label: "Save provider", style: "primary" }, { id: "cancel", label: "Cancel" }],
      help: "↑/↓ Tab move · ←/→ choose · Ctrl+S save · Esc discard",
      submit: async values => {
        const name = String(values.providerName ?? "").trim();
        const apiType = String(values.apiType ?? "");
        const baseUrl = String(values.baseUrl ?? "").trim();
        const newKey = String(values.apiKey ?? "").trim();
        if (!name) throw Object.assign(new Error("Provider name is required."), { field: "providerName" });
        const urlError = validateProviderBaseUrl(baseUrl);
        if (urlError) throw Object.assign(new Error(urlError), { field: "baseUrl" });
        if (newKey && values.removeApiKey === true) throw Object.assign(new Error("Choose replacement or removal for the API key."), { field: "removeApiKey" });
        const config: Record<string, unknown> = {};
        if (apiType !== initialValues.apiType) config.api = { type: apiType };
        if (baseUrl !== initialValues.baseUrl) config.api = { ...(config.api as Record<string, unknown> | undefined), baseUrl };
        if (newKey) config.access = { type: access?.type ?? "api-key", apiKey: newKey };
        else if (values.removeApiKey === true && keyConfigured) config.access = { type: access?.type ?? "api-key", apiKey: null };
        const nextEnabled = values.enabled === true;
        if (current.enabled !== false && !nextEnabled && !(await this.protectModelReferences(current.providerId))) {
          throw new Error("Provider is still enabled. Choose a replacement model before disabling it.");
        }
        const latest = await this.options.readProviderConfig?.();
        const originalRevision = asString(isRecord(snapshot) ? snapshot.revision : undefined);
        const currentRevision = asString(isRecord(latest) ? latest.revision : undefined);
        const revision = current.enabled !== false && !nextEnabled ? currentRevision : originalRevision;
        await this.options.saveProviderConfig!({
          providerId: current.providerId,
          ...(name !== providerDisplayName(current) ? { providerName: name } : {}),
          ...(nextEnabled !== (current.enabled !== false) ? { enabled: nextEnabled } : {}),
          config, revision
        });
        await this.refreshModelOptions();
        this.addNotice("Provider settings saved: " + name + ".", "muted");
      }
    });
  }

  private async manageProviderModels(
    provider: ReturnType<typeof readManagedProviders>[number]
  ): Promise<void> {
    while (!this.stopped) {
      const current = await this.options.readProviderConfig?.();
      const latest = readManagedProviders(current).find(item => item.providerId === provider.providerId);
      if (!latest) return;
      provider = latest;
      const modelIds = readEffectiveProviders(current).find(item => item.providerId === provider.providerId)?.models.map(item => item.modelId)
        ?? readManagedModelIds(current, provider.providerId);
      const personalModelIds = Array.isArray(provider.config.personalModelIds)
        ? provider.config.personalModelIds.filter((id): id is string => typeof id === "string") : [];
      const items: ChoiceItem[] = [
        { value: "__add_model__", label: "Add model", description: "Open model editor · ID, token limits, modalities, capabilities and reasoning" },
        ...modelIds.map(modelId => ({
          value: modelId,
          label: modelId,
          description: (readEffectiveProviders(current).find(item => item.providerId === provider.providerId)?.models.find(item => item.modelId === modelId)?.enabled === false ? "Disabled · " : "")
            + (personalModelIds.includes(modelId) ? "Personal model · select to manage" : "Inherited model · select to configure")
        }))
      ];
      const selected = await this.showChoice({
        title: "Models · " + providerDisplayName(provider),
        prompt: "Manage model settings and availability.",
        help: "Up/Down choose · Enter manage · Esc back",
        items,
        filterMode: "substring"
      });
      if (!selected) return;
      if (selected.value === "__add_model__") {
        await editProviderModelSettings(undefined, {
          form: options => this.showForm(options),
          save: async () => { throw new Error("The model has not been created yet."); },
          addModel: async (modelId, config, smart) => {
            if (!this.options.addProviderModel) throw new Error("Adding model IDs is unavailable in this runtime.");
            const revision = asString(isRecord(current) ? current.revision : undefined);
            await this.options.addProviderModel(provider.providerId, modelId, config, smart, revision);
            await this.refreshModelOptions();
            this.addNotice("Model added and configured: " + provider.providerId + "/" + modelId + ".", "muted");
          },
          resolveModel: async modelId => {
            const model = await this.options.resolveProviderModelConfig?.(provider.providerId, modelId);
            return readEffectiveProviders({ effectiveProviders: [{ providerId: provider.providerId, models: [model] }] })[0]?.models[0];
          },
          stopped: () => this.stopped
        }, { providerName: providerDisplayName(provider), mode: "add" });
        continue;
      }
      const modelId = selected.value;
      const personal = personalModelIds.includes(modelId);
      const snapshot = await this.options.readProviderConfig?.();
      const model = readEffectiveProviders(snapshot).find(item => item.providerId === provider.providerId)
        ?.models.find(item => item.modelId === modelId);
      const actions: ChoiceItem[] = [
        ...(this.options.saveProviderModelConfig ? [{ value: "settings", label: "Model configuration", description: "Context and output limits, input modalities, native web search, capabilities and reasoning" }] : []),
        ...(this.options.setProviderModelEnabled ? [{
          value: "enabled",
          label: model?.enabled === false ? "Enable model" : "Disable model",
          description: "Model availability in the provider catalog"
        }] : []),
        ...(personal && this.options.deleteProviderModel ? [{
          value: "remove",
          label: "Remove personal model",
          description: "Remove this model ID and its personal overrides"
        }] : [])
      ];
      if (!actions.length) {
        this.addNotice("This inherited model has no editable options.", "muted");
        continue;
      }
      const action = await this.showChoice({
        title: modelId,
        prompt: personal ? "Personal model" : "Inherited model",
        items: actions
      });
      if (!action) continue;
      try {
        if (action.value === "settings" && model && this.options.saveProviderModelConfig) {
          const revision = asString(isRecord(snapshot) ? snapshot.revision : undefined);
          if (!revision) throw new Error("Provider configuration revision is unavailable.");
          await editProviderModelSettings(model, {
            form: options => this.showForm(options),
            save: async (savedModelId, config, smart) => {
              await this.options.saveProviderModelConfig!({ providerId: provider.providerId, modelId: savedModelId, config, smart, revision });
              await this.refreshModelOptions();
              this.addNotice("Model settings saved: " + savedModelId + ".", "muted");
            },
              stopped: () => this.stopped
          }, { providerName: providerDisplayName(provider), modelId, mode: "edit" });
        } else if (action.value === "enabled") {
          if (model?.enabled !== false && !(await this.protectModelReferences(provider.providerId, modelId))) continue;
          await this.options.setProviderModelEnabled?.(provider.providerId, modelId, model?.enabled === false);
        } else if (action.value === "remove") {
          const confirm = await this.showChoice({
            title: "Remove " + modelId + "?",
            prompt: "Only the personal model entry will be removed.",
            items: [{ value: "cancel", label: "Cancel" }, { value: "remove", label: "Remove model" }]
          });
          if (confirm?.value === "remove") {
            if (!(await this.protectModelReferences(provider.providerId, modelId))) continue;
            await this.options.deleteProviderModel?.(provider.providerId, modelId);
          }
        }
        await this.refreshModelOptions();
      } catch (error) {
        this.addNotice("Model change failed: " + (error instanceof Error ? error.message : String(error)), "error");
      }
    }
  }

  private async protectModelReferences(providerId: string, modelId?: string): Promise<boolean> {
    const savedDefault = await this.options.readDefaultModel?.();
    const targets = (model: string | undefined) => Boolean(model?.startsWith(providerId + "/")
      && (modelId === undefined || model === providerId + "/" + modelId));
    const affectsDefault = targets(savedDefault);
    const affectsSession = targets(this.model);
    if (!affectsDefault && !affectsSession) return true;
    await this.refreshModelOptions();
    const alternatives = this.modelOptions.map(modelLabel)
      .filter(label => label.includes("/")
        && (!label.startsWith(providerId + "/") || modelId !== undefined && label !== providerId + "/" + modelId));
    if (!alternatives.length || affectsDefault && !this.options.setDefaultModel || affectsSession && !this.options.setTransientModel) {
      this.addNotice("The saved default or current session uses this model. Add or enable another provider/model before removing or disabling it.", "warning");
      return false;
    }
    const choice = await this.showChoice({
      title: "Choose a replacement default",
      prompt: [affectsDefault ? "Replace saved default" : "", affectsSession ? "Switch current session" : ""].filter(Boolean).join(" and ") + " before continuing.",
      help: "Up/Down choose · Enter apply · Esc cancel",
      items: alternatives.map(value => ({ value, label: value })),
      filterMode: "substring"
    });
    if (!choice) return false;
    if (affectsDefault) await this.handleResult(await this.options.setDefaultModel!(choice.value), false);
    if (affectsSession) {
      await this.switchTransientModel(choice.value);
      if (this.model !== choice.value || this.sessionModelIssue) return false;
    }
    await this.refreshModelOptions();
    this.addNotice("Replacement model selected: " + choice.value + ".", "muted");
    return true;
  }

  /** Save the registry default for new sessions and apply it to this session. */
  private async showModelProviderSettings(): Promise<void> {
    await this.refreshModelOptions();
    try {
      const saved = await this.options.readDefaultModel?.();
      const picker = modelPicker(this.modelOptions, saved);
      if (picker.items.length === 0) {
        this.addNotice("No model providers available to configure.", "muted");
        return;
      }
      const choice = await this.showChoice({
        title: "Default model",
        prompt: "Select the model used for new sessions.",
        help: "Up/Down choose · Enter save · Esc back to settings",
        items: picker.items,
        filterMode: "substring",
        selectedIndex: picker.selectedIndex
      });
      if (!choice) return;
      if (!this.options.setDefaultModel) throw new Error("Saving the default model is unavailable.");
      const result = await this.options.setDefaultModel(choice.value);
      await this.handleResult(result, false);
      this.addNotice(`Default model saved: ${choice.value}.`, "muted");
    } catch (error) {
      this.addNotice(`Could not save model config: ${error instanceof Error ? error.message : String(error)}`, "error");
    }
  }

  private async showConfiguration(): Promise<void> {
    let stored: NotificationSettings;
    try {
      stored = await readStoredNotificationSettings();
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
      return;
    }

    const methods: Array<{ value: NotificationMethod; label: string; description: string }> = [
      { value: "auto", label: "Automatic", description: "Use a supported terminal notification protocol, otherwise BEL" },
      { value: "osc9", label: "Terminal notification", description: "Use OSC 9 when supported, otherwise BEL" },
      { value: "native", label: "Desktop notification", description: "Use an installed platform notifier, otherwise BEL" },
      { value: "bel", label: "Terminal bell", description: "Emit BEL when the turn finishes" },
      { value: "off", label: "Off", description: "Do not send turn notifications" }
    ];
    const conditions: Array<{ value: NotificationCondition; label: string; description: string }> = [
      { value: "unfocused", label: "When terminal is unfocused", description: "Notify only while you are using another window" },
      { value: "always", label: "Always", description: "Notify even while the terminal is focused" }
    ];
    let selectedSettingIndex = 0;
    let feedback = "Changes save immediately · Esc closes settings";

    while (!this.stopped) {
      const effective = this.notifications.currentSettings();
      const diagnostics = this.notifications.diagnostics();
      const backend = notificationDeliveryLabel(effective.method, diagnostics.backend);
      const methodOverride = Boolean(process.env.ZCODE_TUI_NOTIFICATION_METHOD?.trim());
      const conditionOverride = Boolean(process.env.ZCODE_TUI_NOTIFICATION_CONDITION?.trim());
      const tuiModeOverride = process.env.ZCODE_TUI_MODE?.trim().toLowerCase();
      const savedModelLabel = await this.options.readDefaultModel?.().catch(() => undefined);
      const setting = await this.showChoice({
        title: "ZCode settings",
        prompt: feedback,
        help: "Up/Down choose · Enter open · Esc close settings",
        items: [
          {
            value: "provider-management",
            label: "Model providers",
            description: savedModelLabel
              ? `Session: ${this.model} · Default: ${savedModelLabel} · providers, models and capabilities`
              : `Session: ${this.model} · No saved default · providers, models and capabilities`
          },
          {
            value: "notification-method",
            label: "Notification delivery",
            description: methodOverride
              ? `Current: ${backend} · Saved: ${stored.method} (environment override)`
              : `Current: ${backend}`
          },
          {
            value: "notification-condition",
            label: "When to notify",
            description: conditionOverride
              ? `Current: ${effective.condition} · Saved: ${stored.condition} (environment override)`
              : `Current: ${stored.condition}`
          },
          {
            value: "tui-mode",
            label: "Display mode",
            description: tuiModeOverride === "fullscreen" || tuiModeOverride === "regular"
              ? `Current: ${this.tuiMode === "fullscreen" ? "Fullscreen" : "Regular"} (environment override)`
              : `Current: ${this.tuiMode === "fullscreen" ? "Fullscreen" : "Regular"}`
          },
          {
            value: "reasoning-text",
            label: "Reasoning text",
            description: `Current: ${this.showReasoning ? "All thoughts" : "First thought per turn"} · shared with Desktop`
          },
          {
            value: "copy-on-select",
            label: "Fullscreen copy on select",
            description: `Current: ${this.copyOnSelect ? "Enabled" : "Disabled"}`
          },
          {
            value: "tool-call-style",
            label: "Tool call display",
            description: `Current: ${this.toolCallStyle === "ultra" ? "Ultra-compact" : this.toolCallStyle === "compact" ? "Compact" : "Regular"}`
          }
        ],
        selectedIndex: selectedSettingIndex
      });
      if (!setting) return;

      if (setting.value === "provider-management") {
        selectedSettingIndex = 0;
        await this.showProviderManager();
        feedback = "Provider changes are saved to the shared registry · Esc closes settings";
        continue;
      }

      if (setting.value === "tui-mode") {
        selectedSettingIndex = 3;
        const selected = await this.showChoice({
          title: "Display mode",
          prompt: "Switch between regular and fullscreen TUI.",
          help: "Up/Down choose · Enter apply · Esc back",
          items: [
            {
              value: "regular",
              label: "Regular",
              description: "Scrollback-style output (default)"
            },
            {
              value: "fullscreen",
              label: "Fullscreen",
              description: "Alternate screen with a fixed composer and transient themed scrollbar"
            }
          ],
          selectedIndex: this.tuiMode === "fullscreen" ? 1 : 0
        });
        if (!selected) {
          feedback = "No changes · Esc closes settings";
          continue;
        }
        const next = selected.value as TuiMode;
        if (next === this.tuiMode) {
          feedback = "Display mode unchanged";
          continue;
        }
        await this.switchTuiMode(next);
        feedback = this.tuiMode === next
          ? `Display mode: ${next} · applied`
          : "Could not switch display mode";
        selectedSettingIndex = 3;
        continue;
      }

      if (setting.value === "reasoning-text") {
        selectedSettingIndex = 4;
        const selected = await this.showChoice({
          title: "Reasoning text",
          prompt: "Compare the example output, then choose what appears in each turn.",
          help: "Up/Down choose · Enter save · Esc back",
          items: [
            {
              value: "shown",
              label: "Show all thoughts",
              description: "Keep every thought and the answer in the stream.",
              preview: new Text([
                this.theme.muted("Example output"),
                `${this.theme.muted("◇")} ${this.theme.bold("Thought")}`,
                this.theme.muted("  Check the input details."),
                `${this.theme.muted("◇")} ${this.theme.bold("Thought")}`,
                this.theme.muted("  Verify the edge cases."),
                `${this.theme.accent("›")} The answer is 42.`,
              ].join("\n"), 1, 0)
            },
            {
              value: "hidden",
              label: "Show first thought only",
              description: "Hide later thoughts; the answer still appears.",
              preview: new Text([
                this.theme.muted("Example output"),
                `${this.theme.muted("◇")} ${this.theme.bold("Thought")}`,
                this.theme.muted("  Check the input details."),
                this.theme.muted("  (Later thought omitted)"),
                `${this.theme.accent("›")} The answer is 42.`,
              ].join("\n"), 1, 0)
            }
          ],
          selectedIndex: this.showReasoning ? 0 : 1
        });
        if (!selected) {
          feedback = "No changes · Esc closes settings";
          continue;
        }
        const next = selected.value === "shown";
        if (next === this.showReasoning) {
          feedback = "Reasoning text setting unchanged";
          continue;
        }
        try {
          await writeTuiShowReasoning(next);
          this.setShowReasoning(next);
          feedback = `${next ? "All reasoning text shown" : "First thought per turn shown"} · saved to shared Desktop settings`;
        } catch (error) {
          this.addNotice(error instanceof Error ? error.message : String(error), "error");
          feedback = "Could not save the setting · select it to retry";
        }
        continue;
      }

      if (setting.value === "copy-on-select") {
        selectedSettingIndex = 5;
        const selected = await this.showChoice({
          title: "Fullscreen copy on select",
          prompt: "Only applies to fullscreen mode. Releasing a mouse selection copies it to the clipboard.",
          help: "Up/Down choose · Enter save · Esc back",
          items: [
            {
              value: "enabled",
              label: "Enabled",
              description: "Release copies the selection (default)"
            },
            {
              value: "disabled",
              label: "Disabled",
              description: "Selection only highlights; copy manually via /copy or the terminal"
            }
          ],
          selectedIndex: this.copyOnSelect ? 0 : 1
        });
        if (!selected) {
          feedback = "No changes · Esc closes settings";
          continue;
        }
        const next = selected.value === "enabled";
        if (next === this.copyOnSelect) {
          feedback = "Copy on select unchanged";
          continue;
        }
        try {
          await writeCopyOnSelect(next);
          this.setCopyOnSelect(next);
          feedback = `Copy on select ${next ? "enabled" : "disabled"} · saved`;
        } catch (error) {
          this.addNotice(error instanceof Error ? error.message : String(error), "error");
          feedback = "Could not save the setting · select it to retry";
        }
        continue;
      }

      if (setting.value === "tool-call-style") {
        selectedSettingIndex = 6;
        const selected = await this.showChoice({
          title: "Tool call display",
          prompt: "Choose how tool calls appear in the conversation.",
          help: "Up/Down choose · Enter save · Esc back",
          items: [
            {
              value: "regular",
              label: "Regular",
              description: "Show tool input and output in the current multi-line view (default)",
              preview: new Text([
                this.theme.muted("Example tool card"),
                `${this.theme.accent("●")} ${this.theme.bold("Bash")} ${this.theme.muted('rg -n "compact" README.md')}`,
                this.theme.muted('  rg -n "compact" README.md'),
                this.theme.muted("  README.md:42: compact tool display")
              ].join("\n"), 1, 0)
            },
            {
              value: "compact",
              label: "Compact",
              description: "Show each tool call on one line; press Ctrl+O for details",
              preview: new Text([
                this.theme.muted("Example tool card"),
                `${this.theme.success("✓")} ${this.theme.bold("Bash")} ${this.theme.muted('rg -n "compact" README.md · 3 matches · 120ms')}`,
                this.theme.muted("  Ctrl+O to expand")
              ].join("\n"), 1, 0)
            },
            {
              value: "ultra",
              label: "Ultra-compact",
              description: "Show only tool names, status and available token usage; Ctrl+O opens details",
              preview: new Text([
                this.theme.muted("Example tool card"),
                `${this.theme.success("✓")} ${this.theme.bold("Bash")} ${this.theme.muted("· complete · in 1.2K · out 3.4K · thinking 8.1K tokens")}`,
                this.theme.muted("  token usage unavailable when the runtime provides no per-tool telemetry")
              ].join("\n"), 1, 0)
            }
          ],
          selectedIndex: this.toolCallStyle === "ultra" ? 2 : this.toolCallStyle === "compact" ? 1 : 0
        });
        if (!selected) {
          feedback = "No changes · Esc closes settings";
          continue;
        }
        const next = selected.value as ToolCallStyle;
        if (next === this.toolCallStyle) {
          feedback = "Tool call display unchanged";
          continue;
        }
        try {
          await writeToolCallStyle(next);
          this.setToolCallStyle(next);
          feedback = `Tool call display: ${next === "ultra" ? "ultra-compact" : next} · saved`;
        } catch (error) {
          this.addNotice(error instanceof Error ? error.message : String(error), "error");
          feedback = "Could not save the setting · select it to retry";
        }
        continue;
      }

      selectedSettingIndex = setting.value === "notification-condition" ? 2 : setting.value === "notification-method" ? 1 : 0;
      let next = stored;
      let changedLabel: string;
      let overridden = false;
      if (setting.value === "notification-method") {
        const selected = await this.showChoice({
          title: "Notification delivery",
          prompt: "Select how completed and failed turns notify you.",
          help: "Up/Down choose · Enter save · Esc back",
          items: methods,
          selectedIndex: Math.max(0, methods.findIndex((item) => item.value === stored.method))
        });
        if (!selected) {
          feedback = "No changes · Esc closes settings";
          continue;
        }
        next = { ...stored, method: selected.value as NotificationMethod };
        changedLabel = `Notification delivery: ${next.method}`;
        overridden = methodOverride;
      } else {
        const selected = await this.showChoice({
          title: "When to notify",
          prompt: "Select when completed and failed turns notify you.",
          help: "Up/Down choose · Enter save · Esc back",
          items: conditions,
          selectedIndex: Math.max(0, conditions.findIndex((item) => item.value === stored.condition))
        });
        if (!selected) {
          feedback = "No changes · Esc closes settings";
          continue;
        }
        next = { ...stored, condition: selected.value as NotificationCondition };
        changedLabel = `When to notify: ${next.condition}`;
        overridden = conditionOverride;
      }

      if (next.method === stored.method && next.condition === stored.condition) {
        feedback = `${changedLabel} · unchanged`;
        continue;
      }

      try {
        await writeNotificationSettings(next);
        stored = next;
        this.notifications.setSettings(notificationSettings(process.env, {
          ui: { notifications: stored }
        }));
        feedback = overridden
          ? `${changedLabel} saved · environment override remains active`
          : `${changedLabel} saved`;
      } catch (error) {
        this.addNotice(error instanceof Error ? error.message : String(error), "error");
        feedback = "Could not save the setting · select it to retry";
      }
    }
  }

  private async runFirstRunSetup(manual = false): Promise<void> {
    const access = await readConfiguredModelAccess().catch(() => null);
    const statusHint = access
      ? `Model access is already configured (${access.model}).`
      : "Model access is not configured yet.";

    while (!this.stopped) {
      const items: ChoiceItem[] = [];
      items.push(
        {
          value: "sign-in",
          label: "Sign in (OAuth or API key)",
          description: "Z.AI / BigModel Coding Plan sign-in or a pasted API key"
        },
        {
          value: customProviderHelpCommand,
          label: "Custom provider",
          description: "Add an API-key provider without signing in"
        },
        {
          value: "skip",
          label: "Skip for now",
          description: manual ? "Close setup" : "Start without model access; run /setup or /login later"
        }
      );

      const selected = await this.showChoice({
        title: manual ? "ZCode setup" : "Welcome to ZCode CLI",
        prompt: manual ? statusHint : `Set up model access to get started. ${statusHint}`,
        help: "Up/Down choose · Enter select · Esc skip",
        items
      });
      if (!selected || selected.value === "skip") {
        await clearSetupPending().catch(() => {});
        if (!manual && !access) {
          this.addNotice("Setup skipped · run /login or /setup anytime.", "muted");
        }
        return;
      }

      if (selected.value === customProviderHelpCommand) {
        await clearSetupPending().catch(() => {});
        await this.showProviderManager();
        return;
      }

      if (selected.value === "sign-in") await this.submit("/login");

      const finalAccess = await readConfiguredModelAccess().catch(() => null);
      if (finalAccess) {
        await clearSetupPending().catch(() => {});
        this.setLoginRequired(false);
        this.addNotice("Setup complete · model access is configured.", "muted");
        return;
      }
      // Login was attempted but did not produce model access. Loop back to
      // the method selection so the user can try a different approach instead
      // of being dropped out of the wizard.
      this.addNotice("Login did not produce model access · choose another method or skip.", "muted");
    }
  }


  private handleRewindEscape(): void {
    if (this.rewindEscapePending) {
      this.clearRewindEscape();
      void this.showConversationRewind();
      return;
    }

    this.rewindEscapePending = true;
    this.updateActivity(rewindEscapeHint);
    if (this.rewindEscapeTimer) clearTimeout(this.rewindEscapeTimer);
    this.rewindEscapeTimer = setTimeout(() => this.clearRewindEscape(), doubleEscapeTimeoutMs);
    this.rewindEscapeTimer.unref?.();
  }

  private clearRewindEscape(): void {
    if (this.rewindEscapeTimer) {
      clearTimeout(this.rewindEscapeTimer);
      this.rewindEscapeTimer = undefined;
    }
    if (!this.rewindEscapePending) return;
    this.rewindEscapePending = false;
    if (this.activity === rewindEscapeHint) this.updateActivity(undefined);
  }

  private async showConversationRewind(): Promise<void> {
    if (this.rewindFlowActive) return;
    if (!this.options.loadSessionTranscript) {
      this.addNotice("Conversation rewind is unavailable in this runtime.", "warning");
      return;
    }

    this.rewindFlowActive = true;
    try {
      this.updateActivity("loading rewind points…");
      const targets = rewindTargets(await this.options.loadSessionTranscript());
      this.updateActivity(undefined);
      if (targets.length === 0) {
        this.addNotice("There are no previous user inputs to rewind to.", "muted");
        return;
      }

      while (true) {
        const selected = await this.showChoice({
          title: "Rewind conversation",
          prompt: "Choose the user input to return to. It will be restored to the editor.",
          help: "Type to filter · Up/Down choose · Enter continue · Esc cancel",
          items: targets.map((target, index) => ({
            value: target.messageId,
            label: rewindTargetLabel(target.text),
            description: index === 0 ? "Latest input" : `${index + 1} inputs back`,
            payload: target,
            preview: new Text(sanitizeTerminalText(target.text, { preserveSgr: false }), 1, 0)
          }))
        });
        const target = selected?.payload as RewindTarget | undefined;
        if (!target) return;

        this.updateActivity("checking workspace checkpoints…");
        let preview: FileRewindPreview | undefined;
        let previewError: string | undefined;
        if (this.options.previewFileRewind) {
          try {
            preview = fileRewindPreview(await this.options.previewFileRewind(target.checkpointMessageIds));
          } catch (error) {
            previewError = error instanceof Error ? error.message : String(error);
          }
        }
        this.updateActivity(undefined);

        const codeAvailable = Boolean(
          this.options.applyFileRewind && preview?.canApply && preview.safeFiles.length > 0
        );
        const actions: ChoiceItem[] = [
          ...(codeAvailable ? [{
            value: "both",
            label: "Conversation and workspace",
            description: `Restore the conversation and ${preview!.safeFiles.length} checkpointed file${preview!.safeFiles.length === 1 ? "" : "s"}`
          }] : []),
          {
            value: "conversation",
            label: "Conversation only",
            description: "Keep the current workspace files"
          },
          ...(codeAvailable ? [{
            value: "workspace",
            label: "Workspace only",
            description: "Restore checkpointed files without changing the conversation"
          }] : [])
        ];
        const action = await this.showChoice({
          title: "Choose rewind scope",
          prompt: `Return to before: ${rewindTargetLabel(target.text, 72)}`,
          help: "Up/Down choose · Enter rewind · Esc back",
          content: new Text(this.rewindFilePreviewText(preview, previewError), 1, 0),
          items: actions
        });
        if (!action) continue;
        await this.applyConversationRewind(target, action.value as RewindScope);
        return;
      }
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
    } finally {
      this.rewindFlowActive = false;
      if (this.activity?.includes("rewind")) this.updateActivity(undefined);
    }
  }

  private rewindFilePreviewText(preview: FileRewindPreview | undefined, error?: string): string {
    if (error) return this.theme.warning(`Workspace preview unavailable: ${error}`);
    if (!this.options.previewFileRewind || !this.options.applyFileRewind) {
      return this.theme.muted("Workspace rewind is unavailable in this runtime.");
    }
    if (!preview) return this.theme.muted("No workspace checkpoint information is available.");

    const lines: string[] = [];
    if (preview.safeFiles.length > 0) {
      const safeSummary = `${preview.safeFiles.length} checkpointed file${preview.safeFiles.length === 1 ? "" : "s"}`;
      lines.push(preview.canApply
        ? this.theme.success(`${safeSummary} can be restored`)
        : this.theme.muted(`${safeSummary} found`));
      lines.push(...preview.safeFiles.slice(0, 5).map((file) => `  ${file.action ?? "restore"} ${file.path}`));
      if (preview.safeFiles.length > 5) lines.push(`  … ${preview.safeFiles.length - 5} more`);
    } else {
      lines.push(this.theme.muted("No checkpointed file changes are available for this input."));
    }
    if (preview.unsafeFiles.length > 0) {
      lines.push(this.theme.warning(
        `${preview.unsafeFiles.length} file${preview.unsafeFiles.length === 1 ? "" : "s"} cannot be restored safely`
      ));
      lines.push(...preview.unsafeFiles.slice(0, 3).map((file) => (
        `  ${file.path} · ${file.reason ?? "unsafe"}`
      )));
    }
    if (preview.ignoredFiles.length > 0) {
      lines.push(this.theme.warning(
        `${preview.ignoredFiles.length} Bash/terminal file change${preview.ignoredFiles.length === 1 ? " is" : "s are"} not checkpointed`
      ));
    }
    return lines.join("\n");
  }

  private async applyConversationRewind(target: RewindTarget, scope: RewindScope): Promise<void> {
    let workspaceApplied = false;
    this.updateActivity("rewinding…");
    try {
      if (scope === "workspace" || scope === "both") {
        if (!this.options.applyFileRewind) throw new Error("Workspace rewind is unavailable.");
        const result = await this.options.applyFileRewind(target.checkpointMessageIds);
        if (!isRecord(result) || result.applied !== true) {
          throw new Error(responseText(result) ?? "Workspace files could not be rewound safely.");
        }
        workspaceApplied = true;
      }

      if (scope === "conversation" || scope === "both") {
        const result = await this.options.submitPrompt(rewindCommand("conversation", target.messageId), {
          inputId: `input_${crypto.randomUUID()}`,
          queryId: `query_${crypto.randomUUID()}`,
          onEvent: (event) => this.onEvent(event)
        });
        await this.handleResult(result, false);
        const transcript = await this.options.loadSessionTranscript?.();
        if (rewindTargets(transcript).some((message) => message.messageId === target.messageId)) {
          throw new Error("The runtime did not apply the requested conversation rewind.");
        }
        const restored = restoredMessages(transcript);
        this.clearTranscriptProjection();
        this.lastAssistantText = "";
        this.turnAssistantText = "";
        this.restoreTranscript(restored);
        if (this.transcript.blockCount > 0) this.enterSessionRail(true);
        this.editor.setText(target.text);
      }

      const label = scope === "both"
        ? "Conversation and workspace rewound. The selected input was restored to the editor."
        : scope === "conversation"
          ? "Conversation rewound. The selected input was restored to the editor."
          : "Workspace files rewound. Conversation history was kept.";
      this.addNotice(label, "muted");
      await this.refreshRuntimeState();
      void this.refreshGoal();
      void this.refreshSessionUsage();
      this.updateMetadata();
      this.ui.requestRender(true);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        workspaceApplied && scope === "both"
          ? `Workspace files were rewound, but conversation rewind failed: ${detail}`
          : detail,
        { cause: error }
      );
    } finally {
      this.updateActivity(undefined);
    }
  }

  private shortcutAvailable(): boolean {
    if (this.settingSwitchInFlight) return false;
    if (this.activeSubmissions === 0) return true;
    this.addNotice("Wait for the active turn or press Ctrl+C before switching settings.", "warning");
    return false;
  }

  private async switchMode(): Promise<void> {
    if (!this.shortcutAvailable()) return;
    await this.applyModeShortcut(nextMode(this.mode));
  }

  private async applyModeShortcut(requestedMode: Mode, announce = false): Promise<void> {
    if (this.settingSwitchInFlight) return;
    if (!this.options.setMode) {
      this.addNotice("Mode switching is unavailable in this runtime.", "warning");
      return;
    }
    this.settingSwitchInFlight = true;
    this.executionStateRevision++;
    try {
      const result = await this.options.setMode(requestedMode);
      this.applyExecutionState(result);
      this.updateMetadata();
      if (announce) this.addNotice(`Mode switched to ${this.mode}.`, "muted");
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
    } finally {
      this.settingSwitchInFlight = false;
      this.executionStateRevision++;
      this.scheduleRuntimeRefresh(0);
    }
  }

  private applyExecutionState(value: unknown): void {
    if (!isRecord(value)) return;
    if (typeof value.mode === "string") this.mode = value.mode;
    if (typeof value.planEnabled === "boolean") this.planEnabled = value.planEnabled;
  }

  private async refreshExecutionState(): Promise<void> {
    if (this.loginRequired || !this.options.readExecutionState) return;
    try {
      this.applyExecutionState(await this.options.readExecutionState());
    } catch (error) {
      this.addNotice(`Could not read execution state: ${error instanceof Error ? error.message : String(error)}`, "warning");
    }
  }

  private async switchPlan(enabled?: boolean): Promise<void> {
    if (!this.shortcutAvailable()) return;
    if (!this.options.setPlanEnabled) {
      this.addNotice("Plan switching is unavailable in this runtime.", "warning");
      return;
    }
    this.settingSwitchInFlight = true;
    this.executionStateRevision++;
    try {
      if (this.options.readExecutionState) this.applyExecutionState(await this.options.readExecutionState());
      this.applyExecutionState(await this.options.setPlanEnabled(enabled ?? !this.planEnabled));
      this.updateMetadata();
      this.addNotice(`Plan ${this.planEnabled ? "enabled" : "disabled"} · permission mode: ${this.mode}.`, "muted");
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
    } finally {
      this.settingSwitchInFlight = false;
      this.executionStateRevision++;
      this.scheduleRuntimeRefresh(0);
    }
  }

  private async switchModel(): Promise<void> {
    if (!this.shortcutAvailable()) return;
    await this.refreshModelOptions();
    const next = nextPickerValue(modelPicker(this.modelOptions, this.model), this.model);
    if (!next) {
      this.addNotice("No alternate model is available.", "muted");
      return;
    }
    await this.switchTransientModel(next);
  }

  private async switchEffort(): Promise<void> {
    if (!this.shortcutAvailable()) return;
    const command = nextPickerCommand(effortPicker(this.effortOptions, this.thoughtLevel), this.thoughtLevel);
    if (!command) {
      this.addNotice("No alternate reasoning effort is available.", "muted");
      return;
    }
    await this.applySettingCommand(command, "effort");
  }

  private async applySettingCommand(command: string, target: SettingTarget): Promise<void> {
    if (this.settingSwitchInFlight) return;
    this.settingSwitchInFlight = true;
    try {
      const result = await this.options.submitPrompt(command, {
        inputId: `input_${crypto.randomUUID()}`,
        queryId: `query_${crypto.randomUUID()}`
      });
      await this.handleResult(result, false, target);
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
    } finally {
      this.settingSwitchInFlight = false;
    }
  }

  private async showMcpPicker(): Promise<boolean> {
    if (!this.options.listMcpServers) return false;
    try {
      const picker = mcpPicker(await this.options.listMcpServers());
      if (picker.items.length === 0) {
        this.addNotice("No MCP servers configured.", "muted");
        return true;
      }
      return await this.showCommandPicker(
        "MCP servers",
        "Enter connects a disconnected server or disconnects a connected server.",
        picker
      );
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
      return true;
    }
  }

  private renderWorkflowPanel(value: Record<string, unknown>): void {
    this.workflowPanel = value;
    const text = sanitizeTerminalText(formatWorkflowPanel(value), { preserveSgr: false });
    if (this.workflowView) this.workflowView.setText(text);
    else {
      this.workflowView = new Markdown(text, 1, 0, this.theme.markdown);
      this.transcript.addBlock(this.workflowView);
    }
    this.ui.requestRender();
  }

  private async showWorkflowPanel(value: Record<string, unknown>): Promise<void> {
    this.renderWorkflowPanel(value);
    const picker = workflowRunPicker(value);
    if (picker.items.length === 0) return;
    const selected = await this.showChoice({
      title: "Workflow runs",
      prompt: "Select a run to inspect or manage.",
      items: picker.items.map((item) => ({ ...item, payload: item.command })),
      selectedIndex: picker.selectedIndex
    });
    if (typeof selected?.payload !== "string") return;
    await this.manageWorkflow(selected.payload);
  }

  private async manageWorkflow(runId: string): Promise<void> {
    let panel = this.workflowPanel;
    if (this.options.refreshWorkflowPanel) {
      const refreshed = await this.options.refreshWorkflowPanel({ runId });
      if (isRecord(refreshed)) panel = refreshed;
    }
    if (!panel) return;
    this.renderWorkflowPanel(panel);

    while (true) {
      const status = workflowStatus(panel, runId);
      const items: ChoiceItem[] = [];
      if (this.options.refreshWorkflowPanel) {
        items.push({ value: "refresh", label: "Refresh", description: "Reload workflow state" });
      }
      if (this.options.stopWorkflow && !isTerminalWorkflowStatus(status)) {
        items.push({ value: "stop", label: "Stop workflow", description: `Current status: ${status ?? "unknown"}` });
      }
      items.push({ value: "close", label: "Close", description: "Return to the prompt" });
      const action = await this.showChoice({
        title: `Workflow · ${runId}`,
        prompt: `Status: ${status ?? "unknown"}.`,
        items
      });
      if (!action || action.value === "close") return;
      try {
        const next = action.value === "stop"
          ? await this.options.stopWorkflow?.({ runId })
          : await this.options.refreshWorkflowPanel?.({ runId });
        if (isRecord(next)) {
          panel = next;
          this.renderWorkflowPanel(panel);
        }
      } catch (error) {
        this.addNotice(error instanceof Error ? error.message : String(error), "error");
        return;
      }
    }
  }

  private async refreshWorkflowFromEvent(): Promise<void> {
    if (this.workflowRefreshInFlight || !this.workflowPanel || !this.options.refreshWorkflowPanel) return;
    const runId = workflowSelectedRunId(this.workflowPanel);
    if (!runId) return;
    this.workflowRefreshInFlight = true;
    try {
      const refreshed = await this.options.refreshWorkflowPanel({ runId });
      if (isRecord(refreshed)) this.renderWorkflowPanel(refreshed);
    } catch {
      // The next workflow event can retry the projection refresh.
    } finally {
      this.workflowRefreshInFlight = false;
    }
  }

  private async showDiffBrowser(): Promise<void> {
    if (this.activeSubmissions > 0) {
      this.addNotice("Wait for the active turn or press Ctrl+C before opening diff.", "warning");
      return;
    }
    const workspace = await readWorkspaceDiff(this.workspaceDirectory);
    const sources = diffBrowserSources(workspace, this.turnDiffs.snapshots());

    while (true) {
      const sourceChoice = await this.showChoice({
        title: "Diff",
        prompt: "Select current workspace changes or a completed turn.",
        items: sources.map((source) => ({
          value: source.id,
          label: source.label,
          description: source.description,
          payload: source
        }))
      });
      if (!sourceChoice) return;
      const source = sourceChoice.payload as DiffBrowserSource | undefined;
      if (!source) return;
      if (source.files.length === 0) {
        this.addNotice(source.id === "current" ? "Working tree is clean." : "No file changes in this turn.", "muted");
        continue;
      }

      let selectedFileIndex = 0;
      while (true) {
        const fileChoice = await this.showChoice({
          title: `Diff · ${source.label}`,
          prompt: source.description,
          selectedIndex: selectedFileIndex,
          items: source.files.map((file, index) => ({
            value: String(index),
            label: file.filePath,
            description: diffFileDescription(file),
            payload: index,
            preview: new FileDiffView(this.theme, {
              toolName: "Diff",
              state: "complete",
              diffs: [file]
            })
          }))
        });
        if (!fileChoice || typeof fileChoice.payload !== "number") break;
        selectedFileIndex = fileChoice.payload;

        let page = 0;
        while (true) {
          const file = source.files[selectedFileIndex];
          if (!file) break;
          const pageSize = Math.max(4, this.ui.terminal.rows - 18);
          const content = new DiffDetailPage(this.theme, file, page, pageSize);
          const pages = content.pageCount(Math.max(1, this.ui.terminal.columns));
          page = Math.min(page, pages - 1);
          const action = await this.showChoice({
            title: `Diff · ${file.filePath}`,
            prompt: diffFileDescription(file),
            content,
            items: [
              ...(page > 0 ? [{ value: "page-prev", label: "Previous page" }] : []),
              ...(page + 1 < pages ? [{ value: "page-next", label: "Next page" }] : []),
              ...(selectedFileIndex > 0 ? [{ value: "file-prev", label: "Previous file" }] : []),
              ...(selectedFileIndex + 1 < source.files.length ? [{ value: "file-next", label: "Next file" }] : []),
              { value: "back", label: "Back to files" },
              { value: "close", label: "Close diff" }
            ]
          });
          if (!action || action.value === "back") break;
          if (action.value === "close") return;
          if (action.value === "page-prev") page = Math.max(0, page - 1);
          if (action.value === "page-next") page = Math.min(pages - 1, page + 1);
          if (action.value === "file-prev") {
            selectedFileIndex = Math.max(0, selectedFileIndex - 1);
            page = 0;
          }
          if (action.value === "file-next") {
            selectedFileIndex = Math.min(source.files.length - 1, selectedFileIndex + 1);
            page = 0;
          }
        }
      }
    }
  }

  private async showContextDetails(): Promise<void> {
    const initial = await this.readContextDetailData();
    await this.showChoice({
      title: "Context",
      prompt: "Context pressure, cache health, and prompt composition. Exact cache tokens are kept separate from estimates.",
      content: new ContextDetailView(
        this.theme,
        initial.usage,
        initial.trend,
        () => this.readContextDetailData(),
        () => this.ui.requestRender()
      ),
      items: [{ value: "close", label: "Close" }]
    });
  }

  private async readContextDetailData(): Promise<ContextDetailRefreshData> {
    await Promise.all([this.refreshRuntimeState(), this.refreshSessionUsage()]);
    let usage: RuntimeContextUsage | undefined = this.runtimeProjection?.contextUsage;
    let trend: ContextCacheTrend | undefined;
    let transcript: unknown;
    if (this.options.loadSessionTranscript) {
      try {
        transcript = await this.options.loadSessionTranscript();
      } catch {}
    }
    if (this.options.loadSessionContextMessages) {
      try {
        const rawContextMessages = await this.options.loadSessionContextMessages();
        const activeIds = new Set(
          restoredMessages(transcript).flatMap((message) => message.messageId ? [message.messageId] : [])
        );
        trend = extractContextCacheTrend(
          rawContextMessages,
          activeIds.size > 0 ? activeIds : findActiveBranchMessageIds(rawContextMessages)
        );
        if (usage && trend) {
          usage = {
            ...usage,
            cache: {
              ...usage.cache,
              latestHitRate: usage.cache?.latestHitRate ?? trend.wholeTree.latestHitRate,
              hitRate: trend.wholeTree.hitRate ?? usage.cache?.hitRate,
              hitRateRequestCount: trend.wholeTree.requests,
              totalInputTokens: trend.wholeTree.inputTokens,
              totalCacheReadTokens: trend.wholeTree.cacheReadTokens,
              totalCacheWriteTokens: trend.wholeTree.cacheWriteTokens
            }
          };
        }
      } catch {}
    }
    if (usage && usage.breakdown.length === 0 && transcript !== undefined) {
      const breakdown = estimateTranscriptContextBreakdown(transcript);
      if (breakdown.length > 0) usage = { ...usage, breakdown };
    }
    return { usage, trend };
  }

  private async showStatusDetails(): Promise<void> {
    await Promise.all([this.refreshRuntimeState(), this.refreshSessionUsage(), this.refreshGoal()]);
    const mcpSummary = await this.readMcpSummary();
    await this.showChoice({
      title: "Status",
      prompt: "Detailed session information. The compact statusline remains intentionally minimal.",
      content: new StatusDetailView(this.theme, {
        cliVersion: this.distributionVersion,
        version: this.options.version,
        model: this.model,
        mode: this.mode,
        planEnabled: this.planEnabled,
        effort: this.thoughtLevel,
        workspace: this.workspaceDirectory,
        branch: this.workspaceGitBranch,
        locale: this.options.locale,
        developerMode: this.options.developerMode,
        projection: this.runtimeProjection,
        metrics: this.sessionMetrics,
        goal: this.goal,
        openTodos: this.todos.filter((todo) => todo.status !== "completed").length,
        mcpSummary
      }),
      items: [{ value: "close", label: "Close" }]
    });
  }

  /**
   * Bare `/help` renders the merged command list (runtime-provided + TUI-local).
   * `/help <command>` still forwards to the runtime, which owns per-command details.
   */
  private async showHelpSummary(): Promise<void> {
    const commands = this.autocompleteCommands().slice().sort((a, b) => a.name.localeCompare(b.name));
    const lines = commands.map(command => {
      const rawHint = command.argumentHint?.trim() ?? "";
      const hint = rawHint ? ` ${rawHint.startsWith("[") ? rawHint : `[${rawHint}]`}` : "";
      return `- /${command.name}${hint}: ${command.description}`;
    });
    await this.showChoice({
      title: "Help",
      prompt: "All slash commands — runtime-provided and TUI-local.",
      content: new HelpSummaryView(this.theme, lines, "Use /help <command> for runtime command details. Custom plugin commands live under /plugins."),
      items: [{ value: "close", label: "Close" }]
    });
  }

  private async showQuotaDetails(): Promise<void> {
    const result = await loadCurrentQuotaOverview();
    if (!result.ok) {
      if (result.reason === "no-oauth-session") {
        this.addNotice("No shared OAuth session for quota — sign in with /login first.", "warning");
      } else if (result.reason === "secure-storage-unavailable") {
        this.addNotice("Could not read the existing sign-in from secure credential storage. Check that the system keychain is available; signing in again is not required.", "warning");
      } else {
        this.addNotice(`Quota request failed: ${result.detail ?? "unknown error"}`, "warning");
      }
      return;
    }
    const overview = result.overview;
    if (overview.plans.length === 0 && overview.balances.length === 0) {
      this.addNotice("No plan balances on this account for the signed-in session.", "warning");
      return;
    }
    await this.showChoice({
      title: "Quota",
      prompt: "Live plan balances for the signed-in account. The compact statusline stays minimal.",
      content: new QuotaView(this.theme, overview, new Date().toLocaleTimeString("en-US")),
      items: [{ value: "close", label: "Close" }]
    });
  }

  /**
   * `/rename <title>`: persists a user-owned session title through the
   * runtime's setCustomSessionTitle capability, so the runtime's own title
   * generator will not replace it later. Older runtimes without the bridge
   * keep the previous title and say so.
   */
  private async handleSessionRename(title: string): Promise<void> {
    if (!this.options.setCustomSessionTitle) {
      this.addNotice("Session renaming is unavailable in this runtime.", "warning");
      return;
    }
    if (!this.sessionId) {
      this.addNotice("No active session to rename yet.", "warning");
      return;
    }
    if (!title) {
      this.addNotice("Usage: /rename <new title>", "muted");
      return;
    }
    try {
      await this.options.setCustomSessionTitle({ title });
    } catch (error) {
      this.addNotice(
        `Rename failed: ${error instanceof Error ? error.message : String(error)}`,
        "error"
      );
      return;
    }
    this.sessionTerminalTitle = title;
    this.sessionTitleEmitted = true;
    this.refreshSessionTerminalTitle();
    this.addNotice(`Session renamed to: ${title}`, "muted");
  }

  private async readMcpSummary(): Promise<string | undefined> {
    if (!this.options.listMcpServers) return undefined;
    try {
      const value = await this.options.listMcpServers();
      if (!isRecord(value)) return undefined;
      const counts = new Map<string, number>();
      for (const server of Object.values(value)) {
        const status = isRecord(server) ? asString(server.status) ?? "unknown" : "unknown";
        counts.set(status, (counts.get(status) ?? 0) + 1);
      }
      return [...counts.entries()].map(([status, count]) => `${count} ${status}`).join(" · ") || "none configured";
    } catch {
      return "unavailable";
    }
  }

  private async showSessionPicker(): Promise<void> {
    if (this.activeSubmissions > 0 || this.turnAbortController) {
      this.addNotice("Wait for the active turn or press Ctrl+C before switching sessions.", "warning");
      return;
    }
    const currentSessionId = this.options.getMainSessionId?.();
    const cliDbPath = await this.options.readSessionDatabasePath?.();
    if (this.options.readSessionDatabasePath && !cliDbPath) {
      this.addNotice("Session browsing is unavailable for this session store.", "muted");
      return;
    }
    const sessions = listRecentSessions({
      cliDbPath,
      excludeIds: currentSessionId ? new Set([currentSessionId]) : undefined
    });
    if (sessions.length === 0) {
      this.addNotice("No past sessions found in the shared session store.", "muted");
      return;
    }
    const currentDirectory = this.workspaceDirectory;
    const selected = await this.showChoice({
      title: "Sessions",
      prompt: `${sessions.length} recent session${sessions.length === 1 ? "" : "s"} · Enter resumes in place`,
      help: "Type to filter by title, directory or id · Up/Down choose · Ctrl+O details · Enter resume · Esc cancel",
      filterMode: "substring",
      items: sessions.map((session) => sessionChoiceItem(session, currentDirectory))
    });
    if (!selected) return;
    if (selected.value === currentSessionId) {
      this.addNotice("This session is already active.", "muted");
      return;
    }
    await this.submit(`/resume ${selected.value}`);
  }

  private async showManagedWorktrees(): Promise<void> {
    if (!this.options.listManagedWorktrees || !this.options.restartTuiAtDirectory) {
      this.addNotice("Managed Worktrees are unavailable in this runtime.", "muted");
      return;
    }
    let worktrees: TuiManagedWorktree[];
    try {
      worktrees = await this.options.listManagedWorktrees(this.workspaceDirectory);
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
      return;
    }
    if (worktrees.length === 0) {
      this.addNotice("No managed Worktrees in this repository. Use /new to create one.", "muted");
      return;
    }
    const selected = await this.showChoice({
      title: "Managed Worktrees",
      prompt: "Select a Worktree to open in a new session.",
      help: "Up/Down choose · Enter open · Esc cancel",
      items: worktrees.map((worktree) => ({
        value: worktree.bucket,
        label: `Worktree ${worktree.bucket}`,
        description: [
          worktree.branch ?? `detached at ${worktree.head.slice(0, 7)}`,
          worktree.dirty ? "uncommitted changes" : "clean"
        ].join(" · "),
        preview: new Text(worktree.path, 1, 0),
        payload: worktree
      }))
    });
    if (!selected) return;
    const worktree = selected.payload as TuiManagedWorktree | undefined;
    if (!worktree) return;
    this.pendingRestartDirectory = worktree.cwd ?? worktree.path;
    this.addNotice(`Starting a new session in Worktree ${worktree.bucket}.`, "muted");
    this.stop();
  }

  private async showBackgroundTasks(): Promise<void> {
    while (true) {
      await this.refreshRuntimeState();
      const jobs = [...(this.runtimeProjection?.backgroundJobs ?? [])]
        .sort((left, right) => backgroundTaskSortRank(left) - backgroundTaskSortRank(right)
          || (right.startedAt ?? 0) - (left.startedAt ?? 0));
      if (jobs.length === 0) {
        this.addNotice("No background tasks yet. New background work will appear in /tasks.", "muted");
        return;
      }
      const active = jobs.filter(isActiveBackgroundJob).length;
      const attention = jobs.filter((job) => backgroundTaskAttentionStatuses.has(job.status)).length;
      const selected = await this.showChoice({
        title: "Background tasks",
        prompt: [
          active > 0 ? `${active} active` : undefined,
          attention > 0 ? `${attention} need attention` : undefined,
          `${jobs.length} total`
        ].filter(Boolean).join(" · "),
        help: "Type to filter · Up/Down select · Ctrl+O expand activity · Enter manage · Esc return",
        items: jobs.map((job) => ({
          value: job.taskId,
          label: job.description ?? job.command ?? job.toolName ?? job.taskId,
          description: [
            job.status.replaceAll("_", " "),
            backgroundTaskKindLabel(job),
            job.taskId,
            job.pid ? `pid ${job.pid}` : undefined
          ].filter(Boolean).join(" · "),
          preview: new Text(this.backgroundTaskDetail(job), 1, 0),
          payload: job
        }))
      });
      if (!selected) return;
      const outcome = await this.showBackgroundTaskDetail(selected.value);
      if (outcome === "close") return;
    }
  }

  private async showBackgroundTaskDetail(taskId: string): Promise<"back" | "close"> {
    while (true) {
      await this.refreshRuntimeState();
      const job = this.runtimeProjection?.backgroundJobs.find((candidate) => candidate.taskId === taskId);
      if (!job) {
        this.addNotice(`Background task ${taskId} is no longer available.`, "warning");
        return "back";
      }
      const active = isActiveBackgroundJob(job);
      const canMessage = job.taskKind === "local_agent" && job.status !== "running_elsewhere"
        && job.status !== "owner_unknown" && Boolean(this.options.sendBackgroundTaskMessage);
      const canStop = active && job.cancellable !== false && Boolean(this.options.cancelBackgroundTask);
      const items: ChoiceItem[] = [
        ...(canMessage
          ? active
            ? [{
              value: "message",
              label: "Message agent",
              description: "Send guidance to this task"
            }]
            : [
              {
                value: "resume",
                label: "Resume agent",
                description: "Continue from the saved child session"
              },
              {
                value: "resume-with-instructions",
                label: "Resume with instructions",
                description: "Continue the saved child session with custom guidance"
              }
            ]
          : []),
        ...(canMessage && active ? [{
          value: "restart",
          label: "Restart agent",
          description: "Stop this run and resume from the saved child session"
        }] : []),
        ...(canStop ? [{ value: "stop", label: "Stop task", description: "Request cancellation" }] : []),
        ...(!active && job.taskKind === "local_bash" && job.command ? [{
          value: "prepare-rerun",
          label: "Prepare rerun",
          description: "Place a reviewed rerun request in the editor"
        }] : []),
        ...(job.taskKind === "local_workflow" && this.options.refreshWorkflowPanel ? [{
          value: "workflow",
          label: "Open workflow run",
          description: "Inspect phases, events and workflow controls"
        }] : []),
        { value: "refresh", label: "Refresh task", description: "Read the latest status and output" },
        { value: "back", label: "Back to tasks", description: "Choose another background task" },
        { value: "close", label: "Close task center", description: "Return to the prompt" }
      ];
      const action = await this.showChoice({
        title: `${backgroundTaskKindLabel(job)} task · ${job.taskId}`,
        prompt: job.blocked
          ? job.blockedReason ?? "This task is blocked."
          : `Status: ${job.status.replaceAll("_", " ")}.`,
        contentLabel: "Task activity",
        content: new Text(this.backgroundTaskDetail(job), 1, 0),
        items
      });
      if (!action || action.value === "back") return "back";
      if (action.value === "close") return "close";
      if (action.value === "refresh") continue;
      if (action.value === "stop") {
        await this.stopBackgroundTask(job.taskId, job);
        continue;
      }
      if (action.value === "resume" && !active) {
        await this.messageBackgroundTask(job, defaultBackgroundResumeMessage);
        continue;
      }
      if (action.value === "message" || action.value === "resume-with-instructions" || action.value === "restart") {
        const restart = action.value === "restart";
        const customResume = action.value === "resume-with-instructions";
        const message = await this.showTextPrompt({
          title: restart
            ? "Restart background agent"
            : customResume ? "Resume background agent with instructions" : "Message background agent",
          prompt: restart
            ? `Describe what ${job.agentId ?? job.taskId} should continue or repair after restart.`
            : customResume
            ? `Describe what ${job.agentId ?? job.taskId} should continue or repair.`
            : `Send guidance to ${job.agentId ?? job.taskId}.`
        });
        if (message?.trim()) await this.messageBackgroundTask(job, message.trim(), restart);
        continue;
      }
      if (action.value === "prepare-rerun" && job.command) {
        this.editor.setText([
          "Run this command again in the background and report when it finishes:",
          "",
          job.command
        ].join("\n"));
        this.addNotice(`Prepared a rerun request for ${job.taskId}. Review it, then press Enter.`, "muted");
        return "close";
      }
      if (action.value === "workflow" && this.options.refreshWorkflowPanel) {
        try {
          const panel = await this.options.refreshWorkflowPanel({ runId: job.taskId });
          if (isRecord(panel)) await this.showWorkflowPanel(panel);
        } catch (error) {
          this.addNotice(error instanceof Error ? error.message : String(error), "error");
        }
      }
    }
  }

  private async showActivityDetails(): Promise<void> {
    await this.refreshRuntimeState();
    const state = {
      projection: this.runtimeProjection,
      todos: this.todos,
      todoGroups: this.todoGroups
    };
    const detail = new RuntimeActivityView(this.theme, true);
    detail.update(state);
    if (detail.render(Math.max(1, this.ui.terminal.columns)).length <= 1) {
      this.addNotice("No active tools or open tasks.", "muted");
      return;
    }
    await this.showChoice({
      title: "Current activity",
      prompt: "Review active tools, background work and open tasks.",
      contentLabel: "Activity",
      content: detail,
      items: [{ value: "close", label: "Close" }]
    });
  }

  private backgroundTaskDetail(job: RuntimeBackgroundJob): string {
    const safe = (value: string | undefined): string | undefined => value
      ? sanitizeTerminalText(value, { preserveSgr: false })
      : undefined;
    const stderr = safe(job.stderrTail);
    const terminalId = safe(job.terminalId);
    const outputPath = safe(job.outputPath);
    const taskEntries = this.backgroundTaskEvents.entries(job.taskId);
    const persistedOutput = job.outputPath
      && !job.outputTail
      && !job.stdoutTail
      && !taskEntries.some((entry) => entry.kind === "assistant")
      ? readBackgroundTaskOutput(job.outputPath)
      : undefined;
    const conversation = taskEntries.flatMap((entry): string[] => {
      const label = entry.kind === "user" ? "You"
        : entry.kind === "assistant" ? "Agent"
          : entry.kind === "error" ? "Error"
            : "Update";
      const text = safe(entry.text);
      if (!text) return [];
      const line = `${label}: ${text}`;
      return [entry.kind === "error" ? this.theme.error(line) : line];
    });
    const lines = [
      safe(job.description),
      safe(job.prompt),
      safe(job.command),
      [
        backgroundTaskKindLabel(job),
        job.agentId && job.agentId !== job.taskId ? `agent ${safe(job.agentId)}` : undefined,
        job.childSessionId ? `session ${safe(job.childSessionId)}` : undefined,
        job.pid ? `pid ${job.pid}` : undefined,
        terminalId ? `terminal ${terminalId}` : undefined,
        job.outputBytes !== undefined ? `${job.outputBytes.toLocaleString()} output bytes` : undefined
      ].filter(Boolean).join(" · "),
      outputPath ? `Output: ${outputPath}` : undefined,
      job.outputTruncated ? "Output is truncated" : undefined,
      job.error ? this.theme.error(`Error: ${safe(job.error)}`) : undefined,
      safe(job.stdoutTail),
      stderr ? this.theme.error(stderr) : undefined,
      safe(job.outputTail),
      ...(persistedOutput ? [
        "",
        this.theme.bold("Saved task result"),
        persistedOutput.truncated ? this.theme.muted("Showing the latest 64 KiB") : undefined,
        safe(persistedOutput.text)
      ] : []),
      ...(conversation.length > 0 ? ["", this.theme.bold("Task activity"), ...conversation] : [])
    ].filter((line): line is string => Boolean(line));
    return sanitizeTerminalText(lines.join("\n"), { preserveSgr: true });
  }

  private async sendTaskCommand(command: string, resume: boolean): Promise<void> {
    const value = command.trim();
    const separator = value.search(/\s/u);
    const taskId = separator < 0 ? value : value.slice(0, separator);
    const suppliedMessage = separator < 0 ? "" : value.slice(separator).trim();
    if (!taskId) {
      this.addNotice(`Usage: /tasks ${resume ? "resume" : "message"} <task-id> ${resume ? "[instructions]" : "<message>"}`, "muted");
      return;
    }
    await this.refreshRuntimeState();
    const job = this.runtimeProjection?.backgroundJobs.find((candidate) => candidate.taskId === taskId);
    if (!job) {
      this.addNotice(`No background task found with ID ${taskId}.`, "warning");
      return;
    }
    const message = suppliedMessage || (resume ? defaultBackgroundResumeMessage : "");
    if (!message) {
      this.addNotice(`Usage: /tasks message ${taskId} <message>`, "muted");
      return;
    }
    await this.messageBackgroundTask(job, message, resume && isActiveBackgroundJob(job));
  }

  private async messageBackgroundTask(
    job: RuntimeBackgroundJob,
    message: string,
    restart = false
  ): Promise<void> {
    if (job.taskKind !== "local_agent") {
      this.addNotice(`${backgroundTaskKindLabel(job)} tasks cannot receive messages.`, "warning");
      return;
    }
    if (job.status === "running_elsewhere" || job.status === "owner_unknown") {
      this.addNotice(`Cannot message this agent: ${job.status.replaceAll("_", " ")}.`, "warning");
      return;
    }
    if (!this.options.sendBackgroundTaskMessage) {
      this.addNotice("Background agent messaging is unavailable in this runtime.", "warning");
      return;
    }
    this.backgroundTaskEvents.recordUserMessage(job.taskId, message);
    this.updateActivity(restart && isActiveBackgroundJob(job)
      ? "restarting background agent…"
      : isActiveBackgroundJob(job) ? "sending task message…" : "resuming background agent…");
    try {
      const result = await this.options.sendBackgroundTaskMessage({
        taskId: job.taskId,
        message,
        summary: message.replace(/\s+/gu, " ").trim().slice(0, 200),
        restart, executionId: job.executionId
      });
      const record = isRecord(result) ? result : undefined;
      const status = asString(record?.status);
      const detail = asString(record?.message)
        ?? asString(record?.delivery)?.replaceAll("_", " ")
        ?? "Message delivered.";
      if (status === "failed") throw new Error(asString(record?.error) ?? detail);
      this.backgroundTaskEvents.recordSystemMessage(job.taskId, detail);
      this.addNotice(detail, "muted");
      // Surface the side-channel action to the coordinator through the main
      // conversation (steer while a turn is running, new input otherwise) so
      // the model can wait on the task instead of finalizing without it.
      await this.notifyTaskCoordinator(job, restart, message);
      await this.refreshRuntimeState();
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.backgroundTaskEvents.recordSystemMessage(job.taskId, detail, true);
      this.addNotice(`${restart ? "Restart" : "Message"} for ${job.taskId} failed: ${detail}`, "error");
    } finally {
      this.updateActivity(undefined);
    }
  }

  private async notifyTaskCoordinator(
    job: RuntimeBackgroundJob,
    restart: boolean,
    message: string
  ): Promise<void> {
    const coordinatorNotice = taskCoordinatorNotice(job, restart, message);
    let failure: string | undefined;
    try {
      const accepted = await this.submit(coordinatorNotice, {
        ...protectSubmission(coordinatorNotice),
        recordHistory: false,
        suppressCompletionNotification: true
      });
      if (accepted === true) return;
      failure = "the coordinator notice was not accepted";
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    const detail = `Task action succeeded, but ${failure}.`;
    this.backgroundTaskEvents.recordSystemMessage(job.taskId, detail, true);
    this.addNotice(detail, "warning");
  }

  private async stopBackgroundTask(taskId: string, selected?: RuntimeBackgroundJob): Promise<void> {
    if (!taskId) {
      this.addNotice("Usage: /tasks stop <task-id>", "muted");
      return;
    }
    if (!this.options.cancelBackgroundTask) {
      this.addNotice("Background task cancellation is unavailable in this runtime.", "warning");
      return;
    }
    const job = selected ?? this.runtimeProjection?.backgroundJobs.find((candidate) => candidate.taskId === taskId);
    if (job && !isActiveBackgroundJob(job)) {
      this.addNotice(`Background task ${taskId} is already ${job.status}.`, "muted");
      return;
    }
    if (job?.cancellable === false) {
      this.addNotice(`Background task ${taskId} cannot be cancelled.`, "warning");
      return;
    }
    if (job && this.runtimeProjection) {
      this.runtimeProjection = {
        ...this.runtimeProjection,
        backgroundJobs: this.runtimeProjection.backgroundJobs.map((candidate) => candidate.taskId === taskId
          ? { ...candidate, cancelRequestedAt: Date.now() }
          : candidate)
      };
      this.updateRuntimeActivity();
    }
    try {
      await this.options.cancelBackgroundTask(taskId, job?.executionId);
      await this.refreshRuntimeState();
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
    }
  }

  private async showChoice(options: Parameters<typeof choose>[3]): Promise<ChoiceItem | null> {
    this.choiceDepth += 1;
    try {
      return await choose(this.ui, this.choiceHost, this.theme, options);
    } finally {
      this.choiceDepth = Math.max(0, this.choiceDepth - 1);
      if (this.choiceDepth === 0) this.focusEditor();
      this.ui.requestRender();
    }
  }

  private async showTextPrompt(options: Parameters<typeof promptText>[3]): Promise<string | null> {
    this.choiceDepth += 1;
    try {
      return await promptText(this.ui, this.choiceHost, this.theme, {
        ...options,
        isTerminalFocused: () => this.terminalFocus !== "unfocused"
      });
    } finally {
      this.choiceDepth = Math.max(0, this.choiceDepth - 1);
      if (this.choiceDepth === 0) this.focusEditor();
      this.ui.requestRender();
    }
  }

  private async showForm(options: Parameters<typeof promptForm>[3]): ReturnType<typeof promptForm> {
    this.choiceDepth += 1;
    try {
      return await promptForm(this.ui, this.choiceHost, this.theme, options);
    } finally {
      this.choiceDepth = Math.max(0, this.choiceDepth - 1);
      if (this.choiceDepth === 0) this.focusEditor();
      this.ui.requestRender();
    }
  }

  private async copySelectionOrLastResponse(): Promise<void> {
    const fullscreen = this.fullscreenAltScreen;
    if (fullscreen?.hasActiveSelection()) {
      await fullscreen.copyActiveSelectionToClipboard();
      return;
    }

    const text = this.transcript.selectedText() ?? this.lastAssistantText;
    if (!text) {
      this.addNotice("There is no assistant response to copy.", "muted");
      return;
    }
    if (!this.options.writeClipboardText) {
      this.addNotice("Clipboard support is unavailable in this runtime.", "warning");
      return;
    }
    try {
      await this.options.writeClipboardText(text);
      this.addNotice(this.transcript.selectedText() ? "Copied the selected transcript block." : "Copied the latest assistant response.", "muted");
    } catch (error) {
      this.addNotice(error instanceof Error ? error.message : String(error), "error");
    }
  }

  private async loadHistory(): Promise<void> {
    if (!this.options.recallPreviousInput) return;
    const history: string[] = [];
    for (let skip = 0; skip < 100; skip += 1) {
      try {
        const value = await this.options.recallPreviousInput(skip);
        const text = historyText(value);
        if (!text) break;
        history.push(text);
      } catch {
        break;
      }
    }
    for (const input of history.reverse()) {
      this.rememberEditorHistory(input);
      this.editor.addToHistory(input);
    }
  }

  private async restoreCustomSessionTitle(): Promise<void> {
    try {
      const persistedTitle = await this.options.readCustomSessionTitle?.();
      const title = typeof persistedTitle === "string" ? normalizeSessionTitle(persistedTitle) : "";
      if (!title) return;
      this.sessionTerminalTitle = title;
      this.sessionTitleEmitted = true;
      this.refreshSessionTerminalTitle();
    } catch {
      // Older runtimes and unavailable metadata fall back to the first message.
    }
  }

  private async restoreInitialTranscript(): Promise<void> {
    await this.restoreCustomSessionTitle();
    if (this.options.loadSessionTranscript) {
      try {
        this.restoreTranscript(restoredMessages(await this.options.loadSessionTranscript()));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.addNotice(`Unable to restore session transcript: ${message}`, "warning");
        // Classification of restored notifications degrades to unfiltered;
        // the transcript history itself is unavailable either way.
        this.transcriptNotificationsReady = true;
      }
    } else this.transcriptNotificationsReady = true;
    await this.restoreSessionModel();
  }

  private async restoreSessionModel(): Promise<void> {
    this.sessionModelIssue = undefined;
    try {
      const saved = await this.options.readSessionModel?.();
      if (!isRecord(saved)) {
        if (this.model === "default") this.model = await this.options.readDefaultModel?.() ?? this.model;
        return;
      }
      if (typeof saved.model === "string") this.model = saved.model;
      this.thoughtLevel = asString(saved.thoughtLevel);
      if (Array.isArray(saved.effortOptions)) this.effortOptions = saved.effortOptions;
      if (isRecord(saved.issue)) this.sessionModelIssue = asString(saved.issue.message);
    } catch (error) {
      this.addNotice(`Unable to inspect the saved session model: ${error instanceof Error ? error.message : String(error)}`, "warning");
    }
  }

  private recoverSessionModel(): Promise<void> {
    if (this.sessionModelRecovery) return this.sessionModelRecovery;
    this.sessionModelRecovery = this.showModelPicker().then(() => {}).finally(() => {
      this.sessionModelRecovery = undefined;
    });
    return this.sessionModelRecovery;
  }

  /** Background quota refresh (ui.quotaStatusline) updates the statusline through this setter. */
  setQuotaStatusPercent(percent: number | undefined): void {
    this.quotaStatusPercent = percent;
    this.updateMetadata();
  }

  private updateMetadata(): void {
    this.editor.planEnabled = this.planEnabled;
    const fields: StatusLineField[] = [
      {
        text: this.theme.muted(`◈ ${this.model}`),
        compactText: this.theme.muted(`◈ ${this.model.slice(this.model.indexOf("/") + 1)}`),
        priority: 100,
        required: true,
        minWidth: 3
      },
      {
        text: this.theme.muted(`◉ ${this.mode}`),
        compactText: this.theme.muted(`◉ ${this.mode}`),
        priority: 100,
        required: true
      }
    ];
    if (this.thoughtLevel) {
      fields.push({
        text: this.theme.muted(`⚡ ${this.thoughtLevel}`),
        compactText: this.theme.muted(`⚡ ${this.thoughtLevel}`),
        priority: 60
      });
    }

    const remaining = contextRemainingPercent(this.sessionMetrics);
    if (remaining !== undefined) {
      const style = remaining <= 10
        ? this.theme.error
        : remaining <= 20
          ? this.theme.warning
          : this.theme.muted;
      fields.push({
        text: style(`ctx ${remaining}% left`),
        compactText: style(`ctx ${remaining}%`),
        priority: 90
      });
    }
    const runtimeCache = this.runtimeProjection?.contextUsage?.cache;
    const runtimeCacheRate = runtimeCache?.latestHitRate ?? runtimeCache?.hitRate;
    const sessionInputTokens = this.sessionMetrics.inputTokens;
    const sessionCacheReadTokens = this.sessionMetrics.cacheReadTokens;
    const sessionCacheRate = sessionInputTokens !== undefined && sessionInputTokens > 0 && sessionCacheReadTokens !== undefined
      ? sessionCacheReadTokens / sessionInputTokens
      : undefined;
    // Prefer the projection once it exists; its cache fields are refreshed from
    // the same raw messages used by /context. Do not briefly show a stale 0%
    // while that projection is still warming up.
    const useSessionFallback = !this.options.readRuntimeProjection;
    const cacheRateValue = runtimeCacheRate ?? (useSessionFallback ? sessionCacheRate : undefined);
    const hasCacheRequests = (runtimeCache?.hitRateRequestCount ?? 0) > 0
      || (runtimeCacheRate !== undefined && runtimeCacheRate !== null)
      || (useSessionFallback && sessionCacheRate !== undefined);
    if (cacheRateValue !== undefined && hasCacheRequests) {
      const cacheRate = Math.max(0, Math.min(100, Math.round(cacheRateValue * 100)));
      const style = cacheRate < 50 ? this.theme.warning : this.theme.muted;
      fields.push({
        text: style(`cache ${cacheRate}% hit`),
        compactText: style(`cache ${cacheRate}%`),
        priority: 85
      });
    }
    if (this.quotaStatusPercent !== undefined) {
      const percent = Math.round(this.quotaStatusPercent);
      const style = percent <= 0
        ? this.theme.error
        : percent <= 20
          ? this.theme.warning
          : this.theme.muted;
      fields.push({
        text: style(`quota ${percent}%`),
        compactText: style(`quota ${percent}%`),
        priority: 70
      });
    }
    if (this.sessionMetrics.totalTokens !== undefined) {
      const tokens = formatTokens(this.sessionMetrics.totalTokens);
      fields.push({
        text: this.theme.muted(`session ${tokens} tokens`),
        compactText: this.theme.muted(`session ${tokens}`),
        priority: 20
      });
    }
    const search = this.transcript.searchStatus();
    if (search) {
      fields.push({
        text: this.theme.accent(`find ${search.current}/${search.total}: ${search.query}`),
        compactText: this.theme.accent(`find ${search.current}/${search.total}`),
        priority: 95
      });
    }
    const cursor = this.transcript.cursorStatus();
    if (cursor) {
      fields.push({
        text: this.theme.accent(`message ${cursor.current}/${cursor.total} · ${cursor.kind}`),
        compactText: this.theme.accent(`msg ${cursor.current}/${cursor.total}`),
        priority: 95
      });
    }
    if (this.transcript.isExpanded()) {
      fields.push({
        text: this.theme.muted("expanded transcript"),
        compactText: this.theme.muted("expanded"),
        priority: 10
      });
    }

    this.status.setFields(fields, this.theme.muted(" ─ "));
    this.ui.requestRender();
  }

  private updateActivity(activity: string | undefined, requestRender = true): void {
    this.activity = activity ? sanitizeTerminalText(activity, { preserveSgr: false }) : undefined;
    this.refreshSessionTerminalTitle();
    this.updateTurnStatus(requestRender);
  }

  // Keeps the terminal title in sync: "ZC | <spinner> <activity>" while a turn runs,
  // "ZC | <first-message title>" when idle (mirrors opencode's live title).
  private refreshSessionTerminalTitle(): void {
    if (!this.sessionTerminalTitle) {
      this.stopSessionTitleSpinner();
      return;
    }
    const now = performance.now();
    const working = this.activeSubmissions > 0 && this.activity
      ? `${sessionTitleSpinnerFrame(
        this.sessionTitleSpinnerStartedAt === undefined
          ? 0
          : Math.max(0, now - this.sessionTitleSpinnerStartedAt),
        this.animateTurnTimer
      )} ${this.activity}`
      : undefined;
    if (working && this.animateTurnTimer) {
      if (this.sessionTitleSpinnerStartedAt === undefined) this.sessionTitleSpinnerStartedAt = now;
      if (!this.sessionTitleSpinnerTimer) {
        this.sessionTitleSpinnerTimer = setInterval(
          () => this.refreshSessionTerminalTitle(),
          SESSION_TITLE_SPINNER_FRAME_DURATION_MS
        );
        this.sessionTitleSpinnerTimer.unref?.();
      }
    } else {
      this.stopSessionTitleSpinner();
    }
    const nextTitle = working ?? this.sessionTerminalTitle;
    if (nextTitle === this.emittedSessionTerminalTitle) return;
    this.emittedSessionTerminalTitle = nextTitle;
    emitSessionTerminalTitle(
      this.options.stdout ?? process.stdout,
      nextTitle
    );
  }

  private stopSessionTitleSpinner(): void {
    if (this.sessionTitleSpinnerTimer) {
      clearInterval(this.sessionTitleSpinnerTimer);
      this.sessionTitleSpinnerTimer = undefined;
    }
    this.sessionTitleSpinnerStartedAt = undefined;
  }

  private updateTurnStatus(requestRender = true): void {
    if (this.turnStartedAt !== undefined) {
      this.turnElapsedMilliseconds = Math.max(0, performance.now() - this.turnStartedAt);
    }
    const showElapsed = this.turnStartedAt !== undefined || (!this.activity && this.turnTimingVisible);
    const text = turnStatusText(
      this.activity,
      this.turnElapsedMilliseconds,
      showElapsed,
      this.turnStartedAt !== undefined && this.animateTurnTimer,
      this.turnStartedAt === undefined && this.turnTimingVisible
    ) ?? "";
    const backgroundCount = this.runtimeProjection?.backgroundJobs.filter(isActiveBackgroundJob).length ?? 0;
    const left = [
      text ? this.activity ? this.theme.accent(text) : this.theme.muted(text) : "",
      backgroundCount > 0 ? this.theme.accent(`${backgroundCount} in background`) : ""
    ].filter(Boolean).join(this.theme.muted(" · "));
    const goalText = goalStatusText(this.goal);
    const goalLabel = goalStatusLabel(this.goal);
    const goalStyle = this.goal?.status === "complete"
      ? this.theme.success
      : this.goal?.status === "paused" || this.goal?.status === "budget_limited"
        ? this.theme.warning
        : this.theme.accent;
    const right = goalText ? goalStyle(`[ Goal: ${goalText} ]`) : undefined;
    const compactRight = goalLabel ? goalStyle(`[ Goal: ${goalLabel} ]`) : undefined;
    this.turnStatus.setContent(left, right, compactRight);
    this.refreshSessionTerminalTitle();
    this.updateRuntimeActivity(false);
    if (requestRender) this.ui.requestRender();
  }

  private requestStreamRender(): void {
    if (!this.stopped) this.ui.requestRender();
  }

  private scheduleRuntimeRefresh(delay = 80): void {
    if (!this.options.readRuntimeProjection && !this.options.readTodos) return;
    if (this.runtimeRefreshTimer) return;
    this.runtimeRefreshTimer = setTimeout(() => {
      this.runtimeRefreshTimer = undefined;
      void this.refreshRuntimeState();
    }, delay);
    this.runtimeRefreshTimer.unref?.();
  }

  private scheduleRuntimePoll(
    delay = runtimePollInterval(this.turnStartedAt !== undefined || runtimeActivityActive(this.runtimeProjection))
  ): void {
    if (this.stopped || (!this.options.readRuntimeProjection && !this.options.readTodos)) return;
    if (this.runtimePollTimer) return;
    this.runtimePollTimer = setTimeout(() => {
      this.runtimePollTimer = undefined;
      void this.refreshRuntimeState().finally(() => this.scheduleRuntimePoll());
    }, delay);
    this.runtimePollTimer.unref?.();
  }

  private rescheduleRuntimePoll(): void {
    if (this.runtimePollTimer) {
      clearTimeout(this.runtimePollTimer);
      this.runtimePollTimer = undefined;
    }
    this.scheduleRuntimePoll();
  }

  private applyRuntimeProjection(projection: RuntimeProjectionSnapshot | undefined): void {
    if (!projection) return;
    this.applyWorkspace(projection.workspace);
    this.runtimeProjection = projection;
    if (!this.settingSwitchInFlight) this.applyExecutionState(projection);
    this.noticeRestoredBackgroundTasks(projection);
    this.reconcileTurnTiming(projection);
    if (projection.sessionId) this.sessionId = projection.sessionId;
    this.sessionMetrics = mergeProjectionMetrics(
      this.sessionMetrics,
      {
        contextUsed: projection.contextUsage?.used,
        contextWindow: projection.contextUsage?.size,
        totalTokens: projection.totalTokenCount,
        turnCount: projection.turnCount
      },
      Boolean(this.options.readSessionUsage)
    );
    this.updateTurnStatus(false);
  }

  /**
   * Surface tasks the persisted background-agent restore bridge re-registered.
   * Tasks that completed or failed while ZCode was closed never produce a
   * completion notification, so without this notice they are silent — the
   * model-facing task_status attachment alone does not reach the user.
   */
  private noticeRestoredBackgroundTasks(projection: RuntimeProjectionSnapshot): void {
    // Classification needs the restored transcript; until it loads, a
    // delivered notification is indistinguishable from a silent one.
    if (!this.transcriptNotificationsReady) return;
    const jobs = projection.restoredBackgroundTasks ?? [];
    for (const job of jobs) {
      // Terminal notifications already present in the conversation were
      // consumed by a prior turn; re-announcing them is pure noise.
      if (this.notifiedBackgroundTaskIds.has(job.taskId)) continue;
      const seenKey = `${projection.sessionId ?? ""}/${job.taskId}`;
      if (this.restoredNoticeSeen.has(seenKey)) continue;
      this.restoredNoticeSeen.add(seenKey);
      const label = job.description ? `${job.taskId} (${job.description})` : job.taskId;
      if (job.status === "completed") {
        this.addSystemEvent({
          tone: "muted",
          title: "Background task completed while ZCode was closed",
          detail: `${label} finished before this session was resumed. Collect its result with TaskOutput or open /tasks.`
        });
      } else if (job.status === "failed") {
        this.addSystemEvent({
          tone: "error",
          title: "Background task failed while ZCode was closed",
          detail: `${label} failed before this session was resumed. Resume it from /tasks to continue.`
        });
      } else {
        this.addSystemEvent({
          tone: "warning",
          title: "Background task restored from this session",
          detail: `${label} was interrupted before ZCode closed. Resume it from /tasks when needed.`
        });
      }
    }
  }

  private updateRuntimeActivity(requestRender = true): void {
    this.runtimeActivity.update({
      projection: this.runtimeProjection,
      todos: this.todos,
      todoGroups: this.todoGroups
    });
    if (requestRender) this.ui.requestRender();
  }

  private async refreshRuntimeState(): Promise<void> {
    if (!this.options.readRuntimeProjection && !this.options.readTodos) return;
    if (this.runtimeRefreshInFlight) {
      this.runtimeRefreshPending = true;
      return;
    }
    this.runtimeRefreshInFlight = true;
    try {
      do {
        this.runtimeRefreshPending = false;
        const executionStateRevision = this.executionStateRevision;
        const [projectionResult, todosResult] = await Promise.allSettled([
          this.options.readRuntimeProjection?.(),
          this.options.readTodos?.()
        ]);
        if (executionStateRevision !== this.executionStateRevision) {
          this.runtimeRefreshPending = true;
          continue;
        }
        const next: RuntimePollState = {
          projection: this.runtimeProjection,
          todos: this.todos,
          todoGroups: this.todoGroups
        };
        if (projectionResult.status === "fulfilled" && projectionResult.value !== undefined) {
          const projection = normalizeRuntimeProjection(projectionResult.value);
          if (runtimeContextChanged(this.runtimeProjection, projection)) this.runtimeContextCache.invalidate();
          const cache = this.options.loadSessionContextMessages
            ? await this.runtimeContextCache.read(
              projection?.sessionId ?? this.sessionId,
              this.options.loadSessionContextMessages
            ).catch(() => undefined)
            : undefined;
          if (executionStateRevision !== this.executionStateRevision) {
            this.runtimeRefreshPending = true;
            continue;
          }
          next.projection = mergeProjectionContextSummary(projection, cache) ?? next.projection;
          if (isRecord(projectionResult.value) && Array.isArray(projectionResult.value.todoGroups)) {
            next.todoGroups = normalizeTodoGroups(projectionResult.value);
          }
        }
        if (todosResult.status === "fulfilled" && todosResult.value !== undefined) {
          next.todos = normalizeTodos(todosResult.value);
        }
        if (next.projection) this.reconcileTurnTiming(next.projection);
        const current: RuntimePollState = {
          projection: this.runtimeProjection,
          todos: this.todos,
          todoGroups: this.todoGroups
        };
        if (runtimePollStateChanged(current, next)) {
          this.todos = next.todos;
          this.todoGroups = next.todoGroups;
          if (next.projection) this.applyRuntimeProjection(next.projection);
          else this.updateRuntimeActivity(false);
          this.updateMetadata();
        } else if (runtimeActivityActive(next.projection)) {
          this.updateRuntimeActivity();
        }
      } while (this.runtimeRefreshPending);
    } finally {
      this.runtimeRefreshInFlight = false;
    }
  }

  private async refreshGoal(): Promise<void> {
    if (!this.options.readGoal) return;
    if (this.goalRefreshInFlight) {
      this.goalRefreshPending = true;
      return;
    }
    this.goalRefreshInFlight = true;
    try {
      do {
        this.goalRefreshPending = false;
        try {
          this.goal = normalizeGoal(await this.options.readGoal());
          this.updateTurnStatus();
        } catch {
          // Goal status is supplementary and must not interrupt the active turn.
        }
      } while (this.goalRefreshPending);
    } finally {
      this.goalRefreshInFlight = false;
    }
  }

  private async refreshSessionUsage(): Promise<void> {
    if (!this.options.readSessionUsage) return;
    if (this.usageRefreshInFlight) {
      this.usageRefreshPending = true;
      return;
    }
    this.usageRefreshInFlight = true;
    try {
      do {
        this.usageRefreshPending = false;
        try {
          const usage = await this.options.readSessionUsage();
          this.applySessionUsage(usage);
          this.updateMetadata();
        } catch {
          // Usage is supplementary and must not interrupt the active turn.
        }
      } while (this.usageRefreshPending);
    } finally {
      this.usageRefreshInFlight = false;
    }
  }

  private applySessionUsage(usage: unknown): void {
    const sessionId = sessionIdFromUsage(usage);
    if (sessionId) this.sessionId = sessionId;
    this.sessionMetrics = mergeMetrics(this.sessionMetrics, usageMetrics(usage));
  }

  private async refreshExitUsage(): Promise<void> {
    const readSessionUsage = this.options.readSessionUsage;
    if (!readSessionUsage) return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const usage = await Promise.race([
      Promise.resolve().then(() => readSessionUsage()).catch(() => undefined),
      new Promise<undefined>((resolve) => {
        timeout = setTimeout(() => resolve(undefined), exitUsageQueryTimeoutMs);
      })
    ]);
    if (timeout) clearTimeout(timeout);
    if (usage !== undefined) this.applySessionUsage(usage);
  }

  private async readExitResumeTarget(): Promise<string | undefined> {
    const readSessionResumeTarget = this.options.readSessionResumeTarget;
    if (!readSessionResumeTarget) return undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.resolve().then(() => readSessionResumeTarget()).catch(() => undefined),
        new Promise<undefined>((resolve) => {
          timeout = setTimeout(() => resolve(undefined), exitUsageQueryTimeoutMs);
        })
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  private finishTurn(unfinishedToolState = "interrupted"): void {
    const notification = this.pendingTurnNotification;
    const notificationDetail = notification === "completed"
      ? this.turnAssistantText
      : this.pendingTurnNotificationDetail;
    this.pendingTurnNotification = undefined;
    this.pendingTurnNotificationDetail = "";
    this.completeThinking();
    this.assistantStream.breakSegment();
    this.finalizeUnresolvedTools(unfinishedToolState);
    this.turnDiffs.finishTurn();
    this.currentToolGroup = undefined;
    if (unfinishedToolState === "cancelled") {
      this.turnWork.cancel();
      this.settleTurnTiming();
    } else if (!this.turnWork.finishForeground(
      Boolean(this.options.readRuntimeProjection) && unfinishedToolState !== "failed"
    )) {
      this.settleTurnTiming();
    }
    this.activity = undefined;
    this.refreshSessionTerminalTitle();
    this.updateTurnStatus();
    this.scheduleRuntimeRefresh(0);
    this.rescheduleRuntimePoll();
    if (notification) void this.notifications.notify(notification, notificationDetail);
  }

  private reconcileTurnTiming(projection: RuntimeProjectionSnapshot): void {
    if (this.turnStartedAt !== undefined
      && !this.turnWork.reconcile(projection)) this.settleTurnTiming();
  }

  private settleTurnTiming(): void {
    const wasRunning = this.turnStartedAt !== undefined || this.turnTimer !== undefined;
    if (!wasRunning) return;
    if (this.turnStartedAt !== undefined) {
      this.turnElapsedMilliseconds = Math.max(0, performance.now() - this.turnStartedAt);
      this.turnStartedAt = undefined;
    }
    if (this.turnTimer) {
      clearInterval(this.turnTimer);
      this.turnTimer = undefined;
    }
    const workedLabel = this.turnHadWorkActivity
      ? workedDurationLabel(this.turnElapsedMilliseconds)
      : undefined;
    if (workedLabel) {
      this.transcript.addBlock(new WorkDurationView(this.turnElapsedMilliseconds, this.theme), {
        kind: "work-duration"
      });
    }
    // Short turns retain a compact completion marker; longer work follows Codex and
    // moves the final duration into the transcript divider.
    this.turnTimingVisible = workedLabel === undefined;
    this.updateTurnStatus();
  }

  private debugEvent(channel: string, value: unknown): void {
    const path = process.env.ZCODE_TUI_DEBUG_EVENTS;
    if (!path) return;
    try {
      appendFileSync(path, `${JSON.stringify({ channel, value })}\n`);
    } catch {
      // Diagnostics must never break the interactive client.
    }
  }

  private stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.pendingSteerInterrupt = undefined;
    this.turnAbortController?.abort();
    for (const controller of this.steerAbortControllers) controller.abort();
    this.steerAbortControllers.clear();
    this.updateCheckAbortController?.abort();
    if (this.turnTimer) clearInterval(this.turnTimer);
    this.stopSessionTitleSpinner();
    if (this.rewindEscapeTimer) clearTimeout(this.rewindEscapeTimer);
    if (this.fullscreenWelcomeTransitionTimer) clearTimeout(this.fullscreenWelcomeTransitionTimer);
    if (this.runtimeRefreshTimer) clearTimeout(this.runtimeRefreshTimer);
    if (this.runtimePollTimer) clearTimeout(this.runtimePollTimer);
    this.unsubscribeSession?.();
    this.unsubscribeWorkflow?.();
    const elapsedMilliseconds = this.turnStartedAt === undefined
      ? this.turnElapsedMilliseconds
      : Math.max(0, performance.now() - this.turnStartedAt);
    try {
      this.notifications.stop();
    } catch {
      // Notification cleanup must not prevent terminal restoration.
    }
    void this.finishStop(elapsedMilliseconds);
  }

  private async finishStop(elapsedMilliseconds: number): Promise<void> {
    try {
      try {
        await stopTui(this.ui);
      } catch {
        // Keep resolving the run even if a terminal implementation fails.
      }
      const [, resumeTarget] = await Promise.all([this.refreshExitUsage(), this.readExitResumeTarget()]);
      const summary = buildExitSummary({
        elapsedMilliseconds,
        metrics: this.sessionMetrics,
        sessionId: resumeTarget,
        width: this.ui.terminal.columns
      });
      const lines = this.pendingRestartDirectory ? [] : [
        summary.divider && this.theme.muted(summary.divider),
        summary.tokenUsage,
        summary.resumeCommand
          ? `To continue this session, run ${this.theme.accent(summary.resumeCommand)}`
          : undefined
      ].filter((line): line is string => Boolean(line));
      if (lines.length > 0) {
        try {
          (this.options.stdout ?? process.stdout).write(`${lines.join("\n")}\n`);
        } catch {
          // Exit diagnostics must not prevent terminal cleanup.
        }
      }
      if (this.pendingRestartDirectory) {
        this.options.restartTuiAtDirectory?.(this.pendingRestartDirectory);
      }
    } catch {
      // Exit diagnostics are supplementary; terminal cleanup is authoritative.
    } finally {
      this.resolveDone();
    }
  }
}

async function startQuotaStatuslineLoop(tui: ZCodeTui): Promise<() => void> {
  if (!(await readQuotaStatusline())) return () => {};
  let stopped = false;
  let refreshInFlight = false;
  let requestController: AbortController | undefined;
  const refresh = async (): Promise<void> => {
    if (stopped || refreshInFlight) return;
    refreshInFlight = true;
    const controller = new AbortController();
    requestController = controller;
    try {
      const result = await loadCurrentQuotaOverview({ signal: controller.signal });
      if (stopped) return;
      if (!result.ok) {
        tui.setQuotaStatusPercent(undefined);
        return;
      }
      const percents = result.overview.balances
        .map(balance => balance.percentLeft)
        .filter((percent): percent is number => percent !== undefined);
      tui.setQuotaStatusPercent(percents.length ? Math.min(...percents) : undefined);
    } catch {
      // Background refresh must not surface into the statusline.
    } finally {
      refreshInFlight = false;
      if (requestController === controller) requestController = undefined;
    }
  };
  void refresh();
  const timer = setInterval(() => { void refresh(); }, 300_000);
  timer.unref?.();
  return () => {
    stopped = true;
    clearInterval(timer);
    requestController?.abort();
  };
}

export async function runTui(options: TuiOptions): Promise<void> {
  suppressTuiAiSdkWarnings();
  const readyOptions = await loadTuiStartupOptions(options);
  if (!readyOptions) return;
  const tui = new ZCodeTui(readyOptions);
  const stopQuotaStatuslineLoop = await startQuotaStatuslineLoop(tui);
  try {
    await tui.run();
  } finally {
    stopQuotaStatuslineLoop();
  }
}
