import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HostProcess from "@t3tools/shared/HostProcess";

import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as AnalyticsService from "./AnalyticsService.ts";

/**
 * Runs the real service with only `env` configured: records every kind of event, lets the
 * background flush run, flushes by hand and shuts down. Returns what was queued and sent.
 */
const run = (env: Record<string, string>) =>
  Effect.gen(function* () {
    const requests: Array<string> = [];
    const client = HttpClient.make((request) =>
      Effect.sync(() => {
        requests.push(request.url);
        return HttpClientResponse.fromWeb(request, new Response(null, { status: 204 }));
      }),
    );
    const layer = AnalyticsService.layer.pipe(
      Layer.provideMerge(
        ServerConfig.ServerConfig.layerTest(process.cwd(), { prefix: "t3-fork-telemetry-" }),
      ),
      Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(env))),
      Layer.provide(
        Layer.mergeAll(
          // An empty host environment, so a CI runner or DO_NOT_TRACK cannot hide a send.
          Layer.succeed(HostProcess.Environment, {}),
          Layer.succeed(HostProcess.Platform, "linux"),
          Layer.succeed(HostProcess.Architecture, "x64"),
          Layer.succeed(HttpClient.HttpClient, client),
          ManagedPolicy.layerTest(),
        ),
      ),
    );
    const queued = yield* Effect.gen(function* () {
      const analytics = yield* AnalyticsService.AnalyticsService;
      const event = yield* analytics.record("server.boot.heartbeat");
      const feedback = yield* analytics.record("agent.feedback", {
        kind: "bug",
        subject: "general",
        userRequested: false,
      });
      yield* analytics.recordOwners([{ source: "device", ownerId: "a".repeat(64) }], "client");
      yield* TestClock.adjust("1 minute");
      yield* analytics.flush;
      return [event, feedback];
    }).pipe(Effect.provide(layer));
    return { queued, requests };
  });

const nothing = { queued: [false, false], requests: [] };

it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))("fork telemetry", (it) => {
  it.effect("queues and sends nothing with the configuration the fork ships", () =>
    Effect.gen(function* () {
      assert.deepEqual(yield* run({}), nothing);
      // Asking for telemetry is not enough either: there is nowhere to send it.
      assert.deepEqual(yield* run({ T3CODE_TELEMETRY_ENABLED: "true" }), nothing);
    }),
  );

  it.effect("sends nothing with only an ingest key or only a host", () =>
    Effect.gen(function* () {
      assert.deepEqual(yield* run({ T3CODE_TELEMETRY_KEY: "phc_test_key" }), nothing);
      assert.deepEqual(yield* run({ T3CODE_TELEMETRY_HOST: "http://localhost" }), nothing);
    }),
  );

  // The control: the same run does send once someone configures their own ingest.
  it.effect("sends to an ingest someone configured themselves", () =>
    Effect.gen(function* () {
      const { queued, requests } = yield* run({
        T3CODE_TELEMETRY_KEY: "phc_test_key",
        T3CODE_TELEMETRY_HOST: "http://localhost",
      });
      assert.deepEqual(queued, [true, true]);
      assert.isNotEmpty(requests);
      assert.deepEqual([...new Set(requests)], ["http://localhost/v2/events"]);
    }),
  );
});
