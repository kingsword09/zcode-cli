import { spawn as spawnChild, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  readSync,
  statSync,
  unlinkSync
} from "node:fs";
import { constants as osConstants, homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  clearSetupPending,
  ensureCliSettings,
  readCliSettings,
  hasConfiguredProviderAccess,
  providerConfigPath,
  markSetupPending,
  readConfiguredModelAccess,
  readSetupPending
} from "./model-access.ts";
import { sharedDataBaseDir } from "./config-paths.ts";
import { providerMigrationNeeded } from "./runtime-config-bridge.ts";
import {
  classifyZaiOAuthInvocation
} from "./zai-oauth.ts";
import { requestAppServer } from "./app-server-client.ts";
import { runPluginCommand } from "./plugin-cli.ts";
import { pluginProtocolMethods } from "./plugin-protocol.ts";
import { runTuiWithHerdrStatus } from "./herdr-status.mjs";
import { missingCodingPlanKey } from "./prompt-preflight.ts";
import { extractPromptOverrides } from "./prompt-model.ts";
import { invalidConfiguredPromptModel } from "./prompt-model-validation.ts";
import {
  capabilitiesFromExtractionMetadata,
  type RuntimeCliOptionType
} from "./runtime-capabilities.ts";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const packageManifestPath = join(packageRoot, "package.json");
const extractionMetadataPath = join(packageRoot, "vendor", "extraction.json");
const runtimePath = join(packageRoot, "vendor", "zcode.cjs");
const launcherPath = join(packageRoot, "bin", "zcode.js");
const defaultZCodeBaseUrl = "https://zcode.z.ai";
const defaultModelRetryMaxRetries = "5";
const defaultBrowserUseArgument = "--browser-use=headless";
const tuiRuntimeLogLimitBytes = 2 * 1024 * 1024;
const diagnosticLogTailLimitBytes = 128 * 1024;
const defaultDiagnosticLogTailLines = 100;
const versionArguments = new Set(["version", "--version", "-v"]);
const runtimeVariadicOptions = new Set(["--disallowedTools", "--disallowed-tools"]);
const cancellablePluginMethods = new Set<string>([
  pluginProtocolMethods.marketplaceAdd, pluginProtocolMethods.marketplaceUpdate, pluginProtocolMethods.install
]);

function pluginRequestTimeoutMs(): number {
  const value = process.env.ZCODE_PLUGIN_REQUEST_TIMEOUT_MS?.trim();
  const timeout = value ? Number(value) : 60_000;
  if (!Number.isInteger(timeout) || timeout <= 0 || timeout > 2_147_483_647) {
    throw new Error("ZCODE_PLUGIN_REQUEST_TIMEOUT_MS must be an integer between 1 and 2147483647.");
  }
  return timeout;
}


export function resolveModelRetryMaxRetries(env: NodeJS.ProcessEnv): string {
  return env.ZCODE_MODEL_RETRY_MAX_RETRIES?.trim() || defaultModelRetryMaxRetries;
}

export function resolveZCodeBaseUrl(env: NodeJS.ProcessEnv): string {
  return env.ZCODE_BASE_URL?.trim() || defaultZCodeBaseUrl;
}

export function resolveNodeExecutable(): string {
  return process.env.ZCODE_NODE?.trim() || process.execPath;
}

function safeVersion(value: unknown): string | undefined {
  const version = typeof value === "string" ? value.trim() : "";
  return /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/u.test(version) ? version : undefined;
}

function readJsonVersion(path: string, key: string): string | undefined {
  try {
    const value = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    return safeVersion(value[key]);
  } catch {
    return undefined;
  }
}

export interface DiagnosticLogFile {
  kind: "TUI stderr" | "TUI stderr (previous)" | "Runtime events";
  path: string;
  exists: boolean;
  sizeBytes?: number;
  modifiedAt?: Date;
}

