import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  type PendingThreadRequests,
  PROJECT_APPROVAL_LABEL,
} from "@t3tools/client-runtime/state/thread-requests";
import { AuthOrchestrationOperateScope, AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import { type ContextMenuItem } from "@t3tools/contracts/ipc";
import {
  type ProviderApprovalDecision,
  type ProviderApprovalOption,
} from "@t3tools/contracts/providerPolicy";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Atom from "effect/reactivity/Atom";
import { msg, useMessages } from "gt-react";

import type { Unresolved } from "~/i18n/messages";
import { readLocalApi } from "../../localApi";
import { useEnvironmentScope } from "../../state/session";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { stackedThreadToast, toastManager } from "../ui/toast";

export type BoardApprovalMenuId = "approval-options" | `approval:${ProviderApprovalDecision}`;

// What upstream's ⋯ offers when the provider names no options (ComposerPendingApprovalActions).
const DEFAULT_MORE_OPTIONS = [
  {
    decision: "cancel",
    label: msg({ context: "verb, response to an approval request" })`Cancel`,
  },
  { decision: "acceptForSession", label: msg("Always allow this session") },
] satisfies ReadonlyArray<Unresolved<ProviderApprovalOption>>;

const NO_REQUESTS = Atom.make<PendingThreadRequests | null>(null);

/**
 * The pending approval's options besides Decline and Approve, as a submenu of the card menu: a
 * narrow card has no room for the ⋯ that holds them.
 */
export function useBoardApprovalMenu(threadRef: ScopedThreadRef, awaitingApproval: boolean) {
  const m = useMessages();
  // Only an approval card has a request to read; its own request box already holds this detail.
  const requests = useAtomValue(
    awaitingApproval ? environmentThreadDetails.pendingRequestsAtom(threadRef) : NO_REQUESTS,
  );
  const canOperate = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const canRememberApproval = useEnvironmentScope(threadRef.environmentId, AuthSettingsWriteScope);
  const respondToApproval = useAtomCommand(threadEnvironment.respondToApproval, {
    reportFailure: false,
  });
  const approval = requests?.approvals[0] ?? null;
  const options: ReadonlyArray<ProviderApprovalOption> =
    approval === null
      ? []
      : approval.options === undefined
        ? // Provider labels are server-authored; only the built-in defaults are translated.
          DEFAULT_MORE_OPTIONS.map((option) => ({ ...option, label: m(option.label) }))
        : approval.options
            .filter(
              (option) =>
                option.decision !== "decline" &&
                option.decision !== "accept" &&
                (option.scope !== "project" || canRememberApproval),
            )
            .map((option) =>
              option.scope === "project" ? { ...option, label: m(PROJECT_APPROVAL_LABEL) } : option,
            );
  const disabled = !canOperate || approval?.responseCapability !== "live";

  const item: ContextMenuItem<BoardApprovalMenuId> | null =
    options.length === 0
      ? null
      : {
          id: "approval-options",
          label: m(msg("More approval options")),
          disabled,
          children: options.map((option) => ({
            id: `approval:${option.decision}`,
            label: option.label,
            disabled,
          })),
        };

  const run = async (id: BoardApprovalMenuId) => {
    const option = options.find((candidate) => id === `approval:${candidate.decision}`);
    if (approval === null || option === undefined || disabled) return;
    // A menu cannot show the warning the ⋯ shows on hover, so it asks first.
    if (option.warning) {
      const confirmed = await settlePromise(async () =>
        readLocalApi()?.dialogs.confirm(`${option.label}\n${option.warning}`),
      );
      if (confirmed._tag === "Failure" || !confirmed.value) return;
    }
    const result = await respondToApproval({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        requestId: approval.requestId,
        decision: option.decision,
      },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: m(msg("Could not send your answer.")),
          description:
            thrownErrorMessage(squashAtomCommandFailure(result), m) ?? m(msg("An error occurred.")),
        }),
      );
    }
  };

  return { item, run };
}
