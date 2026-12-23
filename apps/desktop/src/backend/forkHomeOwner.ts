// Fork-only (cogwal/threadboard). Upstream's recovery text suggests `npx t3@latest`, which runs
// official T3 Code against this home.
import { FORK_PUBLISHES_CLI } from "@t3tools/shared/forkCli";
import { msg } from "gt-i18n";

import { m } from "../i18n/messages.ts";

/** Replaces upstream's message for a T3 home held by an unrecorded server; undefined keeps it. */
export const forkUnknownHomeOwnerMessage = (baseDir: string | null) => {
  if (FORK_PUBLISHES_CLI) return undefined;
  if (baseDir === null)
    return m(
      msg(
        "Another server, such as the background service, is using this data directory, or an older background service is set up for it. Stop that server, then reopen Threadboard. To remove an older background service, run `t3 service uninstall` with `--base-dir` set to its T3 home. You can also set a separate T3CODE_HOME and pair with the running server.",
      ),
    );
  return m(
    msg`Another server, such as the background service, is using this data directory, or an older background service is set up for it. Stop that server, then reopen Threadboard. To remove an older background service, run \`t3 service uninstall\` with \`${{ flag: `--base-dir "${baseDir}"` }}\`. You can also set a separate T3CODE_HOME and pair with the running server.`,
  );
};

/** The same for a WSL distro. */
export const forkWslHomeOwnedMessage = FORK_PUBLISHES_CLI
  ? undefined
  : "Another T3 Code server is using this distro's T3 home, or an older background service is set up for it. Stop that server or pair with it. To remove an older background service, run `t3 service uninstall` in the distro with `--base-dir` set to its T3 home.";
