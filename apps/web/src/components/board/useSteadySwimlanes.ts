import { useEffect, useState, type RefObject } from "react";

import { holdSwimlaneOrder } from "./threadBoard.logic";
import { useBoardCardMenu } from "./boardCardMenu";

/**
 * The swimlanes in an order that does not move under you: while the pointer is over the board, a
 * card has focus or a card's menu is open, rows keep their places and new ones go last. They
 * take their sorted order once you are elsewhere, and when `view` changes (the board's level,
 * filter or search).
 */
export function useSteadySwimlanes<S extends { readonly group: { readonly projectKey: string } }>(
  swimlanes: ReadonlyArray<S>,
  options: {
    readonly view: string;
    readonly visible: boolean;
    readonly boardRef: RefObject<HTMLElement | null>;
  },
): ReadonlyArray<S> {
  const engaged = useBoardEngaged(options.boardRef, options.visible);
  const menuOpen = useBoardCardMenu((state) => state.request !== null);
  const [held, setHeld] = useState<{ view: string; order: ReadonlyArray<string> } | null>(null);
  const sorted = swimlanes.map((swimlane) => swimlane.group.projectKey);
  const order = holdSwimlaneOrder(
    (engaged || menuOpen) && held?.view === options.view ? held.order : null,
    sorted,
  );
  if (held === null || held.view !== options.view || !sameKeys(held.order, order)) {
    setHeld({ view: options.view, order });
  }
  return swimlanes.toSorted(
    (a, b) => order.indexOf(a.group.projectKey) - order.indexOf(b.group.projectKey),
  );
}

/**
 * Whether you are working on the board: the pointer is over it, or a card has focus. Menus and
 * dialogs opened from it count as the board. A focused card that leaves the board (settled,
 * snoozed) still counts until the pointer or focus goes somewhere else.
 */
function useBoardEngaged(boardRef: RefObject<HTMLElement | null>, visible: boolean): boolean {
  const [engaged, setEngaged] = useState({ pointer: false, card: false });
  // A hidden board has no pointer over it and no focus in it.
  if (!visible && (engaged.pointer || engaged.card)) setEngaged({ pointer: false, card: false });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the pointer and focus across the document, since menus opened from the board render outside it
  useEffect(() => {
    const place = (target: EventTarget | null): "card" | "board" | "popup" | "elsewhere" => {
      if (!(target instanceof Element)) return "elsewhere";
      if (boardRef.current?.contains(target)) return target.closest("article") ? "card" : "board";
      return target.closest(POPUP_SELECTOR) ? "popup" : "elsewhere";
    };
    const update = (change: Partial<{ pointer: boolean; card: boolean }>) =>
      setEngaged((current) => {
        const next = { ...current, ...change };
        return next.pointer === current.pointer && next.card === current.card ? current : next;
      });
    const pointerAt = (target: EventTarget | null) => {
      const at = place(target);
      if (at === "popup") return;
      if (at !== "elsewhere") update({ pointer: true });
      else update({ pointer: false, card: place(document.activeElement) === "card" });
    };
    const onPointerOver = (event: PointerEvent) => pointerAt(event.target);
    // Left the window.
    const onPointerOut = (event: PointerEvent) => {
      if (event.relatedTarget === null && event.pointerType === "mouse") pointerAt(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (place(event.target) === "elsewhere") update({ pointer: false, card: false });
    };
    const onFocusIn = (event: FocusEvent) => {
      const at = place(event.target);
      if (at !== "popup") update({ card: at === "card" });
    };
    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("pointerout", onPointerOut, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("pointerout", onPointerOut, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
    };
  }, [boardRef]);

  return engaged.pointer || engaged.card;
}

const POPUP_SELECTOR =
  '[role="menu"], [role="listbox"], [role="alertdialog"], [role="dialog"], [data-base-ui-portal]';

const sameKeys = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
  a.length === b.length && a.every((key, index) => key === b[index]);
