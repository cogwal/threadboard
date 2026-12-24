import { useAtomValue } from "@effect/atom-react";
import { toServerClock } from "@t3tools/client-runtime/clock";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { splitPendingBackgroundWork } from "@t3tools/client-runtime/state/thread-execution";
import type { ThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { formatWorkingDurationLabel } from "@t3tools/client-runtime/state/models";
import { buildPendingUserInputAnswers } from "@t3tools/client-runtime/state/pending-user-input";
import type { PendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import { resolveThreadCurrentPullRequestLink } from "@t3tools/client-runtime/thread-pull-requests";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { type ProviderApprovalDecision } from "@t3tools/contracts/providerPolicy";
import { type RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Atom from "effect/reactivity/Atom";
import { type Msg, msg, T, useGT, useMessages, Var } from "gt-react";
import {
  AlarmClockIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotDashedIcon,
  CircleXIcon,
  HandIcon,
  ListPlusIcon,
  MessageCircleQuestionIcon,
  PinIcon,
  ShieldQuestionIcon,
  UnplugIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";

import { contextMenuSourceOf, openContextMenuFromKeyboard } from "../../contextMenuSource";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useNowSecond } from "../../hooks/useNowSecond";
import { useClientSettings } from "../../hooks/useSettings";
import { useOpenPrLink } from "../../lib/openPullRequestLink";
import { cn } from "../../lib/utils";
import { useEnvironmentScope } from "../../state/session";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { ComposerPendingApprovalActions } from "../chat/ComposerPendingApprovalActions";
import { resolveWorkingStartedAt, useRetainedValue } from "../Sidebar.logic";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { resolvePullRequestState } from "../pullRequest/pullRequestPresentation";
import { Button } from "../ui/button";
import { openBoardCardMenu } from "./boardCardMenu";
import {
  hasQueuedFollowUp,
  summarizeBoardError,
  type BoardCard,
  type BoardLane,
} from "./threadBoard.logic";
import { ThreadBoardCardActions } from "./ThreadBoardCardActions";
import { ThreadBoardCardTitle } from "./ThreadBoardCardTitle";
import { useLaneChangeAnimation } from "./useLaneChangeAnimation";

// Labels and colors match the sidebar's thread status (SidebarThreadRow).
const STATUS_PRESENTATION: Record<
  ThreadListStatus,
  { label: string | Msg; icon: LucideIcon; className: string }
> = {
  connecting: {
    label: msg("Connecting"),
    icon: UnplugIcon,
    className: "text-muted-foreground",
  },
  reconnecting: {
    label: msg("Reconnecting"),
    icon: UnplugIcon,
    className: "text-muted-foreground",
  },
  offline: {
    label: msg("Offline"),
    icon: UnplugIcon,
    className: "text-muted-foreground",
  },
  preparing: {
    label: msg("Setting up"),
    icon: CircleDashedIcon,
    className: "text-info-foreground",
  },
  working: {
    label: msg({ context: "thread status" })`Working`,
    icon: CircleDashedIcon,
    className: "text-info-foreground",
  },
  waiting: {
    label: msg({ context: "thread status" })`Waiting`,
    icon: CircleDotDashedIcon,
    className: "text-muted-foreground",
  },
  approval: {
    label: msg({ context: "thread status: needs approval" })`Approval`,
    icon: ShieldQuestionIcon,
    className: "text-warning-foreground",
  },
  input: {
    label: msg({ context: "thread status: needs user input" })`Input`,
    icon: MessageCircleQuestionIcon,
    className: "text-indigo-600 dark:text-indigo-300",
  },
  action: {
    label: msg({
      context: "thread status: the agent waits until the user does something outside the thread",
    })`Needs you`,
    icon: HandIcon,
    className: "text-indigo-600 dark:text-indigo-300",
  },
  request: {
    label: msg({ context: "thread status: guest request" })`Request`,
    icon: UserRoundIcon,
    className: "text-guest-foreground",
  },
  limited: {
    label: msg({ context: "thread status: usage limited" })`Limited`,
    icon: CircleAlertIcon,
    className: "text-warning-foreground",
  },
  failed: {
    label: msg({ context: "thread status" })`Failed`,
    icon: CircleAlertIcon,
    className: "text-error-foreground",
  },
  ready: {
    label: msg({ context: "thread status" })`Done`,
    icon: CircleCheckIcon,
    className: "text-success-foreground",
  },
};

const CHECKS_FAILING_PRESENTATION = {
  label: msg({ context: "thread status: pull request checks failing" })`Checks failing`,
  icon: CircleXIcon,
  className: "text-error-foreground",
};

// Only the Done lane says "Done"; a finished turn elsewhere (Unread, or a card held in its lane
// while on stage) has not been seen there yet.
const FINISHED_PRESENTATION = {
  ...STATUS_PRESENTATION.ready,
  label: msg({ context: "thread status: the turn finished, outside the Done lane" })`Finished`,
};

function resolveStatusPresentation(card: BoardCard, lane: BoardLane) {
  if (card.lane === "needs" && card.status === "ready") return CHECKS_FAILING_PRESENTATION;
  if (card.status === "ready" && lane !== "done") return FINISHED_PRESENTATION;
  return STATUS_PRESENTATION[card.status];
}

/** The card's status label in the lane it is shown in, untranslated (a `msg`). */
export function resolveBoardStatusLabel(card: BoardCard, lane: BoardLane): string | Msg {
  return resolveStatusPresentation(card, lane).label;
}

/** Since when the card's working clock runs, or null without one. */
function resolveClockStart(card: BoardCard, lane: BoardLane): string | null {
  // No running clock while the connection is down: the agent may have stopped long ago.
  return card.lane === "working" && resolveStatusPresentation(card, lane).icon !== UnplugIcon
    ? resolveWorkingStartedAt(card.thread)
    : null;
}

/** Status icon and label, with the working time while the thread runs. */
function BoardStatusLabel(props: {
  card: BoardCard;
  lane: BoardLane;
  workingStartedAt: string | null;
}) {
  const m = useMessages();
  const { card, workingStartedAt } = props;
  const status = resolveStatusPresentation(card, props.lane);
  const StatusIcon = status.icon;
  return (
    <span
      className={cn(
        "flex min-w-0 items-center gap-1.5 text-xs font-medium",
        // Read turns go grey; the green check is for what you have not seen yet.
        props.lane === "done" ? "text-muted-foreground" : status.className,
      )}
    >
      <StatusIcon aria-hidden className="size-3.5 shrink-0" />
      {/* The hover controls spread over the label; it steps aside rather than show half a word. */}
      <span className="truncate group-hover/board-card:invisible">{m(status.label)}</span>
      {workingStartedAt === null ? null : (
        <span className="font-normal text-muted-foreground tabular-nums group-hover/board-card:invisible">
          <WorkingDuration environmentId={card.thread.environmentId} startedAt={workingStartedAt} />
        </span>
      )}
    </span>
  );
}

// Memoized: the board re-renders on every change, and only the cards that changed follow it.
export const ThreadBoardCard = memo(function ThreadBoardCard(props: {
  card: BoardCard;
  cardKey: string;
  /** The lane it is shown in; the card on stage can be held in one (resolveStagePin). */
  lane: BoardCard["lane"];
  /** Its thread is on the stage beside the board. */
  onStage: boolean;
  /** The board's one tab stop; arrow keys move it between cards. */
  tabStop: boolean;
  onOpen: (thread: BoardCard["thread"]) => void;
  onFocus: (cardKey: string) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { card } = props;
  const { thread } = card;
  const articleRef = useRef<HTMLElement>(null);
  useLaneChangeAnimation(articleRef, props.cardKey, props.lane);
  const pullRequest = resolveThreadCurrentPullRequestLink(thread.pullRequests);
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const pullRequestState =
    pullRequest?.snapshot == null
      ? null
      : resolvePullRequestState(
          { state: pullRequest.snapshot.state, isDraft: pullRequest.snapshot.isDraft },
          m,
        );
  const PullRequestIcon = pullRequestState?.Icon ?? PullRequestGlyph.pullRequest;
  const woke = card.wokeAt != null;
  const queued = hasQueuedFollowUp(thread);
  const workingStartedAt = resolveClockStart(card, props.lane);

  return (
    <article
      ref={articleRef}
      onFocus={() => props.onFocus(props.cardKey)}
      onContextMenu={(event) => {
        // A field keeps the browser's own menu, and so does text selected on the card.
        if (event.target instanceof HTMLInputElement || holdsSelection(event.currentTarget)) return;
        event.preventDefault();
        openBoardCardMenu(card, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
      }}
      onKeyDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) openContextMenuFromKeyboard(event);
      }}
      className={cn(
        "group/board-card relative flex flex-col gap-1.5 rounded-lg border bg-card px-3 py-2.5 shadow-xs/5 transition-colors",
        // A bar, not a ring: keyboard focus draws the ring, and the two must read apart.
        props.onStage
          ? "border-primary/50 before:absolute before:inset-y-2 before:-left-px before:w-[3px] before:rounded-full before:bg-primary"
          : "has-[>button:hover]:border-foreground/20",
      )}
    >
      {/* The whole card opens the thread; controls inside it sit above this button. */}
      <button
        type="button"
        onClick={() => props.onOpen(thread)}
        aria-label={gt`Open ${{ title: thread.title }}`}
        aria-current={props.onStage ? "page" : undefined}
        tabIndex={props.tabStop ? 0 : -1}
        data-board-card={props.cardKey}
        // Where focus lands when the focused control goes away (a lane swapped, a question
        // answered), instead of the board's first button.
        data-workspace-focus-default={props.tabStop ? "" : undefined}
        // Scrolled into view clear of the sticky lane header and the board's bottom edge.
        className="absolute inset-0 scroll-mt-14 scroll-mb-4 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      />
      <div className="pointer-events-none flex min-w-0 items-center gap-1.5">
        <BoardStatusLabel card={card} lane={props.lane} workingStartedAt={workingStartedAt} />
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {thread.pinnedAt == null ? null : (
            <PinIcon aria-label={gt`Pinned`} className="size-3 shrink-0 text-muted-foreground" />
          )}
          <ThreadBoardCardActions card={card} tabbable={props.tabStop} surfaceClassName="bg-card">
            {/* One time per card: a running clock replaces the last activity. */}
            {workingStartedAt === null ? (
              <span className="text-xs text-muted-foreground tabular-nums">
                <BoardRelativeTime timestamp={card.activityAt} />
              </span>
            ) : (
              <span aria-hidden className="h-4" />
            )}
          </ThreadBoardCardActions>
        </span>
      </div>
      <ThreadBoardCardTitle cardKey={props.cardKey} threadRef={threadRef} title={thread.title} />
      {card.lane === "needs" ? (
        <BoardCardRequest
          card={card}
          threadRef={threadRef}
          pullRequestUrl={pullRequest?.url ?? null}
          tabbable={props.tabStop}
          cardRef={articleRef}
        />
      ) : null}
      {pullRequest === null && !woke && !queued ? null : (
        <div className="pointer-events-none flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {woke ? (
            <span className="inline-flex h-5 items-center gap-1 rounded-md border border-warning/25 bg-warning/8 px-1.5 font-medium text-warning-foreground">
              <AlarmClockIcon aria-hidden className="size-3" />
              <T context="thread status: woke from snooze">Woke</T>
            </span>
          ) : null}
          {queued ? (
            <span className="inline-flex h-5 items-center gap-1 rounded-md border px-1.5">
              <ListPlusIcon aria-hidden className="size-3" />
              <T context="board card: a follow-up message waits behind the running turn">Queued</T>
            </span>
          ) : null}
          {pullRequest === null ? null : (
            <span className="inline-flex h-5 items-center gap-1 rounded-md border px-1.5">
              <PullRequestIcon
                aria-label={pullRequestState?.label}
                aria-hidden={pullRequestState === null}
                className={cn("size-3", pullRequestState?.toneClassName)}
              />
              #{pullRequest.number}
              {pullRequest.snapshot?.state === "open" &&
              pullRequest.snapshot.checksState === "pending" ? (
                <CircleDashedIcon
                  aria-label={gt`Checks running`}
                  className="size-3 text-info-foreground"
                />
              ) : null}
              {pullRequest.snapshot?.state === "open" &&
              pullRequest.snapshot.checksState === "passing" ? (
                <CircleCheckIcon
                  aria-label={gt`Checks passed`}
                  className="size-3 text-success-foreground"
                />
              ) : null}
            </span>
          )}
          {pullRequest?.snapshot?.additions === undefined ||
          pullRequest.snapshot.deletions === undefined ? null : (
            <span className="inline-flex h-5 items-center gap-1 rounded-md border px-1.5 font-mono">
              <span className="text-diff-addition-foreground">
                +{pullRequest.snapshot.additions}
              </span>
              <span className="text-diff-deletion-foreground">
                −{pullRequest.snapshot.deletions}
              </span>
            </span>
          )}
        </div>
      )}
    </article>
  );
});

