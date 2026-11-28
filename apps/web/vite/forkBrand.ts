import * as NodeURL from "node:url";

import type { Plugin } from "vite-plus";

const SHIM = NodeURL.fileURLToPath(new URL("../src/i18n/forkBrand.ts", import.meta.url)).replaceAll(
  "\\",
  "/",
);

// Fork (Threadboard): app code that imports `gt-react` gets src/i18n/forkBrand.ts, which renders
// upstream's "T3 Code" copy as "Threadboard". Tests leave it out and keep upstream's English.
export function forkBrandPlugin(): Plugin | undefined {
  if (process.env.VITEST) return undefined;
  return {
    name: "threadboard:brand",
    enforce: "pre",
    resolveId(source, importer) {
      if (source !== "gt-react" || importer === undefined) return null;
      const from = importer.replaceAll("\\", "/").replace(/\?.*$/u, "");
      if (from === SHIM || from.includes("/node_modules/")) return null;
      return SHIM;
    },
  };
}
