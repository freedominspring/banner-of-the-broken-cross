export type PersonalQaBindings = {setupSha256:string;apkSha256:string;sharedIndexSha256:string;nativeMainSha256:string;voiceManifestSha256:string};
export type DeferredPersonalQa = PersonalQaBindings & {version:string;status:'deferred-by-user';passed:false;checks:never[];authorizationDate:string;authorizationThread:string;instruction:string;decision:string;personalUseOnly:true;deferred:string[]};
export function deferredPersonalQa(version:string,bindings:Partial<PersonalQaBindings>):DeferredPersonalQa;
export function validatePersonalQa(receipt:unknown,version:string,bindings:PersonalQaBindings):DeferredPersonalQa;
