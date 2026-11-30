import { T, useGT } from "gt-react";
import { ChevronDownIcon, ListFilterIcon, XIcon } from "lucide-react";

import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { BoardIconMenu } from "./BoardIconMenu";
import { clearBoardProjectFilter, toggleBoardProjectFilter, useBoardView } from "./boardViewStore";

type Groups = ReadonlyArray<SidebarProjectSnapshot>;

/** The header's picker of the projects the board shows: any number of them, or all. */
export function ThreadBoardProjectFilter(props: { groups: Groups; compact: boolean }) {
  const gt = useGT();
  const selected = useBoardView((view) => view.projectFilter);
  const count = props.groups.filter((group) => selected.includes(group.projectKey)).length;
  const variant = count > 0 ? "secondary" : "ghost";
  const popup = (
    <MenuPopup side="bottom" align="end" className="max-w-80">
      <MenuItem disabled={count === 0} onClick={clearBoardProjectFilter}>
        <T>Show all projects</T>
      </MenuItem>
      <MenuSeparator />
      {props.groups.map((group) => (
        <MenuCheckboxItem
          key={group.projectKey}
          checked={selected.includes(group.projectKey)}
          onCheckedChange={() => toggleBoardProjectFilter(group.projectKey)}
        >
          <span className="flex min-w-0 items-center gap-2">
            <ProjectFavicon project={group} className="size-3.5 shrink-0" />
            <span className="truncate">{group.displayName}</span>
          </span>
        </MenuCheckboxItem>
      ))}
    </MenuPopup>
  );
  if (props.compact) {
    return (
      <BoardIconMenu
        label={gt("Filter projects")}
        variant={variant}
        icon={<ListFilterIcon aria-hidden />}
      >
        {popup}
      </BoardIconMenu>
    );
  }
  return (
    <Menu>
      <MenuTrigger
        render={<Button size="sm" variant={variant} />}
        aria-label={gt("Filter projects")}
      >
        <ListFilterIcon aria-hidden />
        {/* A narrow full board keeps the icon and the count. */}
        <span className="max-lg:hidden">
          {gt("Projects", { $context: "board header menu that filters by project" })}
        </span>
        {count > 0 ? <span className="text-muted-foreground tabular-nums">{count}</span> : null}
        <ChevronDownIcon aria-hidden className="text-muted-foreground" />
      </MenuTrigger>
      {popup}
    </Menu>
  );
}

/** Shown while the board is narrowed: what it shows, what it hides that waits, and the way out. */
export function ThreadBoardFilterBar(props: {
  groups: Groups;
  hiddenNeedsYou: number;
  /** The narrow board's short button leaves more room for the names. */
  compact: boolean;
}) {
  const gt = useGT();
  const selected = useBoardView((view) => view.projectFilter);
  const names = props.groups
    .filter((group) => selected.includes(group.projectKey))
    .map((group) => group.displayName);
  if (names.length === 0) return null;
  return (
    <div
      data-board-filter-bar=""
      className="flex h-9 shrink-0 items-center gap-2 border-b px-4 text-xs"
    >
      <ListFilterIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <div role="status" className="flex min-w-0 flex-1 items-center gap-2">
        <span className="min-w-0 truncate">
          {gt("Showing {projects}", { projects: names.join(", ") })}
        </span>
        {props.hiddenNeedsYou === 0 ? null : (
          <span className="shrink-0 font-medium text-warning-foreground">
            {gt(
              "{count, plural, one {{count} needs you elsewhere} other {{count} need you elsewhere}}",
              { count: props.hiddenNeedsYou },
            )}
          </span>
        )}
      </div>
      <Button size="xs" variant="outline" onClick={clearBoardProjectFilter}>
        <XIcon aria-hidden />
        {props.compact ? (
          <T context="clear the board's project filter">Show all</T>
        ) : (
          <T>Show all projects</T>
        )}
      </Button>
    </div>
  );
}