export function diagnosticLogFiles(
  env: NodeJS.ProcessEnv = process.env,
  home = homedir()
): DiagnosticLogFile[] {
  const stderrPath = env.ZCODE_TUI_RUNTIME_LOG?.trim() || join(home, ".zcode", "cli", "tui-runtime.log");
  const runtimeLogDirectory = env.ZCODE_LOG_DIR?.trim() || join(home, ".zcode", "cli", "log");
  const files: DiagnosticLogFile[] = [];
  const addFile = (kind: DiagnosticLogFile["kind"], path: string) => {
    try {
      const metadata = statSync(path);
      if (!metadata.isFile()) return;
      files.push({ kind, path, exists: true, sizeBytes: metadata.size, modifiedAt: metadata.mtime });
    } catch {
      files.push({ kind, path, exists: false });
    }
  };
  addFile("TUI stderr", stderrPath);
  addFile("TUI stderr (previous)", `${stderrPath}.1`);
  let runtimeFiles: string[] = [];
  try {
    runtimeFiles = readdirSync(runtimeLogDirectory)
      .filter(name => /^zcode-.*\.jsonl$/u.test(name))
      .map(name => join(runtimeLogDirectory, name))
      .sort((left, right) => {
        const leftTime = statSync(left).mtimeMs, rightTime = statSync(right).mtimeMs;
        return rightTime - leftTime;
      });
  } catch {}
  if (runtimeFiles.length === 0) files.push({ kind: "Runtime events", path: runtimeLogDirectory, exists: false });
  else for (const path of runtimeFiles.slice(0, 3)) addFile("Runtime events", path);
  return files;
}

function readLogTail(
  path: string,
  lines: number,
  maxBytes = diagnosticLogTailLimitBytes
): { text: string; truncated: boolean } {
  let descriptor: number | undefined;
  try {
    descriptor = openSync(path, "r");
    const size = statSync(path).size;
    const byteLength = Math.min(size, maxBytes);
    const buffer = Buffer.allocUnsafe(byteLength);
    const bytesRead = readSync(descriptor, buffer, 0, byteLength, Math.max(0, size - byteLength));
    const text = new TextDecoder("utf-8", { fatal: false }).decode(buffer.subarray(0, bytesRead));
    const complete = text.split(/\r?\n/u);
    if (size > byteLength && complete.length > 0) complete.shift();
    while (complete.length > 0 && complete.at(-1) === "") complete.pop();
    return { text: complete.slice(-lines).join("\n"), truncated: size > byteLength };
  } catch (error) {
    return {
      text: `Unable to read log: ${error instanceof Error ? error.message : String(error)}`,
      truncated: false
    };
  } finally {
    if (descriptor !== undefined) {
      try { closeSync(descriptor); } catch {}
    }
  }
}

export function runLogsCommand(
  args: string[],
  options: { env?: NodeJS.ProcessEnv; home?: string; stdout?: NodeJS.WriteStream; stderr?: NodeJS.WriteStream } = {}
): number {
  const env = options.env ?? process.env;
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
    stdout.write("Usage: zcode logs [--tail [lines]]\n\nList diagnostic log locations; --tail prints up to 100 recent lines per file by default.\n");
    return 0;
  }
  let showTail = false;
  let tailLines = defaultDiagnosticLogTailLines;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--tail") {
      if (showTail) {
        stderr.write("Usage: zcode logs [--tail [lines]]\n");
        return 2;
      }
      showTail = true;
      const positional = args[index + 1];
      const value = positional && !positional.startsWith("-") ? positional : undefined;
      if (value !== undefined) {
        index += 1;
        tailLines = Number(value);
      }
    } else if (argument.startsWith("--tail=")) {
      if (showTail) {
        stderr.write("Usage: zcode logs [--tail [lines]]\n");
        return 2;
      }
      showTail = true;
      tailLines = Number(argument.slice("--tail=".length));
    } else {
      stderr.write("Usage: zcode logs [--tail [lines]]\n");
      return 2;
    }
  }
  if (showTail) {
    const value = tailLines;
    if (value !== undefined) {
      tailLines = Number(value);
      if (!Number.isInteger(tailLines) || tailLines < 1 || tailLines > 1000) {
        stderr.write("The line count must be an integer from 1 to 1000.\n");
        return 2;
      }
    }
  }

  const files = diagnosticLogFiles(env, options.home ?? homedir());
  stdout.write("ZCode diagnostic logs\n");
  for (const file of files) {
    if (!file.exists) {
      stdout.write(`- ${file.kind}: not found (${file.path})\n`);
      continue;
    }
    const size = file.sizeBytes ?? 0;
    const cap = file.kind.startsWith("TUI stderr") && size >= tuiRuntimeLogLimitBytes
      ? " · reached the 2 MiB limit; newer stderr may be missing"
      : "";
    const modified = file.modifiedAt ? ` · updated ${file.modifiedAt.toISOString()}` : "";
    stdout.write(`- ${file.kind}: ${file.path} (${size} bytes${modified}${cap})\n`);
    if (showTail) {
      const tail = readLogTail(file.path, tailLines);
      const limit = tail.truncated ? ` from the last ${Math.round(diagnosticLogTailLimitBytes / 1024)} KiB` : "";
      if (tail.text) stdout.write(`  --- last ${tailLines} lines${limit} ---\n${tail.text}\n`);
    }
  }
  if (!showTail) stdout.write("Run `zcode logs --tail` to print up to 100 recent lines per file.\n");
  return 0;
}

