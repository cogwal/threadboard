import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { T, useGT } from "gt-react";
import { SquarePenIcon, XIcon } from "lucide-react";

import { contextMenuSourceOf, openContextMenuFromKeyboard } from "../../contextMenuSource";
import { discardComposerDraft } from "../../lib/discardComposerDraft";
import { cn } from "../../lib/utils";
import { readLocalApi } from "../../localApi";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import type { BoardDraftEntry } from "./useBoardDrafts";

/**
 * An unsent draft on the board: a dashed card titled with its first words. It opens the draft
 * on the stage; Discard (hover, or its menu) is upstream's, with its undo notice.
 */
export function ThreadBoardDraftCard(props: {
  draft: BoardDraftEntry;
  cardKey: string;
  onStage: boolean;
  tabStop: boolean;
  onOpen: () => void;
  onFocus: () => void;
}) {
  const gt = useGT();
  const title = props.draft.title ?? gt("New thread");
  const discard = () => discardComposerDraft(props.draft.draftId);
  return (
    <article
      onFocus={props.onFocus}
      onContextMenu={(event) => {
        event.preventDefault();
        const api = readLocalApi();
        if (!api) return;
        const position = { x: event.clientX, y: event.clientY };
        const source = contextMenuSourceOf(event);
        void settlePromise(() =>
          api.contextMenu.show([{ id: "discard", label: gt("Discard draft") }], position, source),
        ).then((clicked) => {
          if (clicked._tag === "Success" && clicked.value === "discard") discard();
        });
      }}
      onKeyDown={openContextMenuFromKeyboard}
      className={cn(
        "group/board-card relative flex flex-col gap-1.5 rounded-lg border border-dashed bg-card/60 px-3 py-2.5",
        props.onStage
          ? "border-primary/50 before:absolute before:inset-y-2 before:-left-px before:w-[3px] before:rounded-full before:bg-primary"
          : "has-[>button:hover]:border-foreground/30",
      )}
    >
      <button
        type="button"
        onClick={props.onOpen}
        aria-label={gt("Open draft {title}", { title })}
        aria-current={props.onStage ? "page" : undefined}
        tabIndex={props.tabStop ? 0 : -1}
        data-board-card={props.cardKey}
        data-workspace-focus-default={props.tabStop ? "" : undefined}
        className="absolute inset-0 scroll-mt-14 scroll-mb-4 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      />
      <div className="pointer-events-none flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <SquarePenIcon aria-hidden className="size-3.5 shrink-0" />
        <T context="an unsent draft on the thread board">Draft</T>
        <span className="pointer-events-auto ml-auto opacity-0 group-focus-within/board-card:opacity-100 group-hover/board-card:opacity-100">
          <SharedTooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt("Discard draft")}
                tabIndex={props.tabStop ? 0 : -1}
                onClick={discard}
              />
            }
            label={gt("Discard draft")}
            side="bottom"
          >
            <XIcon aria-hidden />
          </SharedTooltipTrigger>
        </span>
      </div>
      <p className="pointer-events-none line-clamp-2 text-sm font-medium break-words">{title}</p>
    </article>
  );
}
