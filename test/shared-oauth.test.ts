import { expect, test } from "bun:test";
import { sharedOAuthCredentialReader, zaiBusinessAccessToken } from "../src/shared-oauth.ts";

const zai = "account:zai-individual-coding-plan", bigmodel = "account:bigmodel-individual-coding-plan";
const identity = (id: string) => `account-provider:${id}:identity`;
const source = (id: string) => `account-provider:${id}:auth-source`;
const catalog = async () => [{ providerId: zai, family: "zai" as const }, { providerId: bigmodel, family: "bigmodel" as const }];

function fixture(initial: Record<string, string> = {}) {
  const values: Record<string, string> = { ...initial };
  const reads: string[][] = [];
  let onRead: (() => void) | undefined;
  const store = { async loadMany(keys: string[]) {
    reads.push(keys);
    onRead?.();
    if (keys.some(key => values[key] === "corrupt")) throw new Error("decrypt failed");
    return Object.fromEntries(keys.map(key => [key, values[key] ?? null]));
  } };
  return { values, reads, reader: sharedOAuthCredentialReader(store, catalog), setReadHook(hook: typeof onRead) { onRead = hook; } };
}

test("switching the active platform disconnects stale OAuth markers from the previous platform", async () => {
  const f = fixture({ "oauth:active_provider": "bigmodel", "oauth:bigmodel:user_info": JSON.stringify({ id: "bigmodel-user" }),
    [source(zai)]: "oauth", [identity(zai)]: "old-zai-user", "oauth:zai:user_info": "corrupt" });
  expect(await f.reader.loadMany([identity(zai), identity(bigmodel)])).toEqual({ [identity(zai)]: null, [identity(bigmodel)]: "bigmodel-user" });
  expect(f.reads.flat()).not.toContain("oauth:zai:user_info");
});

test("zai_cn OAuth identity maps to bigmodel while reading and validating the raw provider", async () => {
  const f = fixture({
    "oauth:active_provider": "zai_cn",
    "oauth:zai_cn:user_info": JSON.stringify({ user_id: "china-user" }),
    [source(zai)]: "oauth",
    [source(bigmodel)]: "oauth",
    [identity(zai)]: "stale-zai-user",
    [identity(bigmodel)]: "stale-bigmodel-user",
  });
  expect(await f.reader.loadMany([identity(zai), identity(bigmodel)])).toEqual({
    [identity(zai)]: null,
    [identity(bigmodel)]: "china-user",
  });
  expect(f.reads.flat()).toContain("oauth:zai_cn:user_info");
  expect(f.reads.flat()).not.toContain("oauth:bigmodel:user_info");
});

test("a zai_cn identity is discarded if the raw active provider changes during lookup", async () => {
  const f = fixture({
    "oauth:active_provider": "zai_cn",
    "oauth:zai_cn:user_info": JSON.stringify({ user_id: "china-user" }),
    [source(bigmodel)]: "oauth",
  });
  f.setReadHook(() => { if (f.reads.length === 3) f.values["oauth:active_provider"] = "bigmodel"; });
  expect(await f.reader.load(identity(bigmodel))).toBeNull();
});

test("a missing or malformed profile cannot reuse a stale CLI identity", async () => {
  const f = fixture({ "oauth:active_provider": "zai", [identity(zai)]: "old-user" });
  for (const value of ["", "{", "{}", '{"user_id":42}', '{"user_id":" "}']) {
    f.values["oauth:zai:user_info"] = value;
    expect(await f.reader.load(identity(zai))).toBeNull();
  }
});

test("login cannot publish an OAuth token or project token as a business credential", () => {
  expect(zaiBusinessAccessToken({ zaiBusinessToken: " business-token " })).toBe("business-token");
  expect(() => zaiBusinessAccessToken({})).toThrow("business access token");
  expect(() => zaiBusinessAccessToken({ zaiBusinessToken: " " })).toThrow("business access token");
});