function holdsSelection(element: Element) {
  const selection = window.getSelection();
  return selection !== null && !selection.isCollapsed && element.contains(selection.anchorNode);
}

/** What the thread is waiting on, with the actions that answer it from the board. */
function BoardCardRequest(props: {
  card: BoardCard;
  threadRef: ScopedThreadRef;
  pullRequestUrl: string | null;
  tabbable: boolean;
  cardRef: RefObject<HTMLElement | null>;
}) {
  const { card, threadRef } = props;
  switch (card.status) {
    case "approval":
    case "input":
      return (
        <BoardCardPendingRequest
          card={card}
          threadRef={threadRef}
          tabbable={props.tabbable}
          cardRef={props.cardRef}
        />
      );
    case "action":
      return <UserActionRequest card={card} />;
    case "failed": {
      // A short account; the thread shows the full text.
      const error = summarizeBoardError(card.thread.runtime?.lastError ?? null);
      return error === null ? null : (
        <RequestBox tone="error">
          <p className="line-clamp-3 break-words">{error}</p>
        </RequestBox>
      );
    }
    case "limited":
      return <UsageLimitRequest card={card} />;
    case "request":
      return (
        <RequestBox tone="guest">
          <p>
            <T>A guest message is waiting for you to send or dismiss.</T>
          </p>
        </RequestBox>
      );
    case "ready":
      return props.pullRequestUrl === null ? null : (
        <ChecksFailingRequest
          card={card}
          threadRef={threadRef}
          url={props.pullRequestUrl}
          tabbable={props.tabbable}
        />
      );
    default:
      return null;
  }
}

