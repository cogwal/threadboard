import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { THREAD_JUMP_KEYBINDING_COMMANDS } from "@t3tools/contracts/keybindings";

import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { isModelPickerOpen } from "../../modelPickerVisibility";
import {
  type CommandHandler,
  type CommandHandlers,
  registerCommands,
} from "../../shortcuts/dispatcher";
import { threadShortcutContext } from "../Sidebar.logic";
import { resolveAdjacentInOrder } from "./threadBoard.logic";

export interface BoardThreadShortcutState {
  /** Card keys in attention order (resolveAttentionOrder). */
  readonly order: ReadonlyArray<string>;
  /** The card on stage, if a thread is. */
  readonly current: string | null;
  readonly open: (cardKey: string) => void;
}

/**
 * Upstream's next/previous/jump-to-thread commands, which live in the sidebar, for the board
 * that replaces it: the same commands and the user's bindings, walking the board's attention
 * order. Registered once; `read` gives the board's latest order at key time.
 */
export function registerBoardThreadShortcuts(read: () => BoardThreadShortcutState): () => void {
  const go =
    (pick: (state: BoardThreadShortcutState) => string | null): CommandHandler =>
    (event) => {
      // A held key would race through threads, marking each Unread one read on the way.
      if (event.repeat) return false;
      const state = read();
      const target = pick(state);
      if (target === null) return false;
      event.preventDefault();
      event.stopPropagation();
      state.open(target);
    };
  const commands: CommandHandlers = {
    "thread.previous": go(({ order, current }) =>
      resolveAdjacentInOrder(order, current, "previous"),
    ),
    "thread.next": go(({ order, current }) => resolveAdjacentInOrder(order, current, "next")),
  };
  for (const [index, command] of THREAD_JUMP_KEYBINDING_COMMANDS.entries()) {
    commands[command] = go(({ order }) => order[index] ?? null);
  }
  return registerCommands(commands, {
    when: () => !isCommandPaletteOpen() && !isModelPickerOpen(),
    // The sidebar's when-clause context (terminalOpen, previewOpen), for the user's bindings.
    context: () => {
      const { current } = read();
      return threadShortcutContext(current === null ? null : parseScopedThreadKey(current));
    },
  });
}
