import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { canSnooze } from "@t3tools/client-runtime/state/thread-settled";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { CheckIcon, ClockIcon, MailCheckIcon, MailOpenIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { useAcknowledgeThreadWoke, useThreadActions } from "../../hooks/useThreadActions";
import { cn } from "../../lib/utils";
import { useEnvironmentScope } from "../../state/session";
import { requestCustomSnooze } from "../CustomSnoozeDialog";
import { canMarkLatestRunUnread } from "../threadActionMenu.logic";
import { pickSnoozePreset, resolveSnoozePresets } from "../Sidebar.snooze";
import { Menu, MenuItem, MenuItemDetail, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import type { BoardCard } from "./threadBoard.logic";

// Static class strings per host, so Tailwind sees every group-hover variant. On a card the
// controls cover the time on an opaque surface; the rail's hover color is translucent, so there
// they take room instead and the project name truncates.
const REVEAL_ON_HOVER = {
  card: "pointer-events-none absolute inset-y-0 right-0 opacity-0 group-hover/board-card:pointer-events-auto group-hover/board-card:opacity-100 has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100",
  rail: "pointer-events-auto max-w-0 overflow-hidden opacity-0 group-hover/rail-row:max-w-40 group-hover/rail-row:opacity-100 has-[:focus-visible]:max-w-40 has-[:focus-visible]:opacity-100",
} as const;
const REVEAL_PINNED = {
  card: "pointer-events-auto opacity-100",
  rail: "max-w-40 opacity-100",
} as const;

/**
 * Mark read (Unread) or Mark unread (Done), Snooze and Settle, shown over `children` (the
 * card's time) while the card is hovered or focused, like the sidebar row's controls.
 */
export function ThreadBoardCardActions(props: {
  card: BoardCard;
  host: keyof typeof REVEAL_ON_HOVER;
  /** The card's surface, so the controls cover the time they sit on. */
  surfaceClassName?: string;
  children?: ReactNode;
}) {
  const { thread } = props.card;
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const gt = useGT();
  const m = useMessages();
  const { settleThread, snoozeThread, markThreadUnread } = useThreadActions();
  // A visit dated at the run's completion marks it read, like opening the thread would.
  const visitThread = useAcknowledgeThreadWoke();
  const canOperate = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  if (!canOperate) return props.children ?? null;

  // oxlint-disable-next-line react/purity -- Read when the card renders; snooze eligibility only depends on time for queued turns.
  const snoozeAllowed = canSnooze(thread, { now: new Date().toISOString() });
  const presets = snoozeOpen
    ? // oxlint-disable-next-line react/purity -- Presets are resolved only while the menu is open, so each opening reads a fresh time.
      resolveSnoozePresets(new Date(), timestampFormat, threadRef.environmentId, m)
    : [];
  const buttonClassName =
    "inline-flex h-5 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";
  const completedAt = thread.latestRun?.completedAt ?? null;
  const readToggle =
    props.card.lane === "unread" && completedAt !== null
      ? {
          label: gt("Mark read"),
          Icon: MailCheckIcon,
          onClick: () => visitThread(threadRef, completedAt),
        }
      : props.card.lane === "done" && canMarkLatestRunUnread(thread.latestRun)
        ? {
            label: gt("Mark unread"),
            Icon: MailOpenIcon,
            onClick: () => markThreadUnread(threadRef),
          }
        : null;

  return (
    <span className="relative flex shrink-0 items-center">
      {props.children}
      <span
        className={cn(
          "flex items-center rounded-md",
          REVEAL_ON_HOVER[props.host],
          props.surfaceClassName,
          snoozeOpen && REVEAL_PINNED[props.host],
        )}
      >
        {readToggle === null ? null : (
          <SharedTooltipTrigger
            render={
              <button
                type="button"
                aria-label={readToggle.label}
                onClick={readToggle.onClick}
                className={buttonClassName}
              />
            }
            label={readToggle.label}
          >
            <readToggle.Icon aria-hidden className="size-3.5" />
          </SharedTooltipTrigger>
        )}
        {snoozeAllowed ? (
          <Menu open={snoozeOpen} onOpenChange={setSnoozeOpen}>
            <SharedTooltipTrigger
              render={
                <MenuTrigger
                  render={
                    <button
                      type="button"
                      aria-label={gt("Snooze thread")}
                      className={buttonClassName}
                    />
                  }
                />
              }
              label={gt("Snooze thread")}
            >
              <ClockIcon aria-hidden className="size-3" />
            </SharedTooltipTrigger>
            <MenuPopup side="bottom" align="end">
              {presets.map((preset) => (
                <MenuItem
                  key={preset.id}
                  onClick={() => {
                    const picked = pickSnoozePreset(
                      presets,
                      preset.id,
                      timestampFormat,
                      threadRef.environmentId,
                    );
                    if (picked) void snoozeThread(threadRef, picked.snoozedUntil);
                  }}
                >
                  {preset.label}
                  <MenuItemDetail>{preset.whenLabel}</MenuItemDetail>
                </MenuItem>
              ))}
              {presets.length > 0 ? <MenuSeparator /> : null}
              <MenuItem
                onClick={async () => {
                  const choice = await requestCustomSnooze();
                  if (choice) void snoozeThread(threadRef, choice.snoozedUntil);
                }}
              >
                <T>Custom…</T>
              </MenuItem>
            </MenuPopup>
          </Menu>
        ) : null}
        <SharedTooltipTrigger
          render={
            <button
              type="button"
              aria-label={gt("Settle thread")}
              onClick={() => void settleThread(threadRef)}
              className={buttonClassName}
            />
          }
          label={gt("Settle thread")}
        >
          <CheckIcon aria-hidden className="size-3.5" />
          <T>Settle</T>
        </SharedTooltipTrigger>
      </span>
    </span>
  );
}
