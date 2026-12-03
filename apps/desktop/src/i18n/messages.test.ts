import { msg, setLocale } from "gt-i18n";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { m } from "./messages.ts";

describe("desktop messages (fork)", () => {
  afterEach(() => setLocale("en"));

  it("brands the copy but not variable values", () => {
    const version = "T3 Code 1.0";
    expect(m(msg`You're running T3 Code ${{ version }}.`)).toBe(
      "You're running Threadboard T3 Code 1.0.",
    );
    expect(m(msg("T3 Code failed to start"))).toBe("Threadboard failed to start");
  });

  it("brands translated copy", async () => {
    await setLocale("de");
    expect(m(msg("T3 Code failed to start"))).not.toContain("T3 Code");
    expect(m(msg("T3 Code failed to start"))).toContain("Threadboard");
  });
});
