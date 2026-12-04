import { type Msg, msg } from "gt-react";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "../../lib/utils";
import type { BoardLane } from "./threadBoard.logic";

export const LANE_PRESENTATION: Record<
  BoardLane,
  {
    label: string | Msg;
    empty: string | Msg;
    dotClassName: string;
    icon: LucideIcon;
    iconClassName: string;
  }
> = {
  needs: {
    label: msg({ context: "board lane" })`Needs you`,
    empty: msg({ context: "empty board lane" })`Nothing waiting`,
    dotClassName: "bg-warning",
    icon: CircleAlertIcon,
    iconClassName: "text-warning-foreground",
  },
  working: {
    label: msg({ context: "board lane" })`Working`,
    empty: msg({ context: "empty board lane" })`Nothing running`,
    dotClassName: "bg-info",
    icon: CircleDashedIcon,
    iconClassName: "text-info-foreground",
  },
  unread: {
    label: msg({ context: "board lane" })`Unread`,
    empty: msg({ context: "empty board lane" })`Nothing to read`,
    dotClassName: "bg-success",
    // Unread and Done must differ by more than colour.
    icon: CircleDotIcon,
    iconClassName: "text-success-foreground",
  },
  done: {
    label: msg({ context: "board lane" })`Done`,
    empty: msg({ context: "empty board lane" })`Nothing done`,
    dotClassName: "bg-muted-foreground/50",
    icon: CircleCheckIcon,
    iconClassName: "text-muted-foreground",
  },
};

export function LaneIcon(props: { lane: BoardLane; className?: string }) {
  const { icon: Icon, iconClassName } = LANE_PRESENTATION[props.lane];
  return <Icon aria-hidden className={cn("size-3.5", iconClassName, props.className)} />;
}
