import { Outlet } from "@tanstack/react-router";

import type { ThreadRouteTarget } from "../../threadRoutes";
import { GlobalVoiceInputIndicator } from "../chat/GlobalVoiceInputIndicator";
import { ThreadLinkPrompt } from "../promptLinks/ThreadLinkPrompt";
import { ThreadRouteView } from "../ThreadRouteView";
import { ThreadBoardStage } from "./ThreadBoardStage";

/**
 * The `_chat` layout with the board on: upstream's ChatRouteLayout, with the views on the stage
 * beside the board. Keep it in step with that layout (routes/_chat.tsx).
 */
export function ThreadBoardChatLayout(props: {
  shownTarget: ThreadRouteTarget | null;
  modalOpen: boolean;
}) {
  const { shownTarget, modalOpen } = props;
  return (
    <>
      {shownTarget?.kind === "server" && !modalOpen ? (
        <ThreadLinkPrompt threadRef={shownTarget.threadRef} />
      ) : null}
      <ThreadBoardStage target={shownTarget} modalOpen={modalOpen}>
        {/* Unkeyed and always in this spot, so draft promotion keeps the same ChatView mounted. */}
        {shownTarget ? (
          <ThreadRouteView target={shownTarget} background={modalOpen} />
        ) : modalOpen ? null : (
          <Outlet />
        )}
      </ThreadBoardStage>
      {modalOpen ? <Outlet /> : null}
      <GlobalVoiceInputIndicator hidden={modalOpen} />
    </>
  );
}
