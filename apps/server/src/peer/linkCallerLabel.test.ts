import { expect, it } from "@effect/vitest";

import { linkCallerLabel } from "./PeerLinks.ts";

it("reads the linking environment from Threadboard and T3 Code link sessions", () => {
  expect(linkCallerLabel("Threadboard · Laptop")).toBe("Laptop");
  expect(linkCallerLabel("T3 Code · Laptop")).toBe("Laptop");
  expect(linkCallerLabel("Phone")).toBe("Phone");
});
