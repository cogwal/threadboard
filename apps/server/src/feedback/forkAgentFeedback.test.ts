import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as ServerSettings from "../serverSettings.ts";
import { switchAgentFeedbackOff } from "./forkAgentFeedback.ts";

it.effect("switches off an agent feedback opt-in saved earlier", () =>
  Effect.forEach(["auto", "on-request", "off"] as const, (mode) =>
    Effect.gen(function* () {
      const settings = yield* ServerSettings.ServerSettingsService;
      yield* switchAgentFeedbackOff(settings);
      assert.equal((yield* settings.getSettings).agentFeedback.mode, "off");
    }).pipe(Effect.provide(ServerSettings.layerTest({ agentFeedback: { mode } }))),
  ),
);

it.effect("lets startup go on when the setting cannot be changed", () =>
  Effect.gen(function* () {
    const settings = yield* ServerSettings.ServerSettingsService;
    yield* switchAgentFeedbackOff({ ...settings, updateSettings: () => Effect.die("locked") });
  }).pipe(Effect.provide(ServerSettings.layerTest({ agentFeedback: { mode: "auto" } }))),
);
