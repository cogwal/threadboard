import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { OlderSettledScope } from "@t3tools/client-runtime/state/threads";
import { ProjectId, type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useState } from "react";

import { useServerConfigs } from "../../state/entities";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "../../state/olderSettledShelf";

// The sidebar's Settled shelf: this many at first, then a page per "Show more".
const SHOWN_AT_FIRST = 10;
const PAGE = 25;

/**
 * The settled threads the board's Settled menu lists, most recent first. Like the sidebar's
 * shelf, older ones the client does not hold are read from the server a page at a time, and only
 * while the menu is open.
 */
export function useBoardSettledShelf(
  /** Every settled thread the client holds in `projectScope`, most recently settled first. */
  settled: ReadonlyArray<EnvironmentThreadShell>,
  projectScope: ReadonlySet<string> | null,
) {
  const serverConfigs = useServerConfigs();
  const [visibleCount, setVisibleCount] = useState(SHOWN_AT_FIRST);
  const shelf = useOlderSettledShelf({
    scopes: settledScopes([...serverConfigs.keys()], projectScope),
    expanded: true,
    visibleCount,
  });
  const listed = settled.filter(shelf.isListed);
  useOlderSettledShelfGrowth(shelf, listed);
  const rows = listed.slice(0, visibleCount);
  const hidden = settled.length + shelf.unloadedCount(settled) - rows.length;
  return {
    rows,
    /** How many the next "Show more" adds; zero when everything is listed. */
    moreCount: Math.max(0, Math.min(hidden, PAGE)),
    loading: shelf.loading,
    failed: shelf.failed,
    showMore: () => {
      if (shelf.loading) return;
      shelf.retry();
      setVisibleCount((count) => count + PAGE);
    },
  };
}

/** The project filter per environment, or every project of every environment. */
function settledScopes(
  environmentIds: ReadonlyArray<EnvironmentId>,
  projectScope: ReadonlySet<string> | null,
): ReadonlyArray<OlderSettledScope> {
  if (projectScope === null) {
    return environmentIds.map((environmentId) => ({ environmentId, projectIds: null }));
  }
  return environmentIds.flatMap((environmentId) => {
    const prefix = `${environmentId}:`;
    const projectIds = [...projectScope].flatMap((key) =>
      key.startsWith(prefix) ? [ProjectId.make(key.slice(prefix.length))] : [],
    );
    return projectIds.length === 0 ? [] : [{ environmentId, projectIds }];
  });
}
