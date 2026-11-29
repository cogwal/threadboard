import { describe, expect, it } from "vite-plus/test";

import { m } from "./messages.ts";

describe("desktop messages (fork)", () => {
  it("brands the copy but not variable values", () => {
    expect(m("You're running T3 Code {version}.", { version: "T3 Code 1.0" })).toBe(
      "You're running Threadboard T3 Code 1.0.",
    );
  });
});
