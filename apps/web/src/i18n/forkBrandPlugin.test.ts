import { afterEach, describe, expect, it } from "vite-plus/test";

import { forkBrandPlugin } from "../../vite/forkBrand";
import { brandCatalog } from "./forkBrand";

const vitest = process.env.VITEST;
afterEach(() => {
  process.env.VITEST = vitest;
});

function resolveFrom(importer: string | undefined): unknown {
  delete process.env.VITEST;
  const plugin = forkBrandPlugin();
  const resolveId = plugin?.resolveId;
  if (typeof resolveId !== "function") throw new Error("The brand plugin has no resolveId hook.");
  return Reflect.apply(resolveId, {}, ["gt-react", importer, {}]);
}

describe("fork brand plugin", () => {
  it("points app imports of gt-react at the brand shim", () => {
    expect(String(resolveFrom("/repo/apps/web/src/components/Chat.tsx?v=1"))).toMatch(
      /apps\/web\/src\/i18n\/forkBrand\.ts$/u,
    );
  });

  it("leaves the shim and dependencies on the real gt-react", () => {
    const shim = String(resolveFrom("/repo/apps/web/src/components/Chat.tsx"));
    expect(resolveFrom(shim)).toBeNull();
    expect(resolveFrom("/repo/node_modules/gt-react/dist/index.mjs")).toBeNull();
    expect(resolveFrom(undefined)).toBeNull();
  });

  it("stays out of tests", () => {
    process.env.VITEST = "true";
    expect(forkBrandPlugin()).toBeUndefined();
  });
});

describe("catalog branding", () => {
  it("brands every string in a catalog, including JSX entries", () => {
    expect(
      brandCatalog({
        a: "Restart T3 Code on {host}.",
        b: ["Restart T3 Code on ", { c: "T3 Code", i: 1 }],
      }),
    ).toEqual({
      a: "Restart Threadboard on {host}.",
      b: ["Restart Threadboard on ", { c: "Threadboard", i: 1 }],
    });
  });
});
