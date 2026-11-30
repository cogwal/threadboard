import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { canSnooze } from "@t3tools/client-runtime/state/thread-settled";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { CheckIcon, ClockIcon, EllipsisIcon, MailCheckIcon, MailOpenIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { contextMenuSourceOf } from "../../contextMenuSource";
import { useClientSettings } from "../../hooks/useSettings";
import { useAcknowledgeThreadWoke, useThreadActions } from "../../hooks/useThreadActions";
import { cn } from "../../lib/utils";
import { useEnvironmentScope } from "../../state/session";
import { requestCustomSnooze } from "../CustomSnoozeDialog";
import { canMarkLatestRunUnread } from "../threadActionMenu.logic";
import { pickSnoozePreset, resolveSnoozePresets } from "../Sidebar.snooze";
import { Menu, MenuItem, MenuItemDetail, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { openBoardCardMenu } from "./boardCardMenu";
import { resolveBoardSeenAt, type BoardCard } from "./threadBoard.logic";

// The controls cover the card's time on its opaque surface while the card is hovered or focused.
const REVEAL_ON_HOVER =
  "pointer-events-none absolute inset-y-0 right-0 opacity-0 group-hover/board-card:pointer-events-auto group-hover/board-card:opacity-100 has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100";

/**
 * Mark read (Unread) or Mark unread (Done), Snooze, Settle and the card menu, shown over
 * `children` (the card's time) while the card is hovered or focused, like the sidebar row's
 * controls. A connection that cannot change threads gets the menu alone.
 */
export function ThreadBoardCardActions(props: {
  card: BoardCard;
  /** Whether Tab reaches the controls: only on the card holding the board's tab stop. */
  tabbable: boolean;
  /** The card's surface, so the controls cover the time they sit on. */
  surfaceClassName?: string;
  children?: ReactNode;
}) {
  const { thread } = props.card;
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const gt = useGT();
  const m = useMessages();
  const { settleThread, snoozeThread, markThreadUnread } = useThreadActions();
  // A visit dated at the run's completion (or the later wake) marks it read, like opening would.
  const visitThread = useAcknowledgeThreadWoke();
  const canOperate = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const [snoozeOpen, setSnoozeOpen] = useState(false);

  // oxlint-disable-next-line react/purity -- Read when the card renders; snooze eligibility only depends on time for queued turns.
  const snoozeAllowed = canOperate && canSnooze(thread, { now: new Date().toISOString() });
  const presets = snoozeOpen
    ? // oxlint-disable-next-line react/purity -- Presets are resolved only while the menu is open, so each opening reads a fresh time.
      resolveSnoozePresets(new Date(), timestampFormat, threadRef.environmentId, m)
    : [];
  const buttonClassName =
    "inline-flex h-5 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";
  const seenAt = resolveBoardSeenAt(props.card);
  const readToggle = !canOperate
    ? null
    : props.card.lane === "unread" && seenAt !== null
      ? {
          label: gt("Mark read"),
          Icon: MailCheckIcon,
          onClick: () => visitThread(threadRef, seenAt),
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
          REVEAL_ON_HOVER,
          props.surfaceClassName,
          snoozeOpen && "pointer-events-auto opacity-100",
        )}
      >
        {readToggle === null ? null : (
          <SharedTooltipTrigger
            render={
              <button
                type="button"
                aria-label={readToggle.label}
                tabIndex={props.tabbable ? 0 : -1}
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
                      tabIndex={props.tabbable ? 0 : -1}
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
        {canOperate ? (
          <SharedTooltipTrigger
            render={
              <button
                type="button"
                aria-label={gt("Settle thread")}
                tabIndex={props.tabbable ? 0 : -1}
                onClick={() => void settleThread(threadRef)}
                className={buttonClassName}
              />
            }
            label={gt("Settle thread")}
          >
            <CheckIcon aria-hidden className="size-3.5" />
            <T>Settle</T>
          </SharedTooltipTrigger>
        ) : null}
        <SharedTooltipTrigger
          render={
            <button
              type="button"
              aria-label={gt("Thread actions for {title}", { title: thread.title })}
              aria-haspopup="menu"
              tabIndex={props.tabbable ? 0 : -1}
              onClick={(event) => {
                const bounds = event.currentTarget.getBoundingClientRect();
                openBoardCardMenu(
                  props.card,
                  { x: bounds.left, y: bounds.bottom + 4 },
                  contextMenuSourceOf(event),
                );
              }}
              className={buttonClassName}
            />
          }
          label={gt("More", { $context: "menu that holds more thread actions" })}
        >
          <EllipsisIcon aria-hidden className="size-3.5" />
        </SharedTooltipTrigger>
      </span>
    </span>
  );
}
