import * as Effect from "effect/Effect";

import type * as ServerSettings from "../serverSettings.ts";

/**
 * Agent feedback reports travel with product analytics, which this fork does not send, and the
 * fork hides the setting. An opt-in saved earlier is switched off, so agents offer no report.
 */
export const switchAgentFeedbackOff = Effect.fn("fork.switchAgentFeedbackOff")(
  function* (settings: ServerSettings.ServerSettingsService["Service"]) {
    const { agentFeedback } = yield* settings.getSettings;
    if (agentFeedback.mode === "off") return;
    yield* settings.updateSettings({ agentFeedback: { mode: "off" } });
  },
  // A managed policy can lock the setting; startup goes on, and nothing is sent either way.
  Effect.ignoreCause({ log: true }),
);
