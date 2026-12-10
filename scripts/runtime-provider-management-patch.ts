import { parseExpressionAt } from "acorn";

const identifier = "[A-Za-z_$][\\w$]*";

function fail(reason: string): never {
  throw new Error("ZCode runtime is incompatible with provider management (" + reason + ").");
}

function registeredSymbol(runtime: string, label: string): string {
  const matches = [...runtime.matchAll(new RegExp("r\\((" + identifier + '),"' + label + '"\\)', "gu"))];
  if (matches.length !== 1) fail(label + " symbol missing or ambiguous");
  return matches[0]![1]!;
}

function declaredFunction(runtime: string, name: string): { start: number; end: number; body: string } {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const matches = [...runtime.matchAll(new RegExp("(?:async )?function " + escaped + "\\(", "gu"))];
  if (matches.length !== 1) fail(name + " declaration missing or ambiguous");
  const fn = parseExpressionAt(runtime, matches[0]!.index!, { ecmaVersion: "latest" });
  if (fn.type !== "FunctionExpression") fail(name + " declaration changed");
  return { start: fn.start, end: fn.end, body: runtime.slice(fn.start, fn.end) };
}

export function hasRuntimeProviderManagement(runtime: string): boolean {
  return ["readProviderConfig=async()=>", "createProvider=async", "saveProviderConfig=async",
    "deleteProvider=async", "addProviderModel=", "deleteProviderModel=", "setProviderModelEnabled=", "saveProviderModelConfig=", "resolveProviderModelConfig="]
    .every(marker => runtime.includes(marker));
}

