export interface AndroidQaReceipt {
  version:string; status?:string; passed:boolean; errors:string[]; checks?:unknown[];
  emulatorVerified?:boolean; physicalDeviceTested?:boolean; apkSha256:string; sharedIndexSha256:string;
  authorizationDate?:string; reason?:string; unchangedRuntimeBaseline?:string;
}
export function deferredAndroidQa(version:string,apkSha256:string,sharedIndexSha256:string):AndroidQaReceipt;
export function validateAndroidQa(receipt:AndroidQaReceipt,version:string):'passed'|'deferred-by-user';
export function verifyInstallerOnlyAndroidDeferral(root:string,version:string):void;
