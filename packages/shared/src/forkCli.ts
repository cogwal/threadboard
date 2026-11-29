// Fork-only (cogwal/threadboard).

/**
 * Threadboard publishes no `t3` CLI, and every release upstream publishes is official T3 Code.
 * While false, nothing downloads or offers a `t3` release unless someone configured their own
 * source (`T3CODE_RELEASE_BASE_URL`, or a managed policy's update mirror).
 */
export const FORK_PUBLISHES_CLI: boolean = false;

export const FORK_RELEASES_URL = "https://github.com/cogwal/threadboard/releases";

/** For terminals and server errors. Apps show their own translated copy. */
export const FORK_NO_CLI_MESSAGE = `Threadboard doesn't publish a CLI. Update by installing the latest release from ${FORK_RELEASES_URL}.`;
