import { assert, it } from "@effect/vitest";

import * as SshTunnel from "./tunnel.ts";

// A remote host can run an official release, which ships T3's ingest key.
it("starts remote servers with usage data off", () => {
  assert.include(
    SshTunnel.buildRemoteLaunchScript({ archiveVersion: "0.0.1" }),
    'T3CODE_TELEMETRY_ENABLED=false "$RUNNER_FILE" serve ',
  );
});
