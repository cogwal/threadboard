import { msg } from "gt-react";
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
  { label: string; empty: string; dotClassName: string; icon: LucideIcon; iconClassName: string }
> = {
  needs: {
    label: msg("Needs you", { $context: "board lane" }),
    empty: msg("Nothing waiting", { $context: "empty board lane" }),
    dotClassName: "bg-warning",
    icon: CircleAlertIcon,
    iconClassName: "text-warning-foreground",
  },
  working: {
    label: msg("Working", { $context: "board lane" }),
    empty: msg("Nothing running", { $context: "empty board lane" }),
    dotClassName: "bg-info",
    icon: CircleDashedIcon,
    iconClassName: "text-info-foreground",
  },
  unread: {
    label: msg("Unread", { $context: "board lane" }),
    empty: msg("Nothing to read", { $context: "empty board lane" }),
    dotClassName: "bg-success",
    // Unread and Done must differ by more than colour.
    icon: CircleDotIcon,
    iconClassName: "text-success-foreground",
  },
  done: {
    label: msg("Done", { $context: "board lane" }),
    empty: msg("Nothing done", { $context: "empty board lane" }),
    dotClassName: "bg-muted-foreground/50",
    icon: CircleCheckIcon,
    iconClassName: "text-muted-foreground",
  },
};

export function LaneIcon(props: { lane: BoardLane; className?: string }) {
  const { icon: Icon, iconClassName } = LANE_PRESENTATION[props.lane];
  return <Icon aria-hidden className={cn("size-3.5", iconClassName, props.className)} />;
}
