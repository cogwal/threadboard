import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ChartNoAxesColumnIcon, SettingsIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useIssuesSupported, usePullRequestsSupported } from "../../state/environments";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import { IssueGlyph } from "../issue/issuePresentation";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { SidebarUpdatePill } from "../sidebar/SidebarUpdatePill";
import { Button } from "../ui/button";
import { SidebarMenu } from "../ui/sidebar";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export interface BoardPageLink {
  readonly key: string;
  readonly label: string;
  readonly icon: ReactNode;
  readonly open: () => void;
}

/** The sidebar footer's pages, which the board carries since it replaces the sidebar. */
export function useBoardPageLinks(): ReadonlyArray<BoardPageLink> {
  const gt = useGT();
  const navigate = useNavigate();
  const pullRequestsSupported = usePullRequestsSupported();
  const issuesSupported = useIssuesSupported();
  const links: BoardPageLink[] = [];
  if (pullRequestsSupported) {
    links.push({
      key: "pull-requests",
      label: gt("Pull requests"),
      icon: <PullRequestGlyph.pullRequest />,
      open: () => void navigate({ to: "/pull-requests", search: readPullRequestListPreferences() }),
    });
  }
  if (issuesSupported) {
    links.push({
      key: "issues",
      label: gt("Issues", { $context: "sidebar link to the list of issues" }),
      icon: <IssueGlyph.issue />,
      open: () => void navigate({ to: "/issues", search: readIssueListPreferences() }),
    });
  }
  links.push(
    {
      key: "usage",
      label: gt("Usage"),
      icon: <ChartNoAxesColumnIcon />,
      open: () => void navigate({ to: "/usage" }),
    },
    {
      key: "settings",
      label: gt("Settings"),
      icon: <SettingsIcon />,
      open: () => void navigate({ to: "/settings" }),
    },
  );
  return links;
}

/** The sidebar's update pill: on desktop, or on the web while servers update. */
export function ThreadBoardUpdatePill() {
  // As wide as the pill: the sidebar's full width would take the header's free space.
  return (
    <SidebarMenu className="w-auto shrink-0 flex-row items-center">
      <SidebarUpdatePill />
    </SidebarMenu>
  );
}

/** The update pill and the page links as icon buttons, for the board filling the window. */
export function ThreadBoardUtilities() {
  const links = useBoardPageLinks();
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <ThreadBoardUpdatePill />
      {links.map((link) => (
        <SharedTooltipTrigger
          key={link.key}
          render={
            <Button size="icon-sm" variant="ghost" aria-label={link.label} onClick={link.open} />
          }
          label={link.label}
          side="bottom"
        >
          {link.icon}
        </SharedTooltipTrigger>
      ))}
    </div>
  );
}
