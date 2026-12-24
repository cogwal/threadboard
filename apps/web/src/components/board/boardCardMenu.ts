import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { create } from "zustand";

import { resolveBoardSeenAt, type BoardCard } from "./threadBoard.logic";
import { boardCardKey } from "./useStagePin";

export interface BoardCardMenuRequest {
  readonly id: number;
  readonly cardKey: string;
  readonly threadRef: ScopedThreadRef;
  /** The visit "Mark read" records; null on a card that is not unread. */
  readonly markReadAt: string | null;
  /** The menu also offers the pending approval's other options. */
  readonly awaitingApproval: boolean;
  readonly position: { readonly x: number; readonly y: number };
  readonly source: ContextMenuSource;
}

export interface BoardRename {
  readonly cardKey: string;
  readonly title: string;
  readonly originalTitle: string;
}

/**
 * The card menu asked for and the title being edited. Module state: one menu serves every card,
 * and a rename survives its card remounting when the thread changes lane.
 */
export const useBoardCardMenu = create<{
  readonly request: BoardCardMenuRequest | null;
  readonly rename: BoardRename | null;
}>()(() => ({ request: null, rename: null }));

let lastRequestId = 0;

export function openBoardCardMenu(
  card: BoardCard,
  position: BoardCardMenuRequest["position"],
  source: ContextMenuSource,
) {
  lastRequestId += 1;
  useBoardCardMenu.setState({
    request: {
      id: lastRequestId,
      cardKey: boardCardKey(card),
      threadRef: scopeThreadRef(card.thread.environmentId, card.thread.id),
      markReadAt: card.lane === "unread" ? resolveBoardSeenAt(card) : null,
      awaitingApproval: card.status === "approval",
      position,
      source,
    },
  });
}

export function closeBoardCardMenu(id: number) {
  if (useBoardCardMenu.getState().request?.id === id) useBoardCardMenu.setState({ request: null });
}

export function startBoardRename(cardKey: string, title: string) {
  useBoardCardMenu.setState({ rename: { cardKey, title, originalTitle: title } });
}

export function editBoardRename(cardKey: string, title: string) {
  const { rename } = useBoardCardMenu.getState();
  if (rename?.cardKey === cardKey) useBoardCardMenu.setState({ rename: { ...rename, title } });
}

export function endBoardRename(cardKey: string) {
  if (useBoardCardMenu.getState().rename?.cardKey === cardKey) {
    useBoardCardMenu.setState({ rename: null });
  }
}
