import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import type { ContextMenuItem } from "@t3tools/contracts";
import { msg } from "gt-react";
import { useEffect, useRef } from "react";

import { useAcknowledgeThreadWoke } from "../../hooks/useThreadActions";
import { useThreadActionMenu } from "../../hooks/useThreadActionMenu";
import { m } from "../../i18n/messages";
import { readLocalApi } from "../../localApi";
import { readThreadShell, useProject, useQuietThreadShell } from "../../state/entities";
import { canShareWithGuestAtom } from "../chat/guestShareAvailability";
import type { ThreadActionMenuId } from "../threadActionMenu.logic";
import {
  closeBoardCardMenu,
  startBoardRename,
  useBoardCardMenu,
  type BoardCardMenuRequest,
} from "./boardCardMenu";

/** The board's one card menu, mounted only while a card asks for it. */
export function ThreadBoardCardMenu() {
  const request = useBoardCardMenu((state) => state.request);
  return request === null ? null : <OpenCardMenu key={request.id} request={request} />;
}

/** The chat header's thread menu for one card, with "Mark read" on an unread one. */
function OpenCardMenu(props: { request: BoardCardMenuRequest }) {
  const { request } = props;
  const { threadRef } = request;
  const thread = useQuietThreadShell(threadRef);
  const project = useProject(
    thread === null ? null : scopeProjectRef(thread.environmentId, thread.projectId),
  );
  const canShareWithGuest = useAtomValue(canShareWithGuestAtom(threadRef.environmentId));
  // A visit dated at the run's completion marks it read, like opening the thread would.
  const visitThread = useAcknowledgeThreadWoke();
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
    const items: ReadonlyArray<ContextMenuItem<ThreadActionMenuId | "mark-read">> =
      markReadAt === null
        ? menu.items
        : menu.items.map((item) =>
            item.id === "mark-unread"
              ? { id: "mark-read", label: m(msg("Mark read")), icon: "check" }
              : item,
          );
    const clicked = await settlePromise(() =>
      api.contextMenu.show(items, request.position, request.source),
    );
    if (clicked._tag === "Failure" || clicked.value === null) return;
    if (clicked.value !== "mark-read") await menu.run(clicked.value);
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