/** What the user has to do outside the thread before the agent resumes. */
function UserActionRequest(props: { card: BoardCard }) {
  const m = useMessages();
  const { userAction } = splitPendingBackgroundWork(props.card.thread.pendingBackgroundTasks, m);
  return userAction === null ? null : (
    <RequestBox tone="input">
      <p className="line-clamp-3 break-words">{userAction.title}</p>
    </RequestBox>
  );
}

// Decline and Approve are never cut off. Where they no longer fit beside the ⋯ in every language
// (below 13rem), it steps aside for the card menu, which has its options, and the two share the
// row. The wrap is only for a card too narrow even for those two.
const APPROVAL_ROW_CLASS = cn(
  "flex flex-wrap gap-1.5 [&>button]:text-xs",
  "@max-[13rem]:-mx-1 @max-[13rem]:gap-1 @max-[13rem]:[&>button]:grow @max-[13rem]:[&>button]:px-0.5",
  "@max-[13rem]:[&>button~[aria-haspopup]]:hidden",
);

// Reading pending requests subscribes to this thread's detail; only Needs-you cards mount this.
function BoardCardPendingRequest(props: {
  card: BoardCard;
  threadRef: ScopedThreadRef;
  tabbable: boolean;
  cardRef: RefObject<HTMLElement | null>;
}) {
  const { card, threadRef } = props;
  const gt = useGT();
  const near = useNearBoardView(props.cardRef);
  const live = useAtomValue(
    near ? environmentThreadDetails.pendingRequestsAtom(threadRef) : NOT_READ_ATOM,
  );
  // Kept while the card is out of reach, so it does not shrink and shift the cards under it.
  const requests = useRetainedValue(scopedThreadKey(threadRef), live);
  const canRespond = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const respondToApproval = useAtomCommand(threadEnvironment.respondToApproval, {
    reportFailure: false,
  });
  const respondToUserInput = useAtomCommand(threadEnvironment.respondToUserInput, {
    reportFailure: false,
  });
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = (result: Awaited<ReturnType<typeof respondToApproval>>) => {
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(failure instanceof Error ? failure.message : gt`Could not send your answer.`);
    }
    setResponding(false);
    return result;
  };

  const approval = card.status === "approval" ? (requests?.approvals[0] ?? null) : null;
  const approvalActionsRef = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- upstream's approval buttons take no tabIndex; they leave the tab order with their card (one tab stop per board)
  useLayoutEffect(() => {
    for (const button of approvalActionsRef.current?.querySelectorAll("button") ?? []) {
      button.tabIndex = props.tabbable ? 0 : -1;
    }
  });
  if (approval !== null) {
    const onRespond = async (requestId: RuntimeRequestId, decision: ProviderApprovalDecision) => {
      if (!canRespond || responding) return;
      setResponding(true);
      setError(null);
      return finish(
        await respondToApproval({
          environmentId: threadRef.environmentId,
          input: { threadId: threadRef.threadId, requestId, decision },
        }),
      );
    };
    return (
      <RequestBox tone="warning" error={error}>
        <p className="line-clamp-2 font-mono text-2xs leading-relaxed">
          {approval.detail || approval.requestKind}
        </p>
        <div className="@container mt-2">
          <div ref={approvalActionsRef} className={APPROVAL_ROW_CLASS}>
            <ComposerPendingApprovalActions
              environmentId={threadRef.environmentId}
              requestId={approval.requestId}
              isResponding={responding}
              canRespond={approval.responseCapability === "live"}
              disabled={!canRespond}
              options={approval.options}
              onRespondToApproval={onRespond}
            />
          </div>
        </div>
      </RequestBox>
    );
  }

  const userInput = card.status === "input" ? (requests?.userInputs[0] ?? null) : null;
  if (userInput === null) return null;
  const [question] = userInput.questions;
  if (question === undefined) return null;
  // One single-choice question can be answered from the card; anything richer opens the thread.
  const quickAnswer =
    userInput.questions.length === 1 &&
    !question.multiSelect &&
    question.options.length > 0 &&
    userInput.responseCapability !== "not_resumable";
  const answer = async (value: string) => {
    if (!canRespond || responding) return;
    const answers = buildPendingUserInputAnswers(userInput.questions, {
      [question.id]: { selectedOptionValues: [value] },
    });
    if (answers === null) return;
    setResponding(true);
    setError(null);
    finish(
      await respondToUserInput({
        environmentId: threadRef.environmentId,
        input: { threadId: threadRef.threadId, requestId: userInput.requestId, answers },
      }),
    );
  };
  return (
    <RequestBox tone="input" error={error}>
      <p className="line-clamp-3">{question.question}</p>
      {quickAnswer ? (
        <div className="mt-2 flex flex-col gap-1.5">
          {question.options.map((option) => (
            <Button
              key={option.value ?? option.label}
              // Wraps instead of overflowing a narrow lane.
              size="sm-multiline"
              variant="outline"
              className="w-full justify-start text-left"
              tabIndex={props.tabbable ? 0 : -1}
              disabled={!canRespond || responding}
              title={option.description}
              onClick={() => void answer(option.value ?? option.label)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      ) : null}
    </RequestBox>
  );
}

const NOT_READ_ATOM = Atom.make<PendingThreadRequests | null>(null);

/**
 * Whether the card is in the board's visible part, or close enough to be read before it scrolls
 * into it. Never while the board is hidden (a narrow window, or folded to the strip).
 */
function useNearBoardView(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- observes where the card sits in the board's scroller
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const observer = new IntersectionObserver(
      (entries) => setNear(entries.at(-1)?.isIntersecting ?? false),
      { root: element.closest("[data-board-scroll]"), rootMargin: "1200px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return near;
}

function UsageLimitRequest(props: { card: BoardCard }) {
  const resetAt = props.card.thread.runtime?.usageLimitResetAt ?? null;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const nowMinute = useNowMinute();
  const m = useMessages();
  return (
    <RequestBox tone="warning">
      <p>
        {resetAt === null ? (
          <T>Usage limit reached.</T>
        ) : (
          <T>
            Usage limit reached. Resets{" "}
            <Var>
              {formatUpcomingTimestamp(
                resetAt,
                timestampFormat,
                Date.parse(`${nowMinute}:00.000Z`),
                undefined,
                m,
              )}
            </Var>
            .
          </T>
        )}
      </p>
    </RequestBox>
  );
}

function ChecksFailingRequest(props: {
  card: BoardCard;
  threadRef: ScopedThreadRef;
  url: string;
  tabbable: boolean;
}) {
  const openPullRequest = useOpenPrLink(props.threadRef);
  const link = resolveThreadCurrentPullRequestLink(props.card.thread.pullRequests);
  const failed = link?.watch?.failedChecks ?? [];
  return (
    <RequestBox tone="error">
      {failed.length > 0 ? (
        <p className="line-clamp-2 font-mono text-2xs leading-relaxed">{failed.join(", ")}</p>
      ) : null}
      <div className={cn("flex flex-wrap gap-1.5", failed.length > 0 && "mt-2")}>
        <Button
          size="xs"
          variant="outline"
          tabIndex={props.tabbable ? 0 : -1}
          onClick={(event: MouseEvent<HTMLButtonElement>) =>
            openPullRequest(event, props.url, props.threadRef)
          }
        >
          <PullRequestGlyph.pullRequest aria-hidden />
          <T>Open pull request</T>
        </Button>
      </div>
    </RequestBox>
  );
}

const REQUEST_TONE_CLASS = {
  warning: "border-warning/25 bg-warning/8",
  input: "border-indigo-500/25 bg-indigo-500/8",
  error: "border-destructive/25 bg-destructive/8",
  guest: "border-guest/25 bg-guest/8",
} as const;

function RequestBox(props: {
  tone: keyof typeof REQUEST_TONE_CLASS;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    // Sits above the card's open button, so clicks here never open the thread.
    <div
      className={cn(
        "relative z-10 rounded-md border px-2.5 py-2 text-xs leading-relaxed text-foreground",
        REQUEST_TONE_CLASS[props.tone],
      )}
    >
      {props.children}
      {props.error ? (
        <p role="alert" className="mt-1.5 text-destructive-foreground">
          {props.error}
        </p>
      ) : null}
    </div>
  );
}

function WorkingDuration(props: {
  environmentId: ScopedThreadRef["environmentId"];
  startedAt: string;
}) {
  const nowMs = useNowSecond();
  const m = useMessages();
  const startedMs = Date.parse(props.startedAt);
  if (Number.isNaN(startedMs)) return null;
  return formatWorkingDurationLabel(toServerClock(props.environmentId, nowMs) - startedMs, m);
}

// Subscribes to the minute tick itself, so only the label re-renders each minute.
function BoardRelativeTime(props: { timestamp: string }) {
  const nowMinute = useNowMinute();
  const m = useMessages();
  return formatCompactRelativeTime(props.timestamp, m, Date.parse(`${nowMinute}:00.000Z`));
}
