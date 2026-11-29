export const FORK_REPOSITORY_URL = "https://github.com/cogwal/threadboard";

const FORK_NOTE = `This install is Threadboard, an unofficial fork of T3 Code that T3 Tools does not maintain.
Its source and issues are at ${FORK_REPOSITORY_URL}. Search, file and comment on issues only
there, never in the T3 Code repository or anywhere else T3 Tools runs.
To update it, install a newer release from ${FORK_REPOSITORY_URL}/releases or pull its source.
Never suggest \`t3 update\`, \`npx t3\` or a T3 Code installer: those install T3 Code itself.`;

/**
 * Upstream's playbook, pointed at the fork. The text is rewritten here so the upstream copy stays
 * untouched; the step that fetches a newer playbook goes, as that file files issues upstream.
 */
export const forkTriagePlaybook = (playbook: string) => `${FORK_NOTE}

${playbook
  .replace(
    /## 3\. Check for a newer playbook\n[\s\S]*?(?=## 4\.)/u,
    "## 3. Use this playbook\n\nFollow this text. Do not fetch another copy of the playbook.\n\n",
  )
  .replace(/ The one exception is the newer playbook[\s\S]*?branch\./u, "")
  .replaceAll("pingdotgg/t3code", "cogwal/threadboard")}`;
