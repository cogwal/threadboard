import { useState, type ReactNode } from "react";

import { Button } from "../ui/button";
import { Menu, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** A menu behind an icon button with a tooltip, for the narrow board's header. */
export function BoardIconMenu(props: {
  label: string;
  icon: ReactNode;
  variant?: "ghost" | "secondary";
  /** The menu's popup. */
  children: ReactNode;
}) {
  // Closing the menu returns focus to its trigger, whose tooltip would then take the next Esc.
  const [tooltipQuiet, setTooltipQuiet] = useState(false);
  return (
    <Menu
      onOpenChange={(open) => {
        if (!open) setTooltipQuiet(true);
      }}
    >
      <SharedTooltipTrigger
        render={
          <MenuTrigger
            render={<Button size="icon-sm" variant={props.variant ?? "ghost"} />}
            aria-label={props.label}
            onBlur={() => setTooltipQuiet(false)}
            onPointerLeave={() => setTooltipQuiet(false)}
          />
        }
        label={props.label}
        side="bottom"
        disabled={tooltipQuiet}
      >
        {props.icon}
      </SharedTooltipTrigger>
      {props.children}
    </Menu>
  );
}
