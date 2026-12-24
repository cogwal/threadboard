import type { KeybindingCommand } from "@t3tools/contracts/keybindings";

import { resolveShortcutCommand } from "../../keybindings";
import { isPreviewFocused } from "../../lib/previewFocus";
import { isTerminalFocused } from "../../lib/terminalFocus";
import { isModelPickerOpen } from "../../modelPickerVisibility";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { registerCommands } from "../../shortcuts/dispatcher";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useBoardLevels } from "./boardLevels";

/** The keybinding command this key runs, any binding (the chat resolves its own commands too). */
function resolveBoundCommand(event: KeyboardEvent): KeybindingCommand | null {
  const context = {
    terminalFocus: isTerminalFocused(),
    previewFocus: isPreviewFocused(),
    modelPickerOpen: isModelPickerOpen(),
  };
  return resolveShortcutCommand(event, appAtomRegistry.get(primaryServerKeybindingsAtom), {
    context,
  });
}

export function keybindingClaims(event: KeyboardEvent): boolean {
  return resolveBoundCommand(event) !== null;
}

// The right panel's empty state lists its own letter shortcuts.
export function surfaceLauncherClaims(key: string): boolean {
  const keys = document.querySelector("[data-surface-launcher-keys]");
  return (keys?.getAttribute("data-surface-launcher-keys") ?? "").toLowerCase().includes(key);
}

/** Whether a bare letter (B, N) would reach the board now, for the "(B)" and "(N)" hints. */
export function boardKeyFree(letter: "b" | "n"): boolean {
  const event = new KeyboardEvent("keydown", { key: letter, code: `Key${letter.toUpperCase()}` });
  return !keybindingClaims(event) && !surfaceLauncherClaims(letter);
}

// Commands that leave the stage alone: they open app-wide UI or put another thread on stage
// (which closes the flyout anyway).
const COMMANDS_OVER_FLYOUT: ReadonlySet<string> = new Set([
  "commandPalette.toggle",
  "usage.open",
  "theme.select",
  "appearance.cycle",
  "themeEditor.toggle",
  "navigation.back",
  "navigation.forward",
  "thread.previous",
  "thread.next",
  "chat.new",
  "chat.newLocal",
  "chat.newWithoutProject",
]);

/**
 * While the board slides over the work, shortcuts for the covered stage (terminal, panel, diff,
 * composer, thread actions) do nothing. Captured and stopped before the chat's own window
 * listeners see them.
 */
export function registerFlyoutShortcutGuard(): () => void {
  return registerCommands(
    {},
    {
      capture: true,
      onKeyDown: (event) => {
        if (!useBoardLevels.getState().flyoutOpen) return false;
        const command = resolveBoundCommand(event);
        if (command === null) return false;
        if (COMMANDS_OVER_FLYOUT.has(command) || command.startsWith("thread.jump.")) return false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return true;
      },
    },
  );
}
