import { expect, test } from "bun:test";
import { hasRuntimeNativePollingOAuth } from "../../scripts/runtime-oauth-polling.ts";

test("native OAuth polling recognizes dollar signs in minified function names", () => {
  const runtime = `
    r(login$,"loginZCodeCli");
    r(bigmodel$,"loginBigmodelCodingPlan");
    r(poll$,"pollUntilReady");
    async function login$(e={}) {
      const credentialKeys={}, oauth={};
      poll$({authSource:"oauth"});
      return {authSource:"oauth",[credentialKeys.zcodeJwtToken]:oauth.token,[credentialKeys.bigmodelAccessToken]:oauth.accessToken,};
    }
    async function bigmodel$(e={}) {
      return login$({...e,providerId:"bigmodel"});
    }
  `;

  expect(hasRuntimeNativePollingOAuth(runtime)).toBe(true);
});
