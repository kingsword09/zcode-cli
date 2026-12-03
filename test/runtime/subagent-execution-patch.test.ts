import { expect, test } from "bun:test";
import { parse } from "acorn";
import { patchSubagentPromiseTracking } from "../../scripts/runtime-subagent-execution.ts";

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