export function readRuntimeCliOptionTypes(
  metadataPath = extractionMetadataPath
): Readonly<Record<string, RuntimeCliOptionType>> {
  try {
    const metadata: unknown = JSON.parse(readFileSync(metadataPath, "utf8"));
    const capabilities = capabilitiesFromExtractionMetadata(metadata);
    if (!capabilities) throw new Error("Invalid capability manifest");
    return Object.fromEntries(
      Object.entries(capabilities.cli.globalOptions).map(([name, option]) => [name, option.type])
    );
  } catch {
    throw new Error("Runtime capability metadata is missing or invalid; sync the current runtime before launching.");
  }
}

export function readDistributionVersion(manifestPath = packageManifestPath): string | undefined {
  return readJsonVersion(manifestPath, "version");
}

export function readRuntimeVersion(metadataPath = extractionMetadataPath): string | undefined {
  return readJsonVersion(metadataPath, "cliVersion");
}

export function isVersionInvocation(args: string[]): boolean {
  return args.length === 1 && versionArguments.has(args[0]!);
}

export function formatVersionOutput(distributionVersion: string, runtimeVersion: string): string {
  return [
    `zcode-app-cli ${safeVersion(distributionVersion) ?? "unknown"}`,
    `zcode-runtime ${safeVersion(runtimeVersion) ?? "unknown"}`
  ].join("\n");
}

export function normalizeLoginArgs(args: string[]): { args: string[]; checkConfiguredAccess: boolean } {
  if (args.length === 1 && args[0] === "login") {
    return { args, checkConfiguredAccess: true };
  }
  if (args[0] === "login" && args.includes("--oauth")) {
    return { args: args.filter((argument) => argument !== "--oauth"), checkConfiguredAccess: false };
  }
  return { args, checkConfiguredAccess: false };
}

function longOptionName(argument: string): string {
  const separator = argument.indexOf("=");
  return separator < 0 ? argument : argument.slice(0, separator);
}

interface RuntimeInvocationInspection {
  agentInvocation: boolean;
  command?: string;
  explicitBrowserUse: boolean;
  invalid: boolean;
  passthrough: boolean;
  workingDirectory?: string;
  resume: boolean;
}

function inspectRuntimeInvocation(
  args: string[],
  runtimeOptionTypes: Readonly<Record<string, RuntimeCliOptionType>>
): RuntimeInvocationInspection {
  let agentInvocation = false;
  let command: string | undefined;
  let explicitBrowserUse = false;
  let invalid = false;
  let passthrough = false;
  let presentationSurface = false;
  let workingDirectory: string | undefined;
  let resume = false;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--") {
      command ??= args[index + 1];
      break;
    }
    if (argument.startsWith("--")) {
      const option = longOptionName(argument);
      const inlineValue = option.length !== argument.length;
      if (option === "--cwd") workingDirectory = inlineValue
        ? argument.slice(option.length + 1) : args[index + 1];
      if (option === "--resume" || option === "--continue") resume = true;
      if (option === "--browser-use") {
        explicitBrowserUse = true;
        if (!inlineValue) {
          if (index + 1 >= args.length || args[index + 1]!.startsWith("-")) invalid = true;
          else index += 1;
        }
        continue;
      }
      if (option === "--help" || option === "--version") {
        passthrough = true;
        continue;
      }
      if (option === "--print") {
        if (inlineValue) invalid = true;
        else agentInvocation = true;
        continue;
      }
      if (option === "--prompt" || option === "--target") {
        agentInvocation = true;
        if (!inlineValue) {
          if (index + 1 >= args.length || args[index + 1]!.startsWith("-")) invalid = true;
          else index += 1;
        }
        continue;
      }
      if (runtimeVariadicOptions.has(option)) {
        if (!inlineValue) {
          const firstValue = index + 1;
          while (index + 1 < args.length && !args[index + 1]!.startsWith("-")) index += 1;
          if (index < firstValue) invalid = true;
        }
        continue;
      }
      const runtimeOptionType = runtimeOptionTypes[option.slice(2)];
      if (runtimeOptionType === "string") {
        presentationSurface ||= option === "--surface";
        if (!inlineValue) {
          if (index + 1 >= args.length || args[index + 1]!.startsWith("-")) invalid = true;
          else index += 1;
        }
        continue;
      }
      if (runtimeOptionType === "boolean" && !inlineValue) continue;
      invalid = true;
      continue;
    }
    if (argument.startsWith("-")) {
      if (argument === "-h" || argument === "-v") {
        passthrough = true;
        continue;
      }
      if (argument === "-p" || argument.startsWith("-p")) {
        agentInvocation = true;
        if (argument === "-p") {
          if (index + 1 >= args.length || args[index + 1]!.startsWith("-")) invalid = true;
          else index += 1;
        }
        continue;
      }
      if (argument === "-c" || argument === "-f") {
        if (argument === "-c") resume = true;
        continue;
      }
      invalid = true;
      continue;
    }
    command ??= argument;
  }

  if (presentationSurface
    && !agentInvocation
    && command !== "app-server"
    && command !== "agent-server") invalid = true;

  return { agentInvocation, command, explicitBrowserUse, invalid, passthrough, workingDirectory, resume };
}

