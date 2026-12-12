const assert = require("node:assert/strict");
const { fork, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const test = require("node:test");
const bridge = require("../../vendor/cli-config.cjs");

const task = outputFile => ({ outputFile, agentId: "agent-306", childSessionId: "child-306", executionId: crypto.randomUUID() });
const nextTick = () => new Promise(resolve => setImmediate(resolve));

if (process.argv[2] === "contender") {
  process.once("message", async output => {
    try {
      await bridge.withSubagentExecution(task(output), true, () => new Promise(resolve => {
        process.send("acquired");
        process.once("message", resolve);
      }));
    } catch (error) {
      process.send(error.message);
    } finally {
      process.disconnect();
    }
  });
} else if (process.argv[2] === "late-cleanup") {
  (async () => {
    const directory = await mkdtemp(join(tmpdir(), "agent-late-cleanup-"));
    try {
      for (const rejects of [false, true]) {
        let register;
        await bridge.withSubagentExecution(task(join(directory, "output.txt")), false, async () => {
          register = bridge.bindSubagentExecution(work => bridge.trackSubagentExecution(work));
          // This descendant keeps the original AsyncLocalStorage context after
          // its owner completes, reproducing #320 even without callback binding.
          setImmediate(() => bridge.trackSubagentExecution(Promise.resolve()));
        });
        const cleanup = rejects ? Promise.reject(new Error("fixture cleanup failed")) : Promise.resolve();
        // The native port already observes the cleanup outcome. The ownership
        // observer must not introduce another rejected promise on release.
        cleanup.catch(() => {});
        register(cleanup);
        await nextTick();
        await nextTick();
      }
      process.stdout.write("late cleanup completed\n");
    } finally { await rm(directory, { recursive: true, force: true }); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  test("late asynchronous cleanup cannot revive a closed lease or crash the process", () => {
    const child = spawnSync(process.execPath, ["--unhandled-rejections=strict", __filename, "late-cleanup"], {
      encoding: "utf8", timeout: 5_000
    });
    assert.ifError(child.error);
    assert.equal(child.status, 0, child.stderr);
    assert.equal(child.stdout, "late cleanup completed\n");
    const diagnostics = child.stderr.split("\n").filter(line => line.startsWith("{")).map(line => JSON.parse(line));
    assert.equal(diagnostics.length, 2, child.stderr);
    assert.ok(diagnostics.every(event => event.event === "subagent.execution.late_tracking"));
    assert.doesNotMatch(child.stderr, /ERR_INVALID_STATE|database is not open|release_failed/);
  });

  test("detached work and cleanup keep their original lock when another agent registers cleanup", async () => {
    const directory = await mkdtemp(join(tmpdir(), "agent-cleanup-owner-"));
    try {
      for (const rejects of [false, true]) {
        const owner = task(join(directory, `owner-${rejects}`, "output.txt"));
        const other = task(join(directory, `other-${rejects}`, "output.txt"));
        const child = Promise.withResolvers();
        const cleanup = Promise.withResolvers();
        let register;
        await bridge.withSubagentExecution(owner, false, async () => {
          await writeFile(join(directory, `owner-${rejects}`, "metadata.json"), JSON.stringify({ ...owner, status: "completed" }));
          // The entire runner must be retained before returning its background
          // receipt, including cancellation paths that settle before the child.
          bridge.trackSubagentExecution(child.promise);
          register = bridge.bindSubagentExecution(work => bridge.trackSubagentExecution(work));
        });
        try {
          await bridge.withSubagentExecution(other, false, async () => {
            try {
              register(cleanup.promise);
              rejects ? child.reject(new Error("fixture child cancelled")) : child.resolve();
              await nextTick();
              assert.equal(bridge.subagentExecutionState(owner.outputFile, owner.childSessionId), "held");
              await assert.rejects(bridge.withSubagentExecution({ ...owner, executionId: crypto.randomUUID() }, true,
                async () => assert.fail("Cleanup still owns this execution")), /still owned/);
              assert.equal(bridge.subagentExecutionState(other.outputFile, other.childSessionId), "held");
            } finally {
              rejects ? cleanup.reject(new Error("fixture cleanup failed")) : cleanup.resolve();
              await nextTick();
            }
            assert.equal(bridge.subagentExecutionState(owner.outputFile, owner.childSessionId), "released");
            assert.equal(bridge.subagentExecutionState(other.outputFile, other.childSessionId), "held");
            await bridge.withSubagentExecution({ ...owner, executionId: crypto.randomUUID() }, true, async () => {});
          });
        } finally {
          child.resolve();
          cleanup.resolve();
          await nextTick();
        }
      }
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  test("simultaneous cold resumes have one owner and legacy running metadata cannot be claimed", async () => {
    const directory = await mkdtemp(join(tmpdir(), "agent-ownership-"));
    const output = join(directory, "output.txt");
    const metadata = join(directory, "metadata.json");
    const workers = [];
    try {
      await writeFile(metadata, JSON.stringify({ ...task(output), status: "running" }));
      await assert.rejects(bridge.withSubagentExecution(task(output), true, () => assert.fail()), /owner is unknown/);
      assert.equal(bridge.subagentExecutionState(output, task(output).childSessionId), "unknown");
      await writeFile(metadata, JSON.stringify({ ...task(output), status: "completed" }));
      const results = await Promise.all([0, 1].map(async () => {
        const worker = fork(__filename, ["contender"], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
        workers.push(worker);
        const response = once(worker, "message");
        worker.send(output);
        return (await response)[0];
      }));
      assert.equal(results.filter(result => result === "acquired").length, 1);
      assert.match(results.find(result => result !== "acquired"), /still owned/);
    } finally {
      await Promise.all(workers.map(async worker => {
        if (worker.exitCode !== null || worker.signalCode !== null) return;
        const exited = once(worker, "exit");
        worker.kill();
        await exited;
      }));
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("stale stop and restart requests never reach the current execution", async () => {
    const calls = [];
    const current = { taskId: "agent", type: "local_agent", status: "running", executionId: "second" };
    const app = { runtime: { runtimeTaskRegistry: { get: () => current },
      stopBackgroundTask: async (...args) => { calls.push(args); return { ok: true }; },
      subagentPort: { sendMessage: () => assert.fail() } } };
    await assert.rejects(bridge.stopTuiBackgroundTask(app, "agent", "first"), /no longer available/);
    await assert.rejects(bridge.sendTuiBackgroundTaskMessage(app, {}, {
      taskId: "agent", executionId: "first", restart: true, message: "continue"
    }), /no longer available/);
    assert.deepEqual(calls, []);
    await bridge.stopTuiBackgroundTask(app, "agent", "second");
    assert.deepEqual(calls, [["agent", { expectedExecutionId: "second", initiator: "user", strict: true }]]);
  });

  test("cold history preserves terminal output and leaves unowned tasks out of the live registry", async () => {
    const registry = { get: () => undefined, all: () => ({}), register: () => assert.fail() };
    const agent = status => ({ agentId: status, childSessionId: status, toolCallId: status,
      subagentType: "general-purpose", title: "fixture", status, summary: "saved result", startedAt: 10 });
    const app = { sessionId: "parent", readExecutionState: () => ({}),
      runtime: { runtimeTaskRegistry: registry, getProjection: () => ({}) },
      readSubagents: async ({ endedCursor }) => endedCursor
        ? { running: [], ended: { items: [agent("failed"), agent("cancelled")] } }
        : { running: [agent("running")], ended: { items: [agent("success"), agent("lost")], nextCursor: "more" } } };
    await bridge.restoreTuiBackgroundTasks(app);
    const projection = await bridge.readTuiRuntimeProjection(app, {});
    assert.deepEqual(Object.fromEntries(projection.backgroundTasks.map(row => [row.agentId, row.status])), {
      running: "owner_unknown", lost: "owner_unknown", success: "completed", failed: "failed", cancelled: "killed"
    });
    assert.ok(projection.backgroundTasks.every(row => row.cancellable === false));
    assert.equal(bridge.historicalTaskOutput(registry, "success").output.content[0].text, "saved result");
    assert.equal(bridge.historicalTaskOutput(registry, "running"), undefined);
  });
}
