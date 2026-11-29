// Fork-only (cogwal/threadboard). What upstream's server-update and `t3` install prompts show
// instead: those would install official T3 Code.
import { FORK_PUBLISHES_CLI, FORK_RELEASES_URL } from "@t3tools/shared/forkCli";
import { msg, T, useGT } from "gt-react";
import { CircleArrowUpIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { m, type MessageResolver } from "~/i18n/messages";
import { cn } from "~/lib/utils";

import { CommandBlock } from "./CommandBlock";
import { Button } from "./ui/button";
import { SharedTooltipTrigger } from "./ui/shared-tooltip";

/** Links to the fork's releases where upstream offers to update a server. */
export function ForkServerUpdateNote({
  serverLabel,
  appearance = "button",
  variant = "outline",
  size = "xs",
  className,
}: Pick<ComponentProps<typeof Button>, "variant" | "size" | "className"> & {
  readonly serverLabel: string;
  readonly appearance?: "button" | "icon";
}) {
  const gt = useGT();
  const explanation = gt(
    "Threadboard doesn't publish a CLI. Update {serverLabel} by installing the latest release from github.com/cogwal/threadboard/releases.",
    { serverLabel },
  );
  const link = <a href={FORK_RELEASES_URL} target="_blank" rel="noreferrer noopener" />;
  return appearance === "icon" ? (
    <SharedTooltipTrigger
      render={
        <Button
          size="icon-xs"
          variant="ghost-muted"
          className={className}
          aria-label={explanation}
          render={link}
        />
      }
      label={explanation}
    >
      <CircleArrowUpIcon className="size-3.5" />
    </SharedTooltipTrigger>
  ) : (
    <SharedTooltipTrigger
      render={<Button size={size} variant={variant} className={className} render={link} />}
      label={explanation}
    >
      <T>Get latest release</T>
    </SharedTooltipTrigger>
  );
}

/** Why a server update run leaves out every server it would have updated. */
export function forkServerUpdatePlan<
  Target extends { readonly environmentId: string; readonly serverLabel: string },
  Skipped extends {
    readonly environmentId: Target["environmentId"];
    readonly label: string;
    readonly reason: string;
  },
>(plan: { readonly targets: Target[]; readonly skipped: Skipped[] }, resolve: MessageResolver = m) {
  if (FORK_PUBLISHES_CLI) return plan;
  return {
    targets: [] as Target[],
    skipped: [
      ...plan.skipped,
      ...plan.targets.map((target) => ({
        environmentId: target.environmentId as Target["environmentId"],
        label: target.serverLabel,
        reason: resolve(msg("install the latest Threadboard release there")),
      })),
    ],
  };
}

/** Why a server update request is not sent. */
export const forkServerUpdateRefusal = (resolve: MessageResolver = m): string | undefined =>
  FORK_PUBLISHES_CLI
    ? undefined
    : resolve(
        msg(
          "Threadboard doesn't publish a CLI. Install the latest release from github.com/cogwal/threadboard/releases on that machine.",
        ),
      );

/** Setup steps for another computer, without upstream's install scripts. */
export function ForkInstallCommands({
  command,
  className,
}: {
  readonly command: string;
  readonly className?: string | undefined;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <p className="text-xs text-muted-foreground">
        <T>
          Threadboard doesn't publish a CLI. Install the desktop app from{" "}
          <a
            className="underline underline-offset-2 hover:text-foreground"
            href={FORK_RELEASES_URL}
            target="_blank"
            rel="noreferrer noopener"
          >
            github.com/cogwal/threadboard/releases
          </a>{" "}
          on that computer. It can add the <code className="font-mono">t3</code> command.
        </T>
      </p>
      <p className="text-xs text-muted-foreground">
        <T>Then</T>
      </p>
      <CommandBlock command={command} />
    </div>
  );
}

/** Overrides the "Update track" row: there is no feed or CLI release to switch tracks with. */
export function forkUpdateTrackRow(resolve: MessageResolver = m) {
  if (FORK_PUBLISHES_CLI) return {};
  const reason = resolve(
    msg(
      "Threadboard doesn't switch tracks. Install a stable or nightly release from github.com/cogwal/threadboard/releases.",
    ),
  );
  return { description: reason, managed: reason };
}