export async function promptPreflight(
  args: string[], env: NodeJS.ProcessEnv = process.env, model?: string
): Promise<string | undefined> {
  const invocation = inspectRuntimeInvocation(args, readRuntimeCliOptionTypes());
  if (!invocation.agentInvocation || invocation.invalid || invocation.passthrough || invocation.resume) {
    return undefined;
  }
  return missingCodingPlanKey({ env, workingDirectory: invocation.workingDirectory, model });
}

export function withDefaultBrowserUse(
  args: string[],
  runtimeOptionTypes = readRuntimeCliOptionTypes()
): string[] {
  const invocation = inspectRuntimeInvocation(args, runtimeOptionTypes);
  if (invocation.explicitBrowserUse
    || invocation.passthrough
    || invocation.invalid
    || (!invocation.agentInvocation
      && invocation.command !== undefined
      && invocation.command !== "tui")) return args;
  return [defaultBrowserUseArgument, ...args];
}

export function isTuiRuntimeInvocation(
  args: string[],
  runtimeOptionTypes = readRuntimeCliOptionTypes()
): boolean {
  const invocation = inspectRuntimeInvocation(args, runtimeOptionTypes);
  return !invocation.agentInvocation
    && !invocation.invalid
    && !invocation.passthrough
    && (invocation.command === undefined || invocation.command === "tui");
}

export function isDoctorRuntimeInvocation(args: string[], runtimeOptionTypes = readRuntimeCliOptionTypes()): boolean {
  const invocation = inspectRuntimeInvocation(args, runtimeOptionTypes);
  return !invocation.agentInvocation && !invocation.invalid && invocation.command === "doctor";
}

export function firstRunSetupEnv(setupPending: boolean, args: string[]): NodeJS.ProcessEnv | undefined {
  if (!setupPending || !isTuiRuntimeInvocation(args)) return undefined;
  return { ZCODE_CLI_FIRST_RUN: "1" };
}

function runtimeEnvironment(extra: NodeJS.ProcessEnv = {}, inspectConfiguration = false): Record<string, string> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.ZCODE_CLI_MIGRATE_CONFIG;
  delete env.ZCODE_CLI_PROMPT_MODEL;
  delete env.ZCODE_CLI_PROMPT_EFFORT;
  const distributionVersion = readDistributionVersion();
  const appVersion = readJsonVersion(extractionMetadataPath, "appVersion");
  const inherited: NodeJS.ProcessEnv = {
    ...env,
    ...extra
  };
  const merged: NodeJS.ProcessEnv = {
    ...inherited,
    ...inspectConfiguration ? {} : { ZCODE_DATA_BASE_DIR: sharedDataBaseDir(inherited) },
    ZCODE_BASE_URL: resolveZCodeBaseUrl(inherited),
    ZCODE_MODEL_RETRY_MAX_RETRIES: resolveModelRetryMaxRetries(inherited),
    ZCODE_APP_CLI_EXECUTABLE: process.execPath,
    ZCODE_APP_CLI_ENTRY: launcherPath,
    ...(appVersion ? { ZCODE_APP_VERSION: inherited.ZCODE_APP_VERSION?.trim() || appVersion } : {}),
    ...(distributionVersion ? { ZCODE_APP_CLI_VERSION: distributionVersion } : {})
  };
  return Object.fromEntries(
    Object.entries(merged).filter((entry): entry is [string, string] => typeof entry[1] === "string")
  );
}

