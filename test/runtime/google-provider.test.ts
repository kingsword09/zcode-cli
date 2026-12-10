import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";

import { cliSettingsPath, ensureCliSettings, providerConfigPath } from "../../src/model-access.ts";
import { runtimeTestEnv } from "../fixtures/runtime-env.ts";

const root = resolve(import.meta.dir, "../..");
const modelId = "gemini-4-argon";
const apiKey = "fixture-google-key";
const signature = "fixture-google-signature";
const reply = "GOOGLE_FIXTURE_DONE";

type ApiType = "google-generative-ai" | "google-interactions";
type CapturedRequest = { url: URL; headers: Headers; body: Record<string, any> };

function googleResponse(apiType: ApiType, toolCall: boolean): Response {
  let chunks: unknown[];
  if (apiType === "google-generative-ai") {
    chunks = [{ candidates: [{ index: 0, content: { role: "model", parts: toolCall
      ? [{ functionCall: { id: "read_file", name: "Read", args: { file_path: "sample.txt" } }, thoughtSignature: signature }]
      : [{ text: reply }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 5, totalTokenCount: 25 }, modelVersion: modelId }];
  } else {
    chunks = [
      { event_type: "interaction.created", interaction: { id: "fixture-interaction", model: modelId, status: "in_progress" } },
      ...toolCall ? [
        { event_type: "step.start", index: 0, step: { type: "thought", signature, summary: [{ type: "text", text: "Read the file." }] } },
        { event_type: "step.stop", index: 0 },
        { event_type: "step.start", index: 1, step: { type: "function_call", id: "read_file", name: "Read" } },
        { event_type: "step.delta", index: 1, delta: { type: "arguments_delta", arguments: JSON.stringify({ file_path: "sample.txt" }) } },
        { event_type: "step.stop", index: 1 }
      ] : [
        { event_type: "step.start", index: 0, step: { type: "model_output", content: [{ type: "text", text: "" }] } },
        { event_type: "step.delta", index: 0, delta: { type: "text", text: reply } },
        { event_type: "step.stop", index: 0 }
      ],
      { event_type: "interaction.completed", interaction: { id: "fixture-interaction", status: toolCall ? "requires_action" : "completed",
        usage: { total_input_tokens: 20, total_output_tokens: 5 } } }
    ];
  }
  return new Response(chunks.map(chunk => "data: " + JSON.stringify(chunk) + "\n\n").join(""), {
    headers: { "content-type": "text/event-stream" }
  });
}

test.each(["google-generative-ai", "google-interactions"] as ApiType[])(
  "%s uses template models, signs tool history and resumes it through the launcher", async apiType => {
    const directory = await mkdtemp(join(tmpdir(), "zcode-google-"));
    const env = runtimeTestEnv(directory);
    const requests: CapturedRequest[] = [];
    let reject = false;
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(request) {
      requests.push({ url: new URL(request.url), headers: request.headers, body: await request.json() as Record<string, any> });
      if (reject) return Response.json({ error: { code: 401, status: "UNAUTHENTICATED", message: "GOOGLE_FIXTURE_INVALID_KEY" } }, { status: 401 });
      return googleResponse(apiType, requests.length === 1);
    } });
    try {
      await ensureCliSettings(env);
      const settings = JSON.parse(await readFile(cliSettingsPath(env), "utf8"));
      settings.plugins.enabled = false;
      settings.memory = { use: false, write: false, autoConsolidate: false };
      settings.features = { compact: false, rewind: false, subagent: false, memory: false, skill: false, mcp: false };
      await writeFile(cliSettingsPath(env), JSON.stringify(settings));
      await writeFile(join(directory, "sample.txt"), "GOOGLE_FILE_CONTENT");
      const provider = { schemaVersion: 1, config: {
        providerConfigRules: { providerRules: [{ providerId: "my-google",
          templateId: apiType === "google-interactions" ? "google" : "opencode-go-google",
          config: { group: "standard-personal", access: { type: "api-key", apiKey }, api: { baseUrl: server.url.origin + "/v1beta" } }
        }] },
        modelConfigRules: { providerModelRules: [], manualProviderModelRules: [] },
        defaultModelSelection: { providerId: "my-google", modelId }
      } };
      await mkdir(dirname(providerConfigPath(env)), { recursive: true });
      await writeFile(providerConfigPath(env), JSON.stringify(provider));
      const run = async (args: string[] = []) => {
        const node = Bun.which("node");
        if (!node) throw new Error("Node.js is required for Google runtime tests.");
        const child = Bun.spawn([node, join(root, "bin/zcode.js"), "-p", "Read sample.txt and reply.",
          "--model", "my-google/" + modelId, "--effort", "low", "--output-format", "json", "--mode", "build", ...args], {
          cwd: directory, env: { ...env, ZCODE_NODE: node, ZCODE_MODEL_RETRY_MAX_RETRIES: "0", NO_UPDATE_NOTIFIER: "1" },
          stdin: "ignore", stdout: "pipe", stderr: "pipe"
        });
        const timer = setTimeout(() => child.kill("SIGKILL"), 20_000);
        try {
          const [code, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
          return { code, stdout, stderr };
        } finally { clearTimeout(timer); }
      };
      const first = await run();
      expect(first.code, first.stderr + first.stdout).toBe(0);
      expect(first.stdout).toContain(reply);
      expect(requests).toHaveLength(2);
      expect(JSON.stringify(requests[1]!.body)).toContain(signature);
      expect(JSON.stringify(requests[1]!.body)).toContain("GOOGLE_FILE_CONTENT");
      expect(JSON.stringify(requests[1]!.body)).not.toContain("skip_thought_signature_validator");
      const db = new Database(join(directory, ".zcode/cli/db/db.sqlite"));
      let sessionId: string;
      try {
        sessionId = (db.query("SELECT session_id FROM session_entry WHERE type = 'runtime/model_selection' LIMIT 1").get() as { session_id: string }).session_id;
      } finally { db.close(); }
      const resumed = await run(["--resume", sessionId]);
      expect(resumed.code, resumed.stderr + resumed.stdout).toBe(0);
      expect(resumed.stdout).toContain(reply);
      expect(requests).toHaveLength(3);
      expect(JSON.stringify(requests[2]!.body)).toContain(signature);
      for (const request of requests) {
        expect(request.headers.get("x-goog-api-key")).toBe(apiKey);
        if (apiType === "google-interactions") {
          expect(request.url.pathname).toBe("/v1beta/interactions");
          expect(request.body.store).toBe(false);
          expect(request.body).not.toHaveProperty("previous_interaction_id");
          expect(request.body.generation_config).toMatchObject({ thinking_level: "low", thinking_summaries: "auto" });
          expect(request.body.generation_config.max_output_tokens).toBeGreaterThan(0);
        } else {
          expect(request.url.pathname).toBe("/v1beta/models/" + modelId + ":streamGenerateContent");
          expect(request.url.searchParams.get("alt")).toBe("sse");
          expect(request.body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "low" });
          expect(request.body.generationConfig.maxOutputTokens).toBeGreaterThan(0);
          expect(JSON.stringify(request.body)).not.toContain("thinkingBudget");
        }
      }
      reject = true;
      const failure = await run();
      expect(failure.code).not.toBe(0);
      expect(failure.stderr + failure.stdout).toContain("GOOGLE_FIXTURE_INVALID_KEY");
      expect(failure.stderr + failure.stdout).not.toContain(apiKey);
      expect(requests).toHaveLength(4);
      expect(JSON.parse(await readFile(providerConfigPath(env), "utf8"))).toEqual(provider);
    } finally {
      server.stop(true);
      await rm(directory, { recursive: true, force: true });
    }
  }, 60_000
);
