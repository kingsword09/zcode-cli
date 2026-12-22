/*
 * The runtime's `setModel` accepts either a `provider/model` string or a model
 * selection object. When the object form names a provider that is missing from
 * the Provider Registry the validation helper returns nothing, and the runtime
 * interpolates that raw object into the error:
 *
 *   `Provider Registry 中不存在 Model: ${selection}` -> "... Model: [object Object]"
 *
 * The user cannot tell which provider/model failed. Serialize the selection the
 * same way the rest of the runtime does (`provider/model$reasoningLevel`) so the
 * message identifies the missing model.
 */
const setModelErrorPattern = /Provider Registry \\u4E2D\\u4E0D\\u5B58\\u5728 Model: \$\{([A-Za-z_$][\w$]*)\}`\)/u;
const serializedMarker = String.raw`Provider Registry \u4E2D\u4E0D\u5B58\u5728 Model: ` + "${typeof ";

function incompatible(detail: string): never {
  throw new Error(`ZCode runtime is incompatible with model error serialization (${detail}).`);
}

function describeModel(variable: string): string {
  return `typeof ${variable}=="string"?${variable}:(${variable}&&${variable}.providerId!=null`
    + `&&${variable}.modelId!=null?${variable}.providerId+"/"+${variable}.modelId`
    + `+(${variable}.options?.reasoningLevel?"$"+${variable}.options.reasoningLevel:""):JSON.stringify(${variable}))`;
}

export function hasRuntimeModelErrorSerialization(runtime: string): boolean {
  return runtime.includes(serializedMarker) && !setModelErrorPattern.test(runtime);
}

export function patchRuntimeModelErrorSerialization(runtime: string): string {
  const matches = [...runtime.matchAll(new RegExp(setModelErrorPattern.source, "gu"))];
  if (matches.length === 0) {
    if (hasRuntimeModelErrorSerialization(runtime)) return runtime;
    incompatible("setModel message missing or ambiguous");
  }
  if (matches.length !== 1) incompatible("setModel message missing or ambiguous");
  const match = matches[0]!;
  const variable = match[1]!;
  const target = match[0]!;
  const interpolation = `\${${variable}}`;
  if (!target.includes(interpolation)) incompatible("setModel selection interpolation missing");
  const replacement = `\${${describeModel(variable)}}`;
  return runtime.replace(target, () => target.replace(interpolation, () => replacement));
}
