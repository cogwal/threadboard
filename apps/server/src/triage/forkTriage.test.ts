import { assert, it } from "@effect/vitest";

import { FORK_REPOSITORY_URL } from "./forkTriage.ts";
import { buildTriageContext, buildTriageSeedPrompt, TRIAGE_PLAYBOOK } from "./triagePrompt.ts";

const paths = {
  stateDir: "/home/user/.t3/userdata",
  dbPath: "/home/user/.t3/userdata/state.sqlite",
  settingsPath: "/home/user/.t3/userdata/settings.json",
  logsDir: "/home/user/.t3/userdata/logs",
  serviceLogPath: "/home/user/.t3/userdata/logs/boot-service.log",
  desktopBackendLogGlob: "/home/user/.t3/userdata/logs/server-child*.log*",
  relayClientLogPath: "/home/user/.t3/userdata/logs/relay-client.ndjson",
  serverTracePath: "/home/user/.t3/userdata/logs/server.trace.ndjson",
  providerEventLogPath: "/home/user/.t3/userdata/logs/provider/events.log",
  terminalLogsDir: "/home/user/.t3/userdata/logs/terminals",
  providerStatusCacheDir: "/home/user/.t3/caches",
  secretsDir: "/home/user/.t3/userdata/secrets",
  sourceCacheDir: "/home/user/.t3/source",
};

// Upstream edits the playbook often. This fails when a change would send an agent back there.
it("every triage prompt reads and files only on the fork", () => {
  const prompts = [
    buildTriageSeedPrompt({
      contextFilePath: "/home/user/context.md",
      entry: { kind: "app", client: "Threadboard Desktop" },
    }),
    buildTriageSeedPrompt({
      contextFilePath: "/home/user/context.md",
      entry: { kind: "cli", cliVersion: "0.0.1", launchedAs: "t3 triage" },
    }),
    buildTriageContext({
      generatedAt: "2026-01-01T00:00:00.000Z",
      entry: { kind: "app", client: "Threadboard Desktop" },
      os: "linux x64",
      nodeVersion: "v26.0.0",
      server: "running (pid 42, version 0.0.1)",
      paths,
    }),
  ];
  for (const prompt of prompts) {
    assert.include(prompt, FORK_REPOSITORY_URL);
    assert.notInclude(prompt, "pingdotgg");
    assert.notInclude(prompt, "PLAYBOOK.md");
    assert.notInclude(prompt, "newer playbook");
  }
});

it("keeps the rest of the playbook, including the yes it needs before posting", () => {
  const prompt = buildTriageSeedPrompt({
    contextFilePath: "/home/user/context.md",
    entry: { kind: "app", client: "Threadboard Desktop" },
  });
  const headings = (text: string) => text.match(/^## \d+\./gmu);
  assert.deepEqual(headings(prompt), headings(TRIAGE_PLAYBOOK));
  assert.include(prompt, "explicit yes before\n  posting. Never post without it.");
  assert.include(prompt, "repos/cogwal/threadboard --jq .node_id");
  assert.include(
    prompt,
    "https://github.com/cogwal/threadboard/issues/new?template=via-triage.yml",
  );
});
