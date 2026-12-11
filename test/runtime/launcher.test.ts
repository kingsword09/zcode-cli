import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, open, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { readRuntimeVersion } from "../../src/launcher.ts";
import { providerFixture } from "../fixtures/provider-config.ts";
import { runtimeTestEnv } from "../fixtures/runtime-env.ts";

let home = "";
const node = Bun.which("node");
const root = fileURLToPath(new URL("../..", import.meta.url));

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "zcode-launcher-runtime-"));
});

afterAll(async () => {
  if (home) await rm(home, { recursive: true, force: true });
});

async function run(args: string[], input = "", environment: Record<string, string> = {}, responseId?: number) {
  if (!node) throw new Error("Node.js is required for launcher/runtime integration tests.");
  const child = Bun.spawn([process.execPath, "bin/zcode.ts", ...args], {
    cwd: root,
    env: {
      ...runtimeTestEnv(environment.HOME ?? home),
      ZCODE_NODE: node,
      ...environment
    },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe"
  });
  child.stdin.write(input);
  if (responseId === undefined) child.stdin.end();
  const stdoutPromise = (async () => {
    const decoder = new TextDecoder();
    let output = "", pending = "";
    for await (const chunk of child.stdout) {
      const text = decoder.decode(chunk, { stream: true });
      output += text;
      pending += text;
      let newline: number;
      while ((newline = pending.indexOf("\n")) >= 0) {
        const line = pending.slice(0, newline);
        pending = pending.slice(newline + 1);
        if (responseId === undefined) continue;
        try {
          if (JSON.parse(line).id === responseId) child.stdin.end();
        } catch { /* Non-protocol output is retained for assertions. */ }
      }
    }
    return output + decoder.decode();
  })();
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    stdoutPromise,
    new Response(child.stderr).text()
  ]);
  return { code, stdout, stderr };
}

