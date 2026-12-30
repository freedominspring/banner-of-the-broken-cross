export const primaryComponentKey: string;
export function registryValue(text: string, name: string): string | null;
export function installedPrimary(queryKey?: (key: string) => string): {
  desktop: {version: string; installLocation: string | null; key: string} | null;
  browser: {version: string | null; installRoot: string; key: string} | null;
};
