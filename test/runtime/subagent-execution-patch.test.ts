import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parse } from "acorn";
import { patchSubagentCleanupTracking, patchSubagentExecution, patchSubagentPromiseTracking } from "../../scripts/runtime-subagent-execution.ts";
import { hasRuntimeTrackedDetachedAgentLifecycle } from "../../scripts/sync-runtime.ts";

const detachedLifecycle = 'onSessionStartFailed:ready.reject},lifecycle.dispose),!0,task.agentId);try{await ready.promise}';
const nativeReleaseTracker = 'let release=r(()=>{if(pending.delete(work),taskId===void 0)return;let tasks=byTask.get(taskId);tasks?.delete(work),tasks?.size===0&&byTask.delete(taskId)},"release");return work.then(release,error=>{release(),suppress&&errors.push(error)}),work';

test("detached lifecycle verification recognizes the runtime's release callback", () => {
  const runtime = readFileSync(new URL("../../vendor/zcode.cjs", import.meta.url), "utf8");
  expect(hasRuntimeTrackedDetachedAgentLifecycle(runtime)).toBe(true);
  expect(hasRuntimeTrackedDetachedAgentLifecycle(`${detachedLifecycle}${nativeReleaseTracker}`)).toBe(true);
  expect(hasRuntimeTrackedDetachedAgentLifecycle(`${detachedLifecycle}${nativeReleaseTracker.replace("suppress&&errors.push(error)", "void 0")}`)).toBe(false);
  expect(hasRuntimeTrackedDetachedAgentLifecycle(`${detachedLifecycle}.then(()=>pending.delete(work),error=>{pending.delete(work),errors.push(error)})`)).toBe(true);
});

test("subagent execution tracking supports the expression-bodied runtime port", () => {
  const patched = patchSubagentPromiseTracking(
    "const track=(work,suppress=!1)=>(pending.add(work),work);"
  );

  expect(patched).toContain(".trackSubagentExecution(work),pending.add(work)");
  expect(() => parse(`function fixture(){${patched}}`, { ecmaVersion: "latest" })).not.toThrow();
});

test("subagent execution tracking supports the block-bodied runtime port", () => {
  const patched = patchSubagentPromiseTracking(
    "const track=(work,suppress=!1,child)=>{if(pending.add(work),child!==void 0){}};"
  );

  expect(patched).toContain(".trackSubagentExecution(work),pending.add(work)");
  expect(() => parse(`function fixture(){${patched}}`, { ecmaVersion: "latest" })).not.toThrow();
});

test("native cleanup callbacks retain their original execution context", () => {
  const patched = patchSubagentCleanupTracking(
    "(options.registerCleanup=work=>void track(work,!1,options.agentId),runner(options));"
  );
  let context = "original";
  let cleanup: ((work: Promise<void>) => void) | undefined;
  const events: unknown[] = [];
  const options: { agentId: string; registerCleanup?: (work: Promise<void>) => void } = { agentId: "child" };
  const bridge = { bindSubagentExecution(callback: (work: Promise<void>) => void) {
    const owner = context;
    return (work: Promise<void>) => {
      const previous = context;
      context = owner;
      try { return callback(work); } finally { context = previous; }
    };
  } };
  new Function("require", "__dirname", "options", "track", "runner", patched)(
    (name: string) => name === "node:path" ? { join: () => "bridge" } : bridge, "fixture", options,
    (_work: Promise<void>, _suppress: boolean, child: string) => events.push({ context, child }),
    () => { cleanup = options.registerCleanup; }
  );
  context = "different-agent";
  cleanup!(Promise.resolve());
  expect(events).toEqual([{ context: "original", child: "child" }]);
  expect(context).toBe("different-agent");
});

test("native cleanup tracking fails closed when its runtime anchor changes", () => {
  expect(() => patchSubagentCleanupTracking("options.registerCleanup=changed;")).toThrow("Incompatible subagent runtime anchor");
});

test("complete runtime ownership patches are idempotent and reject missing cleanup binding", () => {
  const runtime = readFileSync(new URL("../../vendor/zcode.cjs", import.meta.url), "utf8");
  expect(patchSubagentExecution(runtime) === runtime).toBe(true);
  expect(() => patchSubagentExecution(runtime.replace(".bindSubagentExecution(", ".outdatedCleanupBinding(")))
    .toThrow("Incomplete subagent execution patch");
});
