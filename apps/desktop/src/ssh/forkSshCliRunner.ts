// Fork-only (cogwal/threadboard).
import { FORK_PUBLISHES_CLI, FORK_RELEASES_URL } from "@t3tools/shared/forkCli";
import type { RemoteT3RunnerOptions } from "@t3tools/ssh/tunnel";

const NO_DOWNLOAD_REASON = `Threadboard doesn't publish a CLI, so it can't install a server over SSH. Start Threadboard on that host and add it with a pairing link. Releases: ${FORK_RELEASES_URL}`;

/**
 * Without a release mirror, an SSH launch may only use a runtime the host already has: upstream's
 * default source would install official T3 Code there.
 */
export const forkSshCliRunner = (runner: RemoteT3RunnerOptions): RemoteT3RunnerOptions =>
  FORK_PUBLISHES_CLI || runner.releaseBaseUrl
    ? runner
    : { ...runner, noDownloadReason: NO_DOWNLOAD_REASON };
