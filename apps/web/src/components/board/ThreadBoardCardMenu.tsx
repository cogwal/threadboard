import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { threadRuntimeCanArchive } from "@t3tools/client-runtime/state/models";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { type ContextMenuItem } from "@t3tools/contracts/ipc";
import { msg, useMessages } from "gt-react";
import { useEffect, useRef } from "react";

import { useMarkThreadVisited } from "../../hooks/useThreadActions";
import { useThreadActionMenu } from "../../hooks/useThreadActionMenu";
import { readLocalApi } from "../../localApi";
import { readThreadShell, useProject, useQuietThreadShell } from "../../state/entities";
import { readEnvironmentScope } from "../../state/session";
import { canShareWithGuestAtom } from "../chat/guestShareAvailability";
import type { ThreadActionMenuId } from "../threadActionMenu.logic";
import {
  closeBoardCardMenu,
  startBoardRename,
  useBoardCardMenu,
  type BoardCardMenuRequest,
} from "./boardCardMenu";
import { useBoardApprovalMenu, type BoardApprovalMenuId } from "./useBoardApprovalMenu";

function isApprovalMenuId(id: string): id is BoardApprovalMenuId {
  return id.startsWith("approval");
}

/** The board's one card menu, mounted only while a card asks for it. */
export function ThreadBoardCardMenu() {
  const request = useBoardCardMenu((state) => state.request);
  return request === null ? null : <OpenCardMenu key={request.id} request={request} />;
}

/**
 * The chat header's thread menu for one card, with "Mark read" on an unread one and the other
 * approval options on one awaiting approval.
 */
function OpenCardMenu(props: { request: BoardCardMenuRequest }) {
  const { request } = props;
  const { threadRef } = request;
  const m = useMessages();
  const thread = useQuietThreadShell(threadRef);
  const project = useProject(
    thread === null ? null : scopeProjectRef(thread.environmentId, thread.projectId),
  );
  const canShareWithGuest = useAtomValue(canShareWithGuestAtom(threadRef.environmentId));
  // A visit dated at the run's completion marks it read, like opening the thread would.
  const visitThread = useMarkThreadVisited();
  const approvalMenu = useBoardApprovalMenu(threadRef, request.awaitingApproval);
  const { readMenu } = useThreadActionMenu({
    threadRef,
    projectCwd: project?.workspaceRoot ?? null,
    canShareWithGuest,
    onStartRename: () => {
      const title = readThreadShell(threadRef)?.title;
      if (title !== undefined) startBoardRename(request.cardKey, title);
    },
  });
  const show = async () => {
    const api = readLocalApi();
    const menu = readMenu();
    if (!api || menu === null) return;
    const { markReadAt } = request;
    // Archive is also off without the right to change threads, which stopping would not help.
    const stopFirst =
      !threadRuntimeCanArchive(readThreadShell(threadRef)?.runtime) &&
      readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
    const threadItems: ReadonlyArray<ContextMenuItem<ThreadActionMenuId | "mark-read">> =
      menu.items.map((item) => {
        if (item.id === "mark-unread" && markReadAt !== null) {
          return { id: "mark-read", label: m(msg("Mark read")), icon: "check" };
        }
        if (item.id === "archive" && item.disabled && stopFirst) {
          // Native menus have no tooltips; the detail shows beside the label on every surface.
          return { ...item, detail: m(msg("Stop the thread to archive")) };
        }
        return item;
      });
    const items: ReadonlyArray<
      ContextMenuItem<ThreadActionMenuId | "mark-read" | BoardApprovalMenuId>
    > =
      approvalMenu.item === null
        ? threadItems
        : [
            approvalMenu.item,
            ...threadItems.map((item, index) =>
              index === 0 ? { ...item, separatorBefore: true } : item,
            ),
          ];
    const clicked = await settlePromise(() =>
      api.contextMenu.show(items, request.position, request.source),
    );
    if (clicked._tag === "Failure" || clicked.value === null) return;
    const id = clicked.value;
    if (isApprovalMenuId(id)) await approvalMenu.run(id);
    else if (id !== "mark-read") await menu.run(id);
    else if (markReadAt !== null) visitThread(threadRef, markReadAt);
  };
  const shownRef = useRef(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- shows the context menu (native on desktop) once, when the hooks that build it are mounted for this card
  useEffect(() => {
    if (shownRef.current) return;
    shownRef.current = true;
    void show().finally(() => closeBoardCardMenu(request.id));
  });
  return null;
}