export function patchRuntimeProviderManagement(runtime: string, registryExpression?: string): string {
  if (hasRuntimeProviderManagement(runtime)) return runtime;
  const registryName = registeredSymbol(runtime, "startProcessProviderRegistryRuntime");
  const registry = declaredFunction(runtime, registryName);
  const anchor = "return Object.freeze({accountSource:";
  const offset = registry.body.indexOf(anchor);
  if (offset < 0 || registry.body.indexOf(anchor, offset + 1) >= 0) fail("registry return object missing or ambiguous");
  const owner = /([A-Za-z_$][\w$]*)\.configService\.read\(\)/u.exec(registry.body)?.[1];
  if (!owner) fail("registry config service owner missing");
  const replacement = "return Object.freeze({providerConfigService:" + owner + ".configService,accountSource:";
  runtime = runtime.slice(0, registry.start + offset) + replacement
    + registry.body.slice(offset + anchor.length) + runtime.slice(registry.end);
  const adjustedRegistry = declaredFunction(runtime, registryName);
  if (!adjustedRegistry.body.includes("providerConfigService:" + owner + ".configService")) fail("registry config service exposure failed");

  const bridgeMatch = new RegExp("(" + identifier + ")\\.listModelOptions=async\\(\\)=>").exec(runtime);
  if (!bridgeMatch) fail("TUI bridge missing");
  const bridge = bridgeMatch[1]!;
  const registryAccess = registryExpression ?? `${bridge}.$zReadProviderRegistryRuntime()`;
  const getApp = new RegExp("\\.listModelOptions=async\\(\\)=>\\(await (" + identifier + ")\\(\\)\\)").exec(runtime)?.[1];
  if (!getApp) fail("app accessor missing");
  const providerConfig = registeredSymbol(runtime, "createProviderConfig");
  const modelConfig = new RegExp("(" + identifier + ')=class[^{}]{0,150}\\{static\\{r\\(this,"ModelConfig"\\)').exec(runtime)?.[1];
  if (!modelConfig) fail("model config constructor missing");
  // Share the live app registry; never start a second runtime for settings edits.
  const read = `async()=>{await ${getApp}();let $zRuntime=await ${registryAccess},$zConfig=await $zRuntime.providerConfigService.read(),$zView=$zRuntime.runtime.registryService.getView(),
    $zModelRules=$zConfig.zcodeBuiltinModelRules.constructor.composeEffective($zConfig.zcodeBuiltinModelRules,$zConfig.personalModels),
    $zSafe=$zRule=>{let $zValue=$zRule.config.toJSON(),$zAccess=$zValue.access;return {...$zRule,config:{...$zValue,...$zAccess?{access:{...$zAccess,apiKey:""}}:{}},apiKeyConfigured:typeof $zAccess?.apiKey==="string"&&!!$zAccess.apiKey.trim()}},
    $zProviders=$zConfig.zcodeBuiltinProviders.overlay($zConfig.personalProviders).rules().map($zRule=>{let $zTemplate=$zRule.templateId?$zConfig.zcodeBuiltinProviderTemplates.get($zRule.templateId)?.config:void 0;return {...$zRule,config:$zTemplate?$zTemplate.overlay($zRule.config):$zRule.config}}).filter($zRule=>$zRule.config.access?.type!=="zhipu-account");
    return {revision:$zConfig.personalRevision,providers:$zProviders.map($zSafe),templates:$zConfig.zcodeBuiltinProviderTemplates.entries().map(([templateId,$zTemplate])=>({...$zSafe($zTemplate),templateId,templateNameMap:$zTemplate.templateNameMap})),effectiveProviders:$zProviders.map($zProvider=>{
      let $zLive=$zView.providers.find($zEntry=>$zEntry.providerId===$zProvider.providerId),$zValue=$zProvider.config.toJSON(),$zIds=[...new Set([...($zValue.builtinModelIds??[]),...($zValue.personalModelIds??[])])];
      return {providerId:$zProvider.providerId,providerName:$zProvider.providerName,templateId:$zProvider.templateId,apiType:$zValue.api?.type,baseUrl:$zValue.api?.baseUrl,apiKeyConfigured:typeof $zValue.access?.apiKey==="string"&&!!$zValue.access.apiKey.trim(),models:$zIds.map($zModelId=>{
        let $zOverride=$zConfig.personalModels.getExactRule($zProvider.providerId,$zModelId),$zQuery={providerId:$zProvider.providerId,modelId:$zModelId,templateId:$zProvider.templateId,apiType:$zValue.api?.type,baseUrl:$zValue.api?.baseUrl},$zEffective=$zLive?.models.find($zEntry=>$zEntry.modelId===$zModelId)?.config??$zModelRules.resolve($zQuery).toJSON();
        return {modelId:$zModelId,enabled:$zEffective.enabled,reasoningLevels:$zEffective.optionSpecs?.reasoningLevel?.values,config:$zEffective,inheritedConfig:$zConfig.zcodeBuiltinModelRules.resolve($zQuery).toJSON(),...$zOverride?{overrideType:$zOverride.type,overrideConfig:$zOverride.config.toJSON()}:{}};
      })};
    })};}`;
  const create = `async $zInput=>{await ${getApp}();let $zRuntime=await ${registryAccess},$zService=$zRuntime.providerConfigService,$zConfig=await $zService.read(),$zTemplate=$zInput.templateId?$zConfig.zcodeBuiltinProviderTemplates.get($zInput.templateId)?.config:void 0;if($zInput.templateId&&!$zTemplate)throw new Error("Provider template no longer exists.");return await $zService.createPersonalProvider({templateId:$zInput.templateId,providerName:$zInput.providerName,initialConfig:${providerConfig}({access:{type:$zTemplate?.access?.type??"api-key",apiKey:$zInput.apiKey},...(!$zTemplate||$zInput.apiType&&$zInput.apiType!==$zTemplate.api?.type||$zInput.baseUrl&&$zInput.baseUrl!==$zTemplate.api?.baseUrl)?{api:{...(!$zTemplate||$zInput.apiType!==$zTemplate.api?.type)?{type:$zInput.apiType}:{},...(!$zTemplate||$zInput.baseUrl!==$zTemplate.api?.baseUrl)?{baseUrl:$zInput.baseUrl}:{}}}:{}})})}`;
  const save = `async $zInput=>{await ${getApp}();let $zRuntime=await ${registryAccess},$zService=$zRuntime.providerConfigService,$zConfig=await $zService.read(),$zRule=$zConfig.personalProviders.getRule($zInput.providerId)??$zConfig.zcodeBuiltinProviders.getRule($zInput.providerId);if(!$zRule)throw new Error("Provider not found: "+$zInput.providerId);if($zInput.revision&&$zInput.revision!==$zConfig.personalRevision)throw new Error("Provider configuration changed elsewhere. Reopen settings before saving.");if($zInput.enabled===false&&(await $zRuntime.modelSelectionConfigRepository.read())?.providerId===$zInput.providerId)throw new Error("Choose a different default model before disabling its provider.");let $zTemplate=$zInput.templateId===null?null:$zInput.templateId??$zRule.templateId,$zInherited=$zConfig.zcodeBuiltinProviders.get($zInput.providerId)?.builtinModelIds??($zTemplate?$zConfig.zcodeBuiltinProviderTemplates.get($zTemplate)?.config.builtinModelIds??[]:[]);return await $zService.savePersonalProviderOverlay($zInput.providerId,($zConfig.personalProviders.get($zInput.providerId)??${providerConfig}({})).overlay(${providerConfig}($zInput.config??{})),{providerId:$zInput.providerId,personalRevision:$zConfig.personalRevision,inheritedModelIds:$zInherited,assertCurrent(){}},{...$zInput.templateId!==undefined?{templateId:$zTemplate}:{},...$zInput.providerName!==undefined?{providerName:$zInput.providerName}:{},...$zInput.enabled!==undefined?{enabled:$zInput.enabled}:{}})}`;
  // Native membership operations check personalRevision inside the repository write lock.
  const addModel = `async($zProviderId,$zModelId,$zModelConfig={},$zSmart=true,$zRevision)=>{await ${getApp}();let $zRuntime=await ${registryAccess},$zConfig=await $zRuntime.providerConfigService.read(),$zRule=$zConfig.personalProviders.getRule($zProviderId),$zTemplate=$zRule?.templateId?$zConfig.zcodeBuiltinProviderTemplates.get($zRule.templateId)?.config:void 0;if($zRevision&&$zRevision!==$zConfig.personalRevision)throw new Error("Provider configuration changed elsewhere. Reopen settings before adding a model.");return await $zRuntime.providerConfigService.addPersonalModel($zProviderId,$zModelId,${modelConfig}.fromData($zModelConfig),{providerId:$zProviderId,personalRevision:$zConfig.personalRevision,inheritedModelIds:$zConfig.zcodeBuiltinProviders.get($zProviderId)?.builtinModelIds??$zTemplate?.builtinModelIds??[],assertCurrent(){}},$zSmart)}`;
  const resolveModel = `async($zProviderId,$zModelId)=>{await ${getApp}();let $zRuntime=await ${registryAccess},$zConfig=await $zRuntime.providerConfigService.read(),$zProvider=$zConfig.zcodeBuiltinProviders.overlay($zConfig.personalProviders).getRule($zProviderId);if(!$zProvider)throw new Error("Provider not found: "+$zProviderId);let $zTemplate=$zProvider.templateId?$zConfig.zcodeBuiltinProviderTemplates.get($zProvider.templateId)?.config:void 0,$zProviderConfig=$zTemplate?$zTemplate.overlay($zProvider.config):$zProvider.config,$zQuery={providerId:$zProviderId,modelId:$zModelId,templateId:$zProvider.templateId,apiType:$zProviderConfig.api?.type,baseUrl:$zProviderConfig.api?.baseUrl},$zInherited=$zConfig.zcodeBuiltinModelRules.resolve($zQuery).toJSON();return{modelId:$zModelId,config:$zInherited,inheritedConfig:$zInherited}}`;
  const deleteModel = `async($zProviderId,$zModelId)=>{await ${getApp}();let $zRuntime=await ${registryAccess},$zConfig=await $zRuntime.providerConfigService.read(),$zRule=$zConfig.personalProviders.getRule($zProviderId),$zTemplate=$zRule?.templateId?$zConfig.zcodeBuiltinProviderTemplates.get($zRule.templateId)?.config:void 0,$zDefault=await $zRuntime.modelSelectionConfigRepository.read();if($zDefault?.providerId===$zProviderId&&$zDefault?.modelId===$zModelId)throw new Error("Choose a different default model before removing this model.");return await $zRuntime.providerConfigService.deletePersonalModel($zProviderId,$zModelId,{providerId:$zProviderId,personalRevision:$zConfig.personalRevision,inheritedModelIds:$zConfig.zcodeBuiltinProviders.get($zProviderId)?.builtinModelIds??$zTemplate?.builtinModelIds??[],assertCurrent(){}})}`;
  const setModelEnabled = `async($zProviderId,$zModelId,$zEnabled)=>{await ${getApp}();let $zRuntime=await ${registryAccess},$zConfig=await $zRuntime.providerConfigService.read(),$zRule=$zConfig.personalProviders.getRule($zProviderId)??$zConfig.zcodeBuiltinProviders.getRule($zProviderId);if(!$zRule)throw new Error("Personal provider not found: "+$zProviderId);if($zEnabled===!1&&(await $zRuntime.modelSelectionConfigRepository.read())?.providerId===$zProviderId&&(await $zRuntime.modelSelectionConfigRepository.read())?.modelId===$zModelId)throw new Error("Choose a different default model before disabling this model.");let $zTemplate=$zRule.templateId?$zConfig.zcodeBuiltinProviderTemplates.get($zRule.templateId)?.config:void 0;return await $zRuntime.providerConfigService.setPersonalModelEnabled($zProviderId,$zModelId,$zEnabled,{providerId:$zProviderId,personalRevision:$zConfig.personalRevision,inheritedModelIds:$zConfig.zcodeBuiltinProviders.get($zProviderId)?.builtinModelIds??$zTemplate?.builtinModelIds??[],assertCurrent(){}})}`;
  const saveModel = `async $zInput=>{await ${getApp}();let $zProviderId=$zInput.providerId,$zModelId=$zInput.modelId,$zRuntime=await ${registryAccess},$zConfig=await $zRuntime.providerConfigService.read(),$zRule=$zConfig.personalProviders.getRule($zProviderId),$zTemplate=$zRule?.templateId?$zConfig.zcodeBuiltinProviderTemplates.get($zRule.templateId)?.config:void 0,$zDefault=await $zRuntime.modelSelectionConfigRepository.read();if($zInput.config?.enabled===false&&$zDefault?.providerId===$zProviderId&&$zDefault?.modelId===$zModelId)throw new Error("Choose a different default model before disabling this model.");return await $zRuntime.providerConfigService.savePersonalModelDraft($zProviderId,$zModelId,$zModelId,${modelConfig}.fromData($zInput.config),$zInput.revision,$zInput.smart,{providerId:$zProviderId,personalRevision:$zConfig.personalRevision,inheritedModelIds:$zConfig.zcodeBuiltinProviders.get($zProviderId)?.builtinModelIds??$zTemplate?.builtinModelIds??[],assertCurrent(){}})}`;
  const methods = bridge + ".readProviderConfig=" + read + "," + bridge + ".createProvider=" + create
    + "," + bridge + ".saveProviderConfig=" + save + "," + bridge + ".deleteProvider=async $zId=>{await " + getApp + "();let $zRuntime=await "
    + registryAccess + ",$zConfig=await $zRuntime.providerConfigService.read();if((await $zRuntime.modelSelectionConfigRepository.read())?.providerId===$zId)throw new Error(\"Choose a different default model before deleting its provider.\");return await $zRuntime.providerConfigService.deletePersonalProvider($zId)}," + bridge + ".addProviderModel="
    + addModel + "," + bridge + ".deleteProviderModel=" + deleteModel + "," + bridge + ".setProviderModelEnabled="
    + setModelEnabled + "," + bridge + ".saveProviderModelConfig=" + saveModel + "," + bridge + ".resolveProviderModelConfig=" + resolveModel + ",";
  runtime = runtime.replace(bridgeMatch[0], methods + bridgeMatch[0]);
  if (!hasRuntimeProviderManagement(runtime)) {
    const missing = ["readProviderConfig=async()=>", "createProvider=async", "saveProviderConfig=async",
      "deleteProvider=async", "addProviderModel=", "deleteProviderModel=", "setProviderModelEnabled=", "saveProviderModelConfig=", "resolveProviderModelConfig="]
      .filter(marker => !runtime.includes(marker));
    fail("postcondition failed: " + missing.join(", "));
  }
  return runtime;
}