function signalExitCode(signal: NodeJS.Signals | null): number {
  if (!signal) return 1;
  const number = (osConstants.signals as Record<string, number>)[signal];
  return typeof number === "number" ? 128 + number : 1;
}

function abortSignalName(signal: AbortSignal): NodeJS.Signals | undefined {
  const reason = signal.reason;
  return reason === "SIGINT" || reason === "SIGTERM" || reason === "SIGHUP" ? reason : undefined;
}

function abortSignalExitCode(signal: AbortSignal): number {
  return signalExitCode(abortSignalName(signal) ?? "SIGINT");
}

async function waitForChild(
  child: ChildProcess,
  onError: (error: Error) => void = (error) => console.error("Error: " + error.message)
): Promise<number> {
  return await new Promise((resolveExit) => {
    let settled = false;
    const finish = (code: number) => {
      if (settled) return;
      settled = true;
      resolveExit(code);
    };
    child.once("error", (error) => {
      onError(error);
      finish(1);
    });
    child.once("exit", (code, signal) => finish(code ?? signalExitCode(signal)));
  });
}

interface TuiRuntimeDiagnosticState {
  bytes: number;
  initialized: boolean;
  path?: string;
  writeFailed: boolean;
  pendingLine?: string;
  sessionError?: string;
  startupError?: string;
}

function appendTuiRuntimeDiagnostic(chunk: Buffer | string, state: TuiRuntimeDiagnosticState): void {
  const lines = `${state.pendingLine ?? ""}${chunk.toString()}`.split(/\r?\n/u);
  state.pendingLine = lines.pop()?.slice(-1024);
  for (const line of lines) {
    const missing = /^Error: Session not found: ([A-Za-z0-9_-]{1,512})$/u.exec(line);
    if (missing) state.sessionError = `Session not found: ${missing[1]}`;
    const cleanLine = line.replace(/[\u001B\u007F-\u009F]/gu, "");
    const unknownProvider = /^Error: Provider Registry 中不存在 Provider: (.+)$/u.exec(cleanLine);
    const unknownModel = /^Error: Provider Registry 中不存在 Model: (.+)$/u.exec(cleanLine);
    if (unknownProvider) state.startupError = `Unknown model provider: ${unknownProvider[1]}`;
    else if (unknownModel) state.startupError = `Unknown model: ${unknownModel[1]}`;
    else if (/^Error: (?:Unknown model provider: |Unknown model: |Unsupported reasoning effort: |Model .+ does not support reasoning effort\.|Reasoning effort .+ is not supported by |Cannot apply --effort without a current model\.|Invalid prompt model selection\.)/u.test(cleanLine)) {
      state.startupError = cleanLine.slice("Error: ".length).slice(0, 512);
    }
  }
  if (state.bytes >= tuiRuntimeLogLimitBytes) return;
  const text = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
  try {
    const path = state.path ?? (process.env.ZCODE_TUI_RUNTIME_LOG?.trim()
      || join(homedir(), ".zcode", "cli", "tui-runtime.log"));
    state.path = path;
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    if (!state.initialized) {
      state.initialized = true;
      const existingBytes = existsSync(path) ? statSync(path).size : 0;
      if (existingBytes >= tuiRuntimeLogLimitBytes) {
        const rotated = `${path}.1`;
        if (existsSync(rotated)) unlinkSync(rotated);
        renameSync(path, rotated);
        chmodSync(rotated, 0o600);
      } else {
        state.bytes = existingBytes;
      }
    }
    const bounded = text.subarray(0, tuiRuntimeLogLimitBytes - state.bytes);
    if (bounded.byteLength === 0) return;
    appendFileSync(path, bounded, { mode: 0o600 });
    chmodSync(path, 0o600);
    state.bytes += bounded.byteLength;
  } catch {
    state.writeFailed = true;
  }
}

