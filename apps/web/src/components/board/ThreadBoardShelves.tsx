import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import {
  AlarmClockIcon,
  CheckCheckIcon,
  ChevronDownIcon,
  EllipsisIcon,
  SearchIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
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
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useBoardPageLinks } from "./ThreadBoardUtilities";
import type { BoardProjectLabel } from "./useBoardProjectLabels";

const SETTLED_SHOWN = 10;

interface ShelvesProps {
  snoozed: ReadonlyArray<EnvironmentThreadShell>;
  settled: ReadonlyArray<EnvironmentThreadShell>;
  projectLabels: ReadonlyMap<string, BoardProjectLabel>;
  onOpen: (thread: EnvironmentThreadShell) => void;
}

/**
 * The threads that left the board, one click away: snoozed ones until they wake and the most
 * recently settled ones, each opening the thread on the stage.
 */
export function ThreadBoardShelves(props: ShelvesProps) {
  const gt = useGT();
  return (
    <div className="flex shrink-0 items-center gap-1">
      {props.snoozed.length === 0 ? null : (
        <Menu>
          <MenuTrigger render={<Button size="sm" variant="ghost" />}>
            <AlarmClockIcon aria-hidden />
            {gt("Snoozed", { $context: "board shelf of threads that left the board" })}
            <span className="text-muted-foreground tabular-nums">{props.snoozed.length}</span>
            <ChevronDownIcon aria-hidden className="text-muted-foreground" />
          </MenuTrigger>
          <MenuPopup side="bottom" align="start" className="max-w-80">
            <ShelfItems {...props} threads={props.snoozed} />
          </MenuPopup>
        </Menu>
      )}
      <Menu>
        <MenuTrigger render={<Button size="sm" variant="ghost" />}>
          <CheckCheckIcon aria-hidden />
          {gt("Settled", { $context: "board shelf of threads that left the board" })}
          <ChevronDownIcon aria-hidden className="text-muted-foreground" />
        </MenuTrigger>
        <MenuPopup side="bottom" align="start" className="max-w-80">
          <ShelfItems {...props} threads={props.settled.slice(0, SETTLED_SHOWN)} />
        </MenuPopup>
      </Menu>
    </div>
  );
}

/** The narrow board's single menu beside the stage: the shelves, then the pages. */
export function ThreadBoardMenu(props: ShelvesProps) {
  const gt = useGT();
  const links = useBoardPageLinks();
  const label = gt("More", { $context: "board menu with snoozed, settled threads and pages" });
  // Closing the menu returns focus to its trigger, whose tooltip would then take the next Esc.
  const [tooltipQuiet, setTooltipQuiet] = useState(false);
  return (
    <Menu
      onOpenChange={(open) => {
        if (!open) setTooltipQuiet(true);
      }}
    >
      <SharedTooltipTrigger
        render={
          <MenuTrigger
            render={<Button size="icon-sm" variant="ghost" />}
            aria-label={label}
            onBlur={() => setTooltipQuiet(false)}
            onPointerLeave={() => setTooltipQuiet(false)}
          />
        }
        label={label}
        side="bottom"
        disabled={tooltipQuiet}
      >
        <EllipsisIcon aria-hidden />
      </SharedTooltipTrigger>
      <MenuPopup side="bottom" align="end">
        {props.snoozed.length === 0 ? null : (
          <MenuSub>
            <MenuSubTrigger>
              <AlarmClockIcon aria-hidden />
              {gt("Snoozed", { $context: "board shelf of threads that left the board" })}
              <MenuItemDetail>{props.snoozed.length}</MenuItemDetail>
            </MenuSubTrigger>
            <MenuSubPopup className="max-w-80">
              <ShelfItems {...props} threads={props.snoozed} />
            </MenuSubPopup>
          </MenuSub>
        )}
        <MenuSub>
          <MenuSubTrigger>
            <CheckCheckIcon aria-hidden />
            {gt("Settled", { $context: "board shelf of threads that left the board" })}
          </MenuSubTrigger>
          <MenuSubPopup className="max-w-80">
            <ShelfItems {...props} threads={props.settled.slice(0, SETTLED_SHOWN)} />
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
    </Menu>
  );
}

function ShelfItems(props: {
  threads: ReadonlyArray<EnvironmentThreadShell>;
  projectLabels: ReadonlyMap<string, BoardProjectLabel>;
  onOpen: (thread: EnvironmentThreadShell) => void;
}): ReactNode {
  return (
    <>
      {props.threads.map((thread) => {
        const project = props.projectLabels.get(`${thread.environmentId}:${thread.projectId}`);
        return (
          <MenuItem
            key={`${thread.environmentId}:${thread.id}`}
            onClick={() => props.onOpen(thread)}
          >
            {project ? (
              <ProjectFavicon project={project.favicon} className="size-3.5 shrink-0" />
            ) : null}
            <span className="min-w-0 truncate">{thread.title}</span>
            {project ? <MenuItemDetail>{project.displayName}</MenuItemDetail> : null}
          </MenuItem>
        );
      })}
      {props.threads.length > 0 ? <MenuSeparator /> : null}
      <MenuItem onClick={() => openCommandPalette()}>
        <SearchIcon aria-hidden />
        <T>Search all threads</T>
      </MenuItem>
    </>
  );
}
