import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { useCommandPalettePopupMount } from "../../commandPaletteStore";

function PalettePopup() {
  useCommandPalettePopupMount();
  return (
    <div data-command-palette>
      <button type="button" />
    </div>
  );
}

/** For tests: the command palette's popup on screen, with focus in it, until disposed. */
export function openPalettePopup(): Disposable {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  flushSync(() => root.render(<PalettePopup />));
  host.querySelector("button")?.focus();
  return {
    [Symbol.dispose]: () => {
      root.unmount();
      host.remove();
    },
  };
}
