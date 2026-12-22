import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";
import {
  hasRuntimeModelErrorSerialization,
  patchRuntimeModelErrorSerialization
} from "../../scripts/runtime-model-error-patches.ts";

const vendorFile = fileURLToPath(new URL("../../vendor/zcode.cjs", import.meta.url));

function loadSetModel(source: string): (selection: unknown) => unknown {
  const module = { exports: {} as { setModel?: (selection: unknown) => unknown } };
  new Function("module", source)(module);
  return module.exports.setModel!;
}

const snippet = [
  "function r(fn){return fn}",
  "function check(){return undefined}",
  "const setModel=r(async(l,p)=>{let h=check(l);"
    + "if(!h)throw new Error(`Provider Registry \\u4E2D\\u4E0D\\u5B58\\u5728 Model: ${l}`);"
    + 'return l},"setModel");',
  "module.exports={setModel};"
].join("\n");

test("setModel errors name the missing provider/model instead of interpolating the selection object", () => {
  expect(hasRuntimeModelErrorSerialization(snippet)).toBe(false);
  const patched = patchRuntimeModelErrorSerialization(snippet);
  expect(patched).not.toBe(snippet);
  expect(hasRuntimeModelErrorSerialization(patched)).toBe(true);
  expect(patched).toContain('Model: ${typeof l=="string"?l:');
  expect(() => new Function(patched)).not.toThrow();
  expect(patchRuntimeModelErrorSerialization(patched)).toBe(patched);

  const setModel = loadSetModel(patched);
  expect(() => setModel({ providerId: "account:acct", modelId: "GLM-5.4" }))
    .toThrow("Provider Registry 中不存在 Model: account:acct/GLM-5.4");
  expect(() => setModel({ providerId: "account:acct", modelId: "GLM-5.4", options: { reasoningLevel: "high" } }))
    .toThrow("Provider Registry 中不存在 Model: account:acct/GLM-5.4$high");
  expect(() => setModel("account:acct/GLM-5.4"))
    .toThrow("Provider Registry 中不存在 Model: account:acct/GLM-5.4");
});

test("an unrelated serialization marker does not satisfy the runtime patch check", () => {
  const withDecoy = "const unrelated = `Model: ${typeof model}`;";
  expect(hasRuntimeModelErrorSerialization(withDecoy)).toBe(false);
  expect(() => patchRuntimeModelErrorSerialization(withDecoy))
    .toThrow("setModel message missing or ambiguous");
});

test("ambiguous setModel error anchors fail instead of patching only one occurrence", () => {
  expect(() => patchRuntimeModelErrorSerialization(`${snippet}\n${snippet}`))
    .toThrow("setModel message missing or ambiguous");
});

test.skipIf(!existsSync(vendorFile))("the real runtime setModel error is serialized without breaking the bundle", async () => {
  const runtime = await readFile(vendorFile, "utf8");
  const patched = patchRuntimeModelErrorSerialization(runtime);
  expect(hasRuntimeModelErrorSerialization(patched)).toBe(true);
  expect(patchRuntimeModelErrorSerialization(patched)).toBe(patched);
  expect(() => parse(patched, { ecmaVersion: "latest", allowReturnOutsideFunction: true })).not.toThrow();
});
