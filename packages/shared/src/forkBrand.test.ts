import { describe, expect, it } from "vite-plus/test";

import { brandResolved, brandText, shieldVariables } from "./forkBrand.ts";

describe("forkBrand", () => {
  it("brands copy", () => {
    expect(brandText("Restart T3 Code on this device.")).toBe(
      "Restart Threadboard on this device.",
    );
    expect(brandText("T3 Connect")).toBe("T3 Connect");
  });

  it("keeps variable values that name T3 Code", () => {
    const values: string[] = [];
    const variables = { title: "Fix T3 Code crash", path: "/Users/me/T3 Code/app.ts", count: 2 };
    const shielded = shieldVariables(variables, values);
    const text = `Delete "${shielded.title}" from T3 Code? ${shielded.path} (${shielded.count})`;

    expect(brandResolved(text, values)).toBe(
      'Delete "Fix T3 Code crash" from Threadboard? /Users/me/T3 Code/app.ts (2)',
    );
  });

  it("returns the same variables when nothing needs shielding", () => {
    const variables = { host: "box", $context: "T3 Code" };
    expect(shieldVariables(variables, [])).toBe(variables);
  });
});