describe("launcher/runtime integration", () => {
  test.skipIf(process.platform === "win32")("forwards repeated termination signals until the runtime exits", async () => {
    if (!node) throw new Error("Node.js is required for launcher signal tests.");
    const directory = await mkdtemp(join(tmpdir(), "zcode-launcher-signals-"));
    const fakeNode = join(directory, "fake-node");
    await writeFile(fakeNode, [
      `#!${node}`,
      "let signals = 0;",
      "process.on('SIGTERM', () => {",
      "  process.stdout.write(++signals === 1 ? 'FIRST_SIGNAL\\n' : 'SECOND_SIGNAL\\n');",
      "  if (signals === 2) process.exitCode = 143, clearInterval(keepAlive);",
      "});",
      "const keepAlive = setInterval(() => {}, 1000);",
      "process.stdout.write('READY ' + process.pid + '\\n');",
      ""
    ].join("\n"));
    await chmod(fakeNode, 0o755);
    const child = Bun.spawn([process.execPath, "bin/zcode.ts", "-p", "offline signal test"], {
      cwd: root,
      env: { ...runtimeTestEnv(directory), ZCODE_NODE: fakeNode },
      stdin: "ignore", stdout: "pipe", stderr: "pipe"
    });
    let runtimePid: number | undefined;
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      if (runtimePid) try { process.kill(runtimePid, "SIGKILL"); } catch {}
    }, 8_000);
    try {
      const output = (async () => {
        let stdout = "", pending = "";
        for await (const chunk of child.stdout) {
          const text = new TextDecoder().decode(chunk);
          stdout += text;
          pending += text;
          let newline: number;
          while ((newline = pending.indexOf("\n")) >= 0) {
            const line = pending.slice(0, newline);
            pending = pending.slice(newline + 1);
            if (line.startsWith("READY ")) {
              runtimePid = Number(line.slice(6));
              child.kill("SIGTERM");
            } else if (line === "FIRST_SIGNAL") child.kill("SIGTERM");
          }
        }
        return stdout;
      })();
      const [code, stdout, stderr] = await Promise.all([child.exited, output, new Response(child.stderr).text()]);
      expect(stdout, stderr).toContain("SECOND_SIGNAL");
      expect(code).toBe(143);
    } finally {
      clearTimeout(timeout);
      child.kill("SIGKILL");
      if (runtimePid) try { process.kill(runtimePid, "SIGKILL"); } catch {}
      await rm(directory, { recursive: true, force: true });
    }
  }, 15_000);

  test("rejects a keyless prompt before starting the runtime or creating a session", async () => {
    const directory = await mkdtemp(join(tmpdir(), "zcode-keyless-prompt-"));
    const fakeNode = join(directory, "fake-node");
    await writeFile(fakeNode, "#!/bin/sh\nprintf 'RUNTIME_STARTED'\nexit 99\n");
    await chmod(fakeNode, 0o755);
    try {
      const result = await run(["--cwd", directory, "--prompt", "offline test"], "", {
        HOME: directory, USERPROFILE: directory, ZCODE_NODE: fakeNode, ANTHROPIC_API_KEY: "",
        // Preflight deliberately defers when explicit model/config environment overrides exist.
        ZCODE_PERSONAL_PROVIDER_CONFIG_FILE: "", ZCODE_BUILTIN_PROVIDER_CONFIG_FILE: "",
        ZCODE_DISABLE_MODEL_CATALOG_REFRESH: ""
      });
      expect(result.code).toBe(1);
      expect(result.stderr).toContain("No model request was sent");
      expect(result.stdout).not.toContain("RUNTIME_STARTED");
      expect(await Bun.file(join(directory, ".zcode", "cli", "db", "db.sqlite")).exists()).toBe(false);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("shows a missing resume target without exposing unrelated runtime diagnostics", async () => {
    const directory = await mkdtemp(join(tmpdir(), "zcode-launcher-missing-session-"));
    const fakeNode = join(directory, "fake-node");
    await writeFile(fakeNode, [
      "#!/bin/sh",
      "printf '%s\\n' 'ProviderBusinessError: internal diagnostics' >&2",
      "printf '%s' 'Error: Session not ' >&2",
      "printf '%s\\n' 'found: sess_missing_target' >&2",
      "exit 1",
      ""
    ].join("\n"));
    await chmod(fakeNode, 0o755);
    try {
      const result = await run(["--cwd", directory, "--resume", "sess_missing_target"], "", {
        ZCODE_NODE: fakeNode, ZCODE_TUI_RUNTIME_LOG: join(directory, "runtime.log")
      });
      expect(result.code).toBe(1);
      expect(result.stderr).toContain("Session not found: sess_missing_target");
      expect(result.stderr).toContain("zcode logs --tail");
      expect(result.stderr).not.toContain("ProviderBusinessError");
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  test("zcode logs lists diagnostic paths and tails stderr and runtime event files without launching the runtime", async () => {
    const directory = await mkdtemp(join(tmpdir(), "zcode-launcher-logs-"));
    const stderrPath = join(directory, "tui-runtime.log");
    const runtimeDirectory = join(directory, "runtime-events");
    const runtimePath = join(runtimeDirectory, "zcode-test.jsonl");
    await mkdir(runtimeDirectory, { recursive: true });
    await writeFile(stderrPath, "stderr older\nstderr newest\n");
    await writeFile(runtimePath, '{"event":"model.request.started"}\n{"event":"model.request.failed"}\n');
    try {
      const result = await run(["logs", "--tail", "1"], "", {
        HOME: directory,
        USERPROFILE: directory,
        ZCODE_TUI_RUNTIME_LOG: stderrPath,
        ZCODE_LOG_DIR: runtimeDirectory,
        ZCODE_NODE: join(directory, "runtime-must-not-launch")
      });
      expect(result.code).toBe(0);
      expect(result.stdout).toContain(stderrPath);
      expect(result.stdout).toContain(runtimePath);
      expect(result.stdout).toContain("stderr newest");
      expect(result.stdout).toContain("model.request.failed");
      expect(result.stdout).not.toContain("stderr older");
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  test("zcode logs warns when the captured TUI stderr has reached its size limit", async () => {
    const directory = await mkdtemp(join(tmpdir(), "zcode-launcher-logs-capped-"));
    const stderrPath = join(directory, "tui-runtime.log");
    const runtimeDirectory = join(directory, "runtime-events");
    await mkdir(runtimeDirectory, { recursive: true });
    const file = await open(stderrPath, "w");
    try { await file.truncate(2 * 1024 * 1024); }
    finally { await file.close(); }
    try {
      const result = await run(["logs"], "", {
        HOME: directory,
        USERPROFILE: directory,
        ZCODE_TUI_RUNTIME_LOG: stderrPath,
        ZCODE_LOG_DIR: runtimeDirectory
      });
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("reached the 2 MiB limit");
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  test("zcode logs explains when a large file tail is limited to the latest 128 KiB", async () => {
    const directory = await mkdtemp(join(tmpdir(), "zcode-launcher-logs-tail-limit-"));
    const stderrPath = join(directory, "tui-runtime.log");
    const runtimeDirectory = join(directory, "runtime-events");
    await mkdir(runtimeDirectory, { recursive: true });
    await writeFile(stderrPath, `${"older diagnostic line\n".repeat(10_000)}latest diagnostic line\n`);
    try {
      const result = await run(["logs", "--tail", "1"], "", {
        HOME: directory,
        USERPROFILE: directory,
        ZCODE_TUI_RUNTIME_LOG: stderrPath,
        ZCODE_LOG_DIR: runtimeDirectory
      });
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("last 1 lines from the last 128 KiB");
      expect(result.stdout).toContain("latest diagnostic line");
      expect(result.stdout).not.toContain("older diagnostic line");
      expect(result.stdout).not.toContain("Run `zcode logs --tail`");
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  test("zcode logs rejects invalid tail sizes", async () => {
    const result = await run(["logs", "--tail", "1001"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("1 to 1000");
  });

  test("shows an actionable error when an interactive model does not exist", async () => {
    const directory = await mkdtemp(join(tmpdir(), "zcode-launcher-invalid-model-"));
    const fakeNode = join(directory, "fake-node");
    await writeFile(fakeNode, [
      "#!/bin/sh",
      "printf '%s\\n' 'Error: Provider Registry 中不存在 Model: provider/missing' >&2",
      "exit 1",
      ""
    ].join("\n"));
    await chmod(fakeNode, 0o755);
    try {
      const result = await run(["--model", "provider/missing"], "", {
        HOME: directory, USERPROFILE: directory, ZCODE_NODE: fakeNode,
        ZCODE_TUI_RUNTIME_LOG: join(directory, "runtime.log"),
        ZCODE_BUILTIN_PROVIDER_CONFIG_FILE: join(directory, "unavailable-builtin.json")
      });
      expect(result.code).toBe(1);
      expect(result.stderr).toContain("Unknown model: provider/missing");
      expect(result.stderr).not.toContain("Provider Registry");
      expect(result.stderr).not.toContain("exited with status 1");
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  test("rejects a locally known invalid --model before starting the runtime", async () => {
    const directory = await mkdtemp(join(tmpdir(), "zcode-launcher-model-preflight-"));
    const fakeNode = join(directory, "fake-node");
    const personalPath = join(directory, "personal.json");
    const builtinPath = join(directory, "builtin.json");
    const runtimeMarker = join(directory, "runtime-started");
    await writeFile(fakeNode, `#!/bin/sh\nprintf started > '${runtimeMarker}'\nexit 99\n`);
    await chmod(fakeNode, 0o755);
    await writeFile(personalPath, JSON.stringify(providerFixture({ providerId: "custom", modelId: "known" })));
    await writeFile(builtinPath, JSON.stringify(providerFixture({ providerId: "builtin", modelId: "available" })));
    try {
      const result = await run(["--model", "custom/missing"], "", {
        HOME: directory,
        USERPROFILE: directory,
        ZCODE_NODE: fakeNode,
        ZCODE_DATA_BASE_DIR: directory,
        ZCODE_PERSONAL_PROVIDER_CONFIG_FILE: personalPath,
        ZCODE_BUILTIN_PROVIDER_CONFIG_FILE: builtinPath
      });
      expect(result.code).toBe(1);
      expect(result.stderr).toContain("Unknown model: custom/missing");
      expect(await Bun.file(runtimeMarker).exists()).toBe(false);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test.skipIf(process.platform === "win32").each([{ args: [] }, { args: ["-p", "Answer exactly: pong"] }])(
    "forwards an account model missing from local catalogs to the runtime (%j)", async ({ args }) => {
      const directory = await mkdtemp(join(tmpdir(), "zcode-launcher-account-model-"));
      const fakeNode = join(directory, "fake-node");
      const personalPath = join(directory, "personal.json");
      const builtinPath = join(directory, "builtin.json");
      const providerId = "account:zai-individual-coding-plan";
      const model = `${providerId}/GLM-5.4`;
      await writeFile(fakeNode, [
        `#!${node}`,
        "console.log(JSON.stringify({ model: process.env.ZCODE_CLI_PROMPT_MODEL, args: process.argv.slice(3) }));",
        ""
      ].join("\n"));
      await chmod(fakeNode, 0o755);
      await writeFile(personalPath, JSON.stringify(providerFixture({ providerId: "custom", modelId: "known" })));
      await writeFile(builtinPath, JSON.stringify(providerFixture({ providerId, modelId: "GLM-5.3" })));
      try {
        const result = await run(["--model", model, ...args], "", {
          HOME: directory,
          USERPROFILE: directory,
          ZCODE_NODE: fakeNode,
          ZCODE_DATA_BASE_DIR: directory,
          ZCODE_PERSONAL_PROVIDER_CONFIG_FILE: personalPath,
          ZCODE_BUILTIN_PROVIDER_CONFIG_FILE: builtinPath
        });
        expect(result.code, result.stderr).toBe(0);
        const forwarded = JSON.parse(result.stdout);
        expect(forwarded.model).toBe(model);
        expect(forwarded.args).not.toContain("--model");
        for (const arg of args) expect(forwarded.args).toContain(arg);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    }
  );

  test("adds a local marketplace and installs its Plugin end to end", async () => {
    const marketplace = join(home, "fixture-marketplace");
    const plugin = join(marketplace, "plugin");
    await mkdir(join(plugin, ".zcode-plugin"), { recursive: true });
    await mkdir(join(plugin, "skills", "smoke-skill"), { recursive: true });
    await writeFile(join(marketplace, "marketplace.json"), `${JSON.stringify({
      name: "cli-smoke-marketplace",
      pluginRoot: ".",
      plugins: [{
        description: "CLI smoke plugin",
        name: "cli-smoke-plugin",
        source: "./plugin",
        version: "1.0.0"
      }]
    }, null, 2)}\n`);
    await writeFile(join(plugin, ".zcode-plugin", "plugin.json"), `${JSON.stringify({
      description: "CLI smoke plugin",
      name: "cli-smoke-plugin",
      skills: "skills",
      version: "1.0.0"
    }, null, 2)}\n`);
    await writeFile(join(plugin, "skills", "smoke-skill", "SKILL.md"), [
      "---",
      "name: smoke-skill",
      "description: Verify marketplace installation.",
      "---",
      "",
      "Verify installation.",
      ""
    ].join("\n"));

    const added = await run(["plugins", "marketplace", "add", marketplace, "--yes", "--json"]);
    expect(added.code).toBe(0);
    expect(JSON.parse(added.stdout)).toMatchObject({
      marketplace: { id: "cli-smoke-marketplace", pluginCount: 1 },
      diagnostics: []
    });

    const installed = await run([
      "plugins",
      "install",
      "cli-smoke-plugin@cli-smoke-marketplace",
      "--yes",
      "--json"
    ]);
    expect(installed.code).toBe(0);
    expect(JSON.parse(installed.stdout)).toMatchObject({
      installedPlugins: expect.arrayContaining([
        expect.objectContaining({
          enabled: true,
          id: "cli-smoke-plugin@cli-smoke-marketplace"
        })
      ]),
      diagnostics: []
    });

    const plugins = await run(["plugins", "list", "--json"]);
    expect(JSON.parse(plugins.stdout)).toEqual(expect.arrayContaining([
      expect.objectContaining({
        enabled: true,
        id: "cli-smoke-plugin@cli-smoke-marketplace",
        skillCount: 1
      })
    ]));

    const skills = await run(["skills", "list", "--json"]);
    expect(JSON.parse(skills.stdout).skills).toEqual(expect.arrayContaining([
      expect.objectContaining({ qualifiedName: "cli-smoke-plugin:smoke-skill" })
    ]));
  }, 30_000);
});