function tuiRuntimeFailureMessage(code: number, state: TuiRuntimeDiagnosticState): string {
  const diagnostic = state.path && !state.writeFailed
    ? ` Diagnostics: ${state.path}`
    : " Runtime diagnostics could not be written.";
  const message = state.sessionError ?? state.startupError ?? `ZCode runtime exited with status ${code}`;
  return `Error: ${message}.${diagnostic} Run \`zcode logs --tail\` for recent diagnostics.\n`;
}

async function runRuntime(
  node: string,
  args: string[],
  extraEnv: NodeJS.ProcessEnv = {}
): Promise<number> {
  const tuiInvocation = isTuiRuntimeInvocation(args);
  const child = spawnChild(node, [runtimePath, ...args], {
    cwd: process.cwd(),
    env: runtimeEnvironment(extraEnv, isDoctorRuntimeInvocation(args)),
    stdio: tuiInvocation ? ["inherit", "inherit", "pipe"] : "inherit"
  });
  const diagnosticState: TuiRuntimeDiagnosticState = {
    bytes: 0,
    initialized: false,
    writeFailed: false
  };
  const onDiagnostic = (chunk: Buffer | string) => appendTuiRuntimeDiagnostic(chunk, diagnosticState);
  child.stderr?.on("data", onDiagnostic);
  let forwardedSignal = false;
  const forwardSignal = (signal: NodeJS.Signals) => {
    forwardedSignal = true;
    if (child.exitCode === null && child.signalCode === null) child.kill(signal);
  };
  const onSigint = () => forwardSignal("SIGINT");
  const onSigterm = () => forwardSignal("SIGTERM");
  const onSighup = () => forwardSignal("SIGHUP");
  process.on("SIGINT", onSigint);
  process.on("SIGTERM", onSigterm);
  if (process.platform !== "win32") process.on("SIGHUP", onSighup);
  try {
    const code = await waitForChild(
      child,
      tuiInvocation
        ? (error) => appendTuiRuntimeDiagnostic((error.stack ?? error.message) + "\n", diagnosticState)
        : undefined
    );
    if (tuiInvocation && code !== 0 && !forwardedSignal) {
      process.stderr.write(tuiRuntimeFailureMessage(code, diagnosticState));
    }
    return code;
  } finally {
    child.stderr?.off("data", onDiagnostic);
    process.off("SIGINT", onSigint);
    process.off("SIGTERM", onSigterm);
    if (process.platform !== "win32") process.off("SIGHUP", onSighup);
  }
}

