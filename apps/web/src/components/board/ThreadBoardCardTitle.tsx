import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { useRef, type KeyboardEvent } from "react";

import { readEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { toastManager } from "../ui/toast";
import {
  editBoardRename,
  endBoardRename,
  useBoardCardMenu,
  type BoardRename,
} from "./boardCardMenu";

/** The card's title, or the field that renames the thread after "Rename thread". */
export function ThreadBoardCardTitle(props: {
  cardKey: string;
  threadRef: ScopedThreadRef;
  title: string;
}) {
  const rename = useBoardCardMenu((state) =>
    state.rename?.cardKey === props.cardKey ? state.rename : null,
  );
  return rename === null ? (
    <p className="pointer-events-none line-clamp-2 text-sm font-medium leading-snug">
      {props.title}
    </p>
  ) : (
    <RenameInput rename={rename} threadRef={props.threadRef} />
  );
}

function RenameInput(props: { rename: BoardRename; threadRef: ScopedThreadRef }) {
  const { rename, threadRef } = props;
  const { cardKey } = rename;
  const gt = useGT();
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  // Enter and Escape blur the input as it goes away; that blur must not commit again.
  const settledRef = useRef(false);
  const commit = (value: string) => {
    settledRef.current = true;
    endBoardRename(cardKey);
    if (!readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)) return;
    const title = value.trim();
    if (title.length === 0) {
      toastManager.add({ type: "warning", title: gt`Thread title cannot be empty` });
      return;
    }
    if (title === rename.originalTitle) return;
    void updateThreadMetadata({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, title },
    }).then((result) => {
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add({
          type: "error",
          title: gt`Failed to rename thread`,
          description: error instanceof Error ? error.message : gt`An error occurred.`,
        });
      }
    });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    settledRef.current = true;
    const { value } = event.currentTarget;
    // Back to the card, so the arrow keys carry on from it.
    event.currentTarget
      .closest("article")
      ?.querySelector<HTMLElement>("[data-board-card]")
      ?.focus();
    if (event.key === "Enter") commit(value);
    else endBoardRename(cardKey);
  };
  return (
    <input
      // A card that leaves the board takes its rename with it; one that only changes lane has
      // mounted its new field by the time this runs.
      ref={() => () =>
        queueMicrotask(() => {
          if (document.querySelector(`[data-board-rename="${CSS.escape(cardKey)}"]`) === null) {
            endBoardRename(cardKey);
          }
        })
      }
      data-board-rename={cardKey}
      autoFocus
      dir="auto"
      aria-label={gt`Thread title`}
      value={rename.title}
      onChange={(event) => editBoardRename(cardKey, event.currentTarget.value)}
      onFocus={(event) => {
        const input = event.currentTarget;
        // All of an untouched title; the end of one being typed when the card changed lane.
        if (rename.title === rename.originalTitle) input.select();
        else input.setSelectionRange(input.value.length, input.value.length);
      }}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (!settledRef.current) commit(event.currentTarget.value);
      }}
      // Above the card's open button.
      className="relative z-10 -mx-1 min-w-0 rounded-sm bg-card px-1 text-sm font-medium text-card-foreground outline-none ring-1 ring-inset ring-input focus:ring-ring"
    />
  );
}
