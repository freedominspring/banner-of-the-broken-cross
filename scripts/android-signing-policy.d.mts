export const androidPackageId: string;
export const androidActivityClass: string;
export const androidSigningCertificateSha256: string;
export function existingAndroidSigning(root: string, override?: string): { directory: string; credentials: string; keystore: string };
export function verifyAndroidSigningIdentity(output: string): string;