export async function main(args: string[]): Promise<number> {
  if (args[0] === "logs") return runLogsCommand(args.slice(1));

  if (!existsSync(runtimePath)) {
    console.error(
      "ZCode runtime is missing. Reinstall the package or run `bun run sync:local` in the source checkout."
    );
    return 1;
  }

  if (isVersionInvocation(args)) {
    const distributionVersion = readDistributionVersion();
    const runtimeVersion = readRuntimeVersion();
    if (!distributionVersion || !runtimeVersion) {
      console.error("Unable to read npm package or bundled runtime version metadata.");
      return 1;
    }
    console.log(formatVersionOutput(distributionVersion, runtimeVersion));
    return 0;
  }

  let promptModel: string | undefined;
  let promptEffort: string | undefined;
  try {
    const parsed = extractPromptOverrides(args, readRuntimeCliOptionTypes());
    args = parsed.args;
    promptModel = parsed.model;
    promptEffort = parsed.effort;
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  let setupPending = false;
  try {
    // doctor 必须能检查损坏的配置，不能先被普通启动校验或 provider 迁移拦住。
    if (isDoctorRuntimeInvocation(args)) return await runRuntime(resolveNodeExecutable(), args);
    const bootstrap = await ensureCliSettings();
    await readCliSettings();
    sharedDataBaseDir();
    if (bootstrap.created && !bootstrap.migrated) {
      await markSetupPending();
      setupPending = true;
    } else {
      setupPending = await readSetupPending();
    }
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    console.error("Run `zcode doctor --json` for configuration diagnostics.");
    return 1;
  }

  const node = resolveNodeExecutable();
  if (providerMigrationNeeded()) {
    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawnChild(node, [runtimePath, "--version"], {
          env: runtimeEnvironment({ ZCODE_CLI_MIGRATE_CONFIG: "1" }),
          stdio: ["ignore", "ignore", "pipe"]
        });
        let error = "";
        child.stderr?.on("data", chunk => { error = `${error}${chunk}`.slice(-4096); });
        child.once("error", reject);
        child.once("close", code => code === 0 ? resolve() : reject(new Error(error.trim() || "Provider migration failed.")));
      });
    } catch (error) {
      console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
      return 1;
    }
  }
  const invalidPromptModel = await invalidConfiguredPromptModel(promptModel);
  if (invalidPromptModel) {
    console.error(`Error: ${invalidPromptModel}. Check the provider/model ID and try again.`);
    return 1;
  }
  const pluginAbortController = new AbortController();
  const cancelPluginCommand = (signal: NodeJS.Signals) => () => pluginAbortController.abort(signal);
  const onPluginSigint = cancelPluginCommand("SIGINT");
  const onPluginSigterm = cancelPluginCommand("SIGTERM");
  const onPluginSighup = cancelPluginCommand("SIGHUP");
  process.once("SIGINT", onPluginSigint);
  process.once("SIGTERM", onPluginSigterm);
  if (process.platform !== "win32") process.once("SIGHUP", onPluginSighup);
  const builtinProviderWarnings = new Set<string>();
  let pluginCommand: number | undefined;
  try {
    pluginCommand = await runPluginCommand(args, {
      request: async ({ method, params, signal, workingDirectory }) => {
        const operationId = cancellablePluginMethods.has(method) ? randomUUID() : undefined;
        return await requestAppServer({
          method,
          params: operationId ? { ...params, operationId } : params,
          ...(operationId ? { cancellation: {
            method: "plugins/cancelOperation", params: { operationId }
          } } : {}),
          timeoutMs: pluginRequestTimeoutMs(),
          onStderr: stderr => {
            for (const line of stderr.split(/\r?\n/u)) {
              if (!line.startsWith("ZCode Built-in: ignoring unavailable ZCODE_BUILTIN_PROVIDER_CONFIG_FILE ")
                || builtinProviderWarnings.has(line)) continue;
              builtinProviderWarnings.add(line);
              process.stderr.write(`${line}\n`);
            }
          },
          signal: signal ?? pluginAbortController.signal,
          transport: {
            args: [runtimePath, "app-server"],
            command: node,
            cwd: workingDirectory,
            env: runtimeEnvironment()
          }
        });
      },
      signal: pluginAbortController.signal
    });
  } finally {
    process.off("SIGINT", onPluginSigint);
    process.off("SIGTERM", onPluginSigterm);
    if (process.platform !== "win32") process.off("SIGHUP", onPluginSighup);
  }
  if (pluginCommand !== undefined) return pluginCommand;

  const login = normalizeLoginArgs(args);
  const zaiOAuth = classifyZaiOAuthInvocation(args);
  if (login.checkConfiguredAccess) {
    const access = await readConfiguredModelAccess();
    if (access || await hasConfiguredProviderAccess()) {
      console.log(
        `Model access is already configured${access ? ` for ${access.model}` : ""}; OAuth login is not required.\n`
        + `Config: ${access?.configPath ?? providerConfigPath()}\n`
        + "Run `zcode login --oauth` to force Z.AI OAuth."
      );
      return 0;
    }
  }

  if (zaiOAuth) {
    const code = await runRuntime(node, zaiOAuth.runtimeArgs);
    if (code === 0 && await readConfiguredModelAccess()) await clearSetupPending();
    return code;
  }

  try {
    const diagnostic = await readConfiguredModelAccess() ? undefined : await promptPreflight(login.args, process.env, promptModel);
    if (diagnostic) {
      console.error(diagnostic);
      return 1;
    }
    const runtimeArgs = withDefaultBrowserUse(login.args);
    const startRuntime = () => runRuntime(node, runtimeArgs, {
      ...firstRunSetupEnv(setupPending, runtimeArgs),
      ...(promptModel ? { ZCODE_CLI_PROMPT_MODEL: promptModel } : {}),
      ...(promptEffort ? { ZCODE_CLI_PROMPT_EFFORT: promptEffort } : {})
    });
    const code = isTuiRuntimeInvocation(runtimeArgs)
      ? await runTuiWithHerdrStatus(startRuntime)
      : await startRuntime();
    if (code === 0 && (args.includes("--help") || args.includes("-h"))) {
      console.log("\n  --model <provider/model>  Select a model for this session without changing the saved default.");
      console.log("  --effort <level>          Select the model reasoning effort for this session; auto keeps the default.");
    }
    return code;
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
