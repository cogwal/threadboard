import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import { resolveSettledThreadTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import { part, plural, T, useGT, useMessages } from "gt-react";
import {
  AlarmClockIcon,
  CheckCheckIcon,
  ChevronDownIcon,
  EllipsisIcon,
  SearchIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useClientSettings } from "../../hooks/useSettings";
import { getFormattingLocale } from "../../i18n/runtime";
import { formatShortTimestamp } from "../../timestampFormat";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import {
  Menu,
  MenuItem,
  MenuItemDetail,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../ui/menu";
import { BoardIconMenu } from "./BoardIconMenu";
import { useBoardPageLinks } from "./ThreadBoardUtilities";
import { boardProjectRefKey, resolveWakeStyle } from "./threadBoard.logic";
import { useBoardSettledShelf } from "./useBoardSettledShelf";
import type { BoardProjectLabel } from "./useBoardProjectLabels";

interface ShelvesProps {
  snoozed: ReadonlyArray<EnvironmentThreadShell>;
  settled: ReadonlyArray<EnvironmentThreadShell>;
  /** The project filter's projects (`boardProjectRefKey`), or null for all of them. */
  projectScope: ReadonlySet<string> | null;
  projectLabels: ReadonlyMap<string, BoardProjectLabel>;
  onOpen: (thread: EnvironmentThreadShell) => void;
}

/**
 * The threads that left the board, one click away: snoozed ones until they wake and settled
 * ones, most recent first, each opening the thread on the stage.
 */
export function ThreadBoardShelves(shelves: ShelvesProps) {
  const props = inProjectScope(shelves);
  const gt = useGT();
  return (
    <div className="flex shrink-0 items-center gap-1">
      {props.snoozed.length === 0 ? null : (
        <Menu>
          <MenuTrigger render={<Button size="sm" variant="ghost" />}>
            <AlarmClockIcon aria-hidden />
            {gt({ context: "board shelf of threads that left the board" })`Snoozed`}
            <span className="text-muted-foreground tabular-nums">{props.snoozed.length}</span>
            <ChevronDownIcon aria-hidden className="text-muted-foreground" />
          </MenuTrigger>
          <MenuPopup side="bottom" align="start" className="max-w-80">
            <ShelfItems {...props} shelf="snoozed" threads={props.snoozed} />
          </MenuPopup>
        </Menu>
      )}
      <Menu>
        <MenuTrigger render={<Button size="sm" variant="ghost" />}>
          <CheckCheckIcon aria-hidden />
          {gt({ context: "board shelf of threads that left the board" })`Settled`}
          <ChevronDownIcon aria-hidden className="text-muted-foreground" />
        </MenuTrigger>
        <MenuPopup side="bottom" align="start" className="max-w-80">
          <SettledShelfItems {...props} />
        </MenuPopup>
      </Menu>
    </div>
  );
}

/** The narrow board's single menu beside the stage: the shelves, then the pages. */
export function ThreadBoardMenu(shelves: ShelvesProps) {
  const props = inProjectScope(shelves);
  const gt = useGT();
  const links = useBoardPageLinks();
  return (
    <BoardIconMenu
      label={gt({ context: "board menu with snoozed, settled threads and pages" })`More`}
      icon={<EllipsisIcon aria-hidden />}
    >
      <MenuPopup side="bottom" align="end">
        {props.snoozed.length === 0 ? null : (
          <MenuSub>
            <MenuSubTrigger>
              <AlarmClockIcon aria-hidden />
              {gt({ context: "board shelf of threads that left the board" })`Snoozed`}
              <MenuItemDetail>{props.snoozed.length}</MenuItemDetail>
            </MenuSubTrigger>
            <MenuSubPopup className="max-w-80">
              <ShelfItems {...props} shelf="snoozed" threads={props.snoozed} />
            </MenuSubPopup>
          </MenuSub>
        )}
        <MenuSub>
          <MenuSubTrigger>
            <CheckCheckIcon aria-hidden />
            {gt({ context: "board shelf of threads that left the board" })`Settled`}
          </MenuSubTrigger>
          <MenuSubPopup className="max-w-80">
            <SettledShelfItems {...props} />
          </MenuSubPopup>
        </MenuSub>
        <MenuSeparator />
        {links.map((link) => (
          <MenuItem key={link.key} onClick={link.open}>
            {link.icon}
            {link.label}
          </MenuItem>
        ))}
      </MenuPopup>
    </BoardIconMenu>
  );
}

function inProjectScope(props: ShelvesProps): ShelvesProps {
  const scope = props.projectScope;
  if (scope === null) return props;
  const listed = (thread: EnvironmentThreadShell) => scope.has(boardProjectRefKey(thread));
  return { ...props, snoozed: props.snoozed.filter(listed), settled: props.settled.filter(listed) };
}

/** The settled rows, mounted only while the menu is open, with "Show more" under them. */
function SettledShelfItems(props: ShelvesProps) {
  const gt = useGT();
  const shelf = useBoardSettledShelf(props.settled, props.projectScope);
  return (
    <ShelfItems
      shelf="settled"
      threads={shelf.rows}
      projectLabels={props.projectLabels}
      onOpen={props.onOpen}
      more={
        shelf.moreCount === 0 ? null : (
          <MenuItem closeOnClick={false} aria-busy={shelf.loading} onClick={shelf.showMore}>
            <ChevronDownIcon aria-hidden />
            {shelf.loading
              ? gt`Loading`
              : shelf.failed
                ? gt`Could not load older threads. Retry`
                : gt`${plural(
                    { count: shelf.moreCount },
                    {
                      one: part`Show ${{ count: shelf.moreCount }} more`,
                      other: part`Show ${{ count: shelf.moreCount }} more`,
                    },
                  )}`}
          </MenuItem>
        )
      }
    />
  );
}

function ShelfItems(props: {
  /** Which shelf, so each row says when it wakes or when it was settled. */
  shelf: "snoozed" | "settled";
  threads: ReadonlyArray<EnvironmentThreadShell>;
  projectLabels: ReadonlyMap<string, BoardProjectLabel>;
  onOpen: (thread: EnvironmentThreadShell) => void;
  more?: ReactNode;
}): ReactNode {
  const gt = useGT();
  const m = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const nowMs = Date.parse(`${useNowMinute()}:00.000Z`);
  const shelfTime = (thread: EnvironmentThreadShell) => {
    if (props.shelf === "settled") {
      const settledAt = resolveSettledThreadTimestamp(thread);
      return settledAt === null ? null : formatRelativeTimeLabel(settledAt, m, nowMs);
    }
    const until = thread.snoozedUntil;
    if (until == null) return null;
    const style = resolveWakeStyle(until, new Date(nowMs));
    if (style === "never") {
      return gt({ context: "when a snoozed thread wakes: only by hand" })`until you wake it`;
    }
    const locale = getFormattingLocale();
    const time =
      style === "time"
        ? formatShortTimestamp(until, timestampFormat, locale)
        : new Date(until).toLocaleDateString(
            locale,
            style === "weekday" ? { weekday: "short" } : { month: "short", day: "numeric" },
          );
    return gt({ context: "when a snoozed thread wakes" })`until ${{ time }}`;
  };
  return (
    <>
      {props.threads.map((thread) => {
        const project = props.projectLabels.get(boardProjectRefKey(thread));
        const time = shelfTime(thread);
        return (
          <MenuItem
            key={`${thread.environmentId}:${thread.id}`}
            onClick={() => props.onOpen(thread)}
          >
            {project ? (
              <ProjectFavicon project={project.favicon} className="size-3.5 shrink-0" />
            ) : null}
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{thread.title}</span>
              {project ? (
                <span className="truncate text-xs text-secondary-label">{project.displayName}</span>
              ) : null}
            </span>
            {time === null ? null : <MenuItemDetail>{time}</MenuItemDetail>}
          </MenuItem>
        );
      })}
      {props.more}
      {props.threads.length > 0 ? <MenuSeparator /> : null}
      <MenuItem onClick={() => openCommandPalette()}>
        <SearchIcon aria-hidden />
        <T>Search all threads</T>
      </MenuItem>
    </>
  );
}
