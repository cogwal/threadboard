# Thread Board: vision

> Fork-only document (cogwal/threadboard). It is the source of truth for the Thread Board's
> end goal. Every agent working in this fork reads it before doing board work.
> When the developer makes a decision, record it in the [Decision log](#decision-log)
> and rewrite the affected sections. Don't add a second, conflicting account.

## North star

A **live board of every thread**. It answers "what needs me, what is running, what is
ready" at a glance, so the developer can steer many agents without opening threads one
by one.

Each thread is a **card**, and cards **move between lanes on their own** as thread state
changes. A card is big enough to carry a very short status: what the agent is doing, what
it is asking, and what is ready to review. The developer can deal with most cards right
from the board and jump into the full thread only when needed.

The board is **home and stays on screen**: Threadboard opens on it, and a thread, a new draft
or a page (Settings, Pull requests…) opens on a **stage** beside it. The board folds out of the
way only when the work needs the room (a diff, a browser preview), and even then a slim strip
keeps what needs you in sight and the full board is one key away.

## Why

T3 Code's sidebar is a list. Once several agents run in parallel, finding the one waiting
on an approval, the one that finished, and the one that is stuck means clicking through
threads. The board turns that into one view you can scan.

## Principles

1. **Summary first, not live chat.** A card shows a short status, not a timeline.
   Upstream declined a board of live chat cards (pingdotgg/t3code#9046, Sep 2026).
   Staying light is what sets this board apart from that one.
2. **Lanes come from state.** A thread moves because its state changed, never because
   someone dragged it. No second source of truth for status.
3. **Triage without leaving the board.** The usual actions (approve, answer a question,
   open the PR, settle, snooze) work from the board itself; anything deeper opens the thread
   beside the rail.
4. **Reuse what exists.** Read thread state through `packages/client-runtime`. Add server
   work only where the board truly needs data the client can't get today.
5. **Performance is a feature.** Many live cards must not mean heavy websocket traffic or
   lots of re-rendering. Follow upstream AGENTS.md and
   `docs/internals/16_performance-regressions.md`.
6. **Isolated and switchable.** The board sits behind a Labs toggle and touches upstream
   code as little as possible, so pulling upstream changes stays cheap. Making the board home
   and putting the stage beside it touch a few upstream files (`__root.tsx`, `_chat.tsx`,
   `_chat.index.tsx`); each touch is a small, commented branch on the toggle. Upstream's
   `Sidebar`, `ChatView` and right panel are reused, never copied. How to merge upstream:
   [fork/UPSTREAM-SYNC.md](../UPSTREAM-SYNC.md).
7. **Smallest model that works** (Theo's note in AGENTS.md applies here too).

## Scope

**In (first version):** web and desktop; the board as home, covering every project with a
project filter; lanes set automatically; cards with a short status and quick actions; the
board beside an open thread, draft or page, folding to a strip when tools need the room;
installers for macOS, Windows and Linux from this repo's releases.

**Out (for now):** workflow engines or lanes that drive agents (that was #3135's scope);
creating tasks from the board; manual lane overrides; LLM-generated summaries; moving into
upstream's pane system; mobile (ignored for now); T3 Connect (remote access is local network or
Tailscale only).

## UX draft (to iterate on)

Two clickable prototypes (open in a browser; fake data, no build):
[prototype/stage.html](prototype/stage.html) is the reference for the **stage model** (how the
board, a thread and its tools share the window, 2026-11-28);
[prototype/index.html](prototype/index.html) is the phase 1 board (cards and lanes). Their
"Prototype" panels only drive the fake simulation, the window width and the theme.

- **Home:** with the toggle on (the default), `/` is the board. The app opens on it; old `/board`
  links redirect there. The server's startup jump to its bootstrap thread is skipped. A `false`
  saved by a build with the board off by default doesn't count as turning it off, so the board
  comes on once; turning it off in Labs sticks. With no project yet, the window offers to add one
  (upstream's welcome); a board with no project to work in (all archived) says so in a line and
  has the same **Add project** button.
- **One surface, four levels.** The window is one row: _board | stage | tools_. Only two of
  them get real width at a time; the leftmost one folds. **Esc always steps one level back**
  (a field with text in it takes the first Esc; an empty one doesn't, so Esc from a freshly
  opened thread goes straight back). Esc returns to the board from threads, drafts, Pull
  requests, Issues and Workflows; Settings and Usage keep their own Esc. There is no thread list
  sidebar anymore: the board is the navigation.
  1. **Board.** Nothing open; the board fills the window. Header: New thread and a **Resume**
     chip (the last thread or draft, "title ↗", kept across reloads) on the left; on the right
     the project filter, the _Snoozed_ and _Settled_ menus (Settled lists the latest ten, 25
     more per "Show more", plus "Search all threads"), the search field, then the update pill,
     Pull requests, Issues, Usage and Settings. The last swimlane grows so lanes with cards
     reach the bottom of the window; empty lanes stay one short dashed row ("Nothing waiting",
     "Nothing running", "Nothing to read", "Nothing done"). Below 1024px the full board takes the
     compact header (see level 2), keeping the Resume chip.
  2. **Board + stage.** A thread, draft or page opens on the stage; the board narrows to about
     40% of the window (420–680px), or the width you drag its edge to (at least 420px, leaving
     the stage 480px; kept per device, double-click the edge to go back to 40%), with a compact header (New, search, the project filter, and
     a menu holding Snoozed, Settled, Pull requests, Issues, Usage, updates and Settings).
     Lanes that don't fit (200px minimum) fold into slim count columns with the lane's icon;
     clicking one swaps it in. _Needs you_ stays open whenever it has cards, then the lane of the card on stage;
     a lane you swap in takes the last open place, so clicking a slim column always shows it.
     Empty lanes fold before lanes with cards, and a slim cell holding the card on stage shows
     its selected bar. Empty cells shrink, and a swimlane with nothing in the open
     lanes collapses to its header. The card on stage shows a selected ring, distinct from
     keyboard focus; the cards are one tab stop with arrow-key focus. ⤢ beside the stage's close
     button gives the thread the window (the board folds to the strip, as in level 3).
  3. **Stage + tools.** Opening the thread's right panel (Diff, Files, Browser, Terminal, a
     pull request, a subagent…) folds the board to the **strip**; chat and tools share the
     space.
  4. **Tool focus.** Upstream's maximize gives the tool the whole stage; the strip stays.
- **Strip:** a slim column (about 52px): the board icon with the Needs-you count, the Working
  and Unread counts, then the project marks of the Needs-you and Unread threads (a divider
  between the groups), which put that thread on the stage directly; New thread at the bottom.
  A mark's dot shows the thread's status (red failed, amber approval, violet question, green
  unread, blue working). The open thread always has a mark, highlighted, whatever its lane;
  marks that do not fit become a "+N" that opens the board. Switching threads from the strip
  or the flyout keeps the board folded: a thread without its tools open gets thread focus.
  The board icon or **B** slides the full board over the work; picking a card there switches
  the stage, Esc or a click outside closes it. No strip while the panel is upstream's sheet
  (up to 980px wide).
- **Tools** are upstream's right panel, unchanged and per thread: switching threads brings that
  thread's tabs along. Only the container around it changes.
- **Narrow windows** (under 900px): one column at a time. The stage goes full width with a
  back arrow to the board (threads, drafts and pages; Esc too); tools stay upstream's sheet over
  the chat; no strip. Coming back, the board is where you left it, scrolled to the card you
  left, and a thread you just started rings there.
- **New thread** opens the draft composer on the stage right away, the same from every way in:
  the board's New thread, the strip's +, the + on a swimlane's header (always shown, muted until hovered), **N**,
  upstream's new-thread shortcut (⌘N) and the command palette. The project is preselected: the
  swimlane's for its + (the group's member nearest the project on stage, like upstream's folder
  +), else the project of the thread or draft on stage, else the last one used, else the first;
  never an archived one (with nothing open, the palette asks). Upstream's project picker in the
  draft ("What should we build in …?") changes it before sending, text and all. Model, worktree
  and `t3.json` defaults are upstream's draft flow. New thread on the empty draft already open
  focuses its composer. Sending keeps you in the new thread; its card appears in the board beside
  it, scrolls into view and rings once.
- **New thread in…:** the board's New thread is a split button. The button opens a draft as above;
  its ▾ opens the palette's "New thread in…", which with the board on lists **New project** and
  **Add project** (folder, new or clone) above the projects. Both end in a draft in the new
  project. The draft's own picker lists "Add project" first.
- **Drafts:** an unsent draft with text (the ones upstream keeps for its sidebar rows) is a
  dashed card at the bottom of its project's _Needs you_ lane, below every request (newest draft
  first), titled with its first words (or "New thread"). Drafts count nowhere: not in lane or
  swimlane counts, the strip, the thread shortcuts, or a project's place among the swimlanes.
  It opens the draft on the stage; Discard (hover, or its menu) is upstream's, with Undo. Draft
  cards follow the project filter (the draft on stage stays), step aside while searching, and
  stay out of the thread shortcuts and the strip. Moving a draft into a project that has one
  keeps both.
- **The card on stage:** an Unread card you open stays in _Unread_ (without its dot) while it
  is on the stage, and moves to _Done_ when you leave it. A card in _Needs you_ that
  would move to _Unread_ or _Done_ likewise stays until you leave it. Every other move happens at
  once: prompting, retrying or answering the open thread moves its card to _Working_ as the agent
  starts or resumes, and an approval or question arriving on it puts its card in _Needs you_
  right away, and the counts include it.
- **Pages:** Pull requests, Issues and Workflows open on the stage beside the board, from every
  way in (the board's header and menu, the command palette, links in a thread); the close button
  and Esc go back to the board (a focused field lets go of the first Esc, an open issue panel
  closes first). Settings and Usage stay upstream's modal over the board and the stage, which keep
  their place and layout behind it. The window title follows the stage: on the board it is the
  app's name, not the last thread's.
- **Layout:** one **swimlane per project** (rows; projects with Needs-you cards first, then
  sidebar order; collapsible, remembered per device; hidden when empty, except the project of the
  draft on stage, so a project without threads shows where the draft lands), crossed with four
  **lanes** (columns): _Needs you_ → _Working_ → _Unread_ → _Done_.
  A project filter and a text filter sit in the header. Swimlanes don't move while you work: with
  the pointer over the board, focus on a card or a card menu open, rows keep their places (new
  ones go last) and sort once you are elsewhere, or when the board changes level, filter or
  search. Cards still change lanes at once.
- **Idle projects:** every open (not archived) project with nothing on the board is a thin row
  below the swimlanes: name, + and the project menu, in sidebar order, narrowed by the project
  filter and hidden while searching. The "No project" home is left out (the palette offers it).
- **Project menu:** the ⋯ beside a swimlane's + (and an idle row's) holds Archive project and
  Project settings. Archiving is upstream's (out of the pickers, threads and files kept) and shows
  a toast with Undo for eight seconds. An archived project keeps its swimlane while it has threads
  on the board, with an "Archived" tag and Unarchive project in its menu; without threads it is
  gone, and its settings unarchive it.
- **Project filter:** any number of projects, remembered per device. While it is on, a bar
  under the header names them, counts the threads that need you elsewhere and clears it in one
  click (the count is such a button too). Swimlanes, lane counts and the Snoozed and Settled menus follow it. The strip does
  not (it has no room to say something is left out), and the thread on stage keeps its card.
- **Lanes:** _Needs you_ holds approvals, questions, work the agent waits on that only you can
  finish (such as a sign-in), failed turns, usage limits and PRs with failing checks, oldest wait
  first. They stay there until handled: opening a failed or limited
  thread is not handling it; it leaves when it is retried or another turn starts, or when you
  settle or snooze it. _Working_ holds setting up, working, and waiting
  (on subagents or on background work the agent started, which it resumes from on its own),
  plus running threads whose environment lost its connection (Connecting, Reconnecting,
  Offline; no running clock). _Unread_ holds finished turns you have not opened since they finished; opening the
  thread moves it to _Done_, which holds the finished turns you have seen. Read state is the
  server's `lastVisitedAt` (the sidebar's green "Completed"), so it follows you across devices.
  Hover gives Unread cards "Mark read" and Done cards "Mark unread". Other lanes sort newest first. A merged or settled thread leaves the board but stays in the
  sidebar, and it comes back with Reopen (thread view, or Undo right after settling).
- **Snooze:** a snoozed thread leaves the board until it wakes, then returns to its lane on
  top with a "Woke" chip (cleared once you open it, or by "Mark read"). It wakes early if it
  starts waiting on you. Snooze sits on the card's hover controls; Undo right after snoozing,
  and "Wake now" in the thread view. Snoozed threads stay reachable in the board's _Snoozed_
  menu, which says when each wakes ("until 5:08 AM", "until Mon"); the _Settled_ menu says when
  each was settled ("2h ago").
- **Card:** status (icon, label, working time; "Finished" for a finished turn outside _Done_, grey
  "Done" in it) and time since last activity (left out while the working time runs, so a card
  shows one time); a failure as its first line without internal ids (the thread has the full
  text); the title; a grey
  line from thread state, only when it adds something (the running command or tool call, or the
  last assistant message of a finished turn); for Needs-you cards, the request itself with
  **quick actions** (Approve/Deny, answer options, Retry, switch model, Fix checks/Open PR);
  woke, queued, PR and diff chips; a pin on pinned threads. Project, branch and model stay off
  the card (the swimlane and the thread view carry them).
- **Click:** puts the thread on the stage (there is no peek). Hovering a card or a strip mark
  swaps its time for Snooze (clock, with the preset menu) and Settle, like the sidebar row; a
  card's menu (right-click, the context-menu key or Shift+F10, or "…") is upstream's thread
  menu: pin, snooze, settle, rename (in place on the card), mark unread ("Mark read" on an
  Unread card), copy path, archive, delete and the rest. Archive on a running thread says why it
  is off ("Stop the thread to archive"). Stop lives in the thread view. On a card awaiting
  approval the menu starts with "More approval options" (the other answers the ⋯ beside Decline
  and Approve holds). A narrow card drops that ⋯, so both labels read whole on one row.
- **Keyboard:** arrows move between cards on the board (up/down walk a lane across projects),
  Enter opens, Esc steps back a level, B toggles the board over the work while it is folded,
  N starts a new thread (only with focus on the board, the strip or nothing; never from inside
  the stage, so typing "no, …" on the transcript stays a letter). Letter shortcuts are ignored
  while typing and give way to any keybinding on the key. Upstream's next/previous thread and
  jump-to-thread shortcuts (⌘⇧] ⌘⇧[, ⌘1–9 on desktop, or the user's own bindings) walk the board
  you see in **attention order**: Needs you (oldest wait first), then Unread, Working and Done
  (newest first), each across projects; snoozed, settled, filtered-out and searched-out threads
  and collapsed swimlanes are skipped, and a held key does not repeat. From a draft, a page or
  the board, next starts at the top and previous at the bottom.
- **Live:** cards slide to their new lane once (short FLIP transition) and flash once.
  Nothing animates continuously.

## Open questions

1. **Signing and auto-update.** Installers are unsigned (macOS warns once, Windows SmartScreen
   warns) and never update themselves; macOS cannot auto-update an unsigned app. Revisit when
   there are users other than the developer.
2. **Settings still says "Sidebar".** The General section that orders and groups the board's
   swimlanes keeps upstream's name; renaming it costs merges for little.
3. **Undo is short.** Undo after settling, snoozing or discarding lasts upstream's five seconds.
   The timer is upstream's (`showThreadUndoNotice`), so a longer one means editing it.

## Remaining work (plan, 2026-11-28)

Tracked in the epic issue on cogwal/threadboard ("Threadboard 1.0"). In order:

1. **Stage model** (phase 3c), in three steps: (a) the stage beside the board and the compact
   board replacing the rail; (b) the strip, the board flyout, focus and Esc levels with the
   right panel; (c) the new-thread flow, pages on the stage, read state while open, narrow
   windows.
2. ~~Board gaps: project filter in the header; "Woke" chip; "Queued" chip; card menu
   (rename, pin, archive, delete, copy path); collapsed swimlanes remembered between visits;
   settled threads beyond the latest ten reachable from the Settled menu.~~ Done 2026-11-29.
3. Distribution (phase 5): no T3 branding left in what ships; installers for macOS (arm64 and
   x64), Windows and Linux on every release; a README for Threadboard.
4. Upstream: instructions and a check that keep merging upstream cheap.

Quality gaps: browser tests for the board and the stage; a check of the Electron app (macOS
window buttons vs the board header); a remote environment.

## Phases

| #   | Phase               | Output                                                                                  | Status         |
| --- | ------------------- | --------------------------------------------------------------------------------------- | -------------- |
| 0   | Vision and setup    | This doc, the fork, the T3 project                                                      | done           |
| 1   | UX prototype        | Clickable mock with fake threads: lanes, card anatomy, click and Ctrl-click flow        | done           |
| 2   | Data spike          | Map lanes, cards and the peek to real thread state in client-runtime                    | done           |
| 3   | Build               | Board behind a Labs toggle, in small steps (shell → lanes → cards → peek → live polish) | steps 1–4 done |
| 3b  | Board as home       | Board is the home page; folds into a rail beside the thread; no peek                    | done           |
| 3c  | Stage model         | Board, stage and tools share one surface; the rail retires                              | done           |
| 4   | Upstream (optional) | Ideas discussion upstream with a demo                                                   | -              |
| 5   | Distribution        | Threadboard name and mark everywhere; installers for macOS, Windows, Linux; README      | done (1.0)     |

## Data map (phase 2)

Every thread's shell (`EnvironmentThreadShell`, `packages/client-runtime/src/state/models.ts`;
wire type `OrchestrationV2ThreadShell` in `packages/contracts/src/orchestrationV2.ts`) is
already on the client for the sidebar, per environment. The board reads the same shells, so
lanes and most of the card cost no new subscriptions.

| Board needs                                                           | Source today                                                                                                                                                                                                                                                                               | Gap                                                                                               |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Lane: approval, question, failed, limited, working, waiting, finished | `resolveSidebarThreadStatus` (`apps/web/src/components/Sidebar.logic.ts`; not the row status, which reads a seen failure as done) over shell flags: `hasPendingApprovals`, `hasPendingUserInput`, `source.pendingRuntimeRequest.kind`, `runtime` (`status`, `lastErrorClass`), `latestRun` | None. Lives in `apps/web`, fine for a web-only board.                                             |
| Off the board: settled, snoozed, woke                                 | `settledOverride`, `snoozedUntil`; `effectiveSnoozed`, `threadWokeAt`, `canSnooze` in `client-runtime/src/state/threadSettled.ts`; commands in `threadCommands.ts`                                                                                                                         | The web visit tracker misses timer wakes, so the board records them (`useStageWakeSeen`).         |
| PR chip, failing checks → _Needs you_                                 | `pullRequests[].snapshot`: `state`, `checksState` (`passing`/`failing`/`pending`), `title`, `additions`/`deletions`; `resolveThreadCurrentPullRequestLink`                                                                                                                                 | No "x of n" check count. Failing check names only in `watch.failedChecks` when the PR is watched. |
| Grey line                                                             | Not available: the server sends `latestVisibleMessage: null` in every shell on purpose (message bodies stay in thread detail so shell hydration does not grow with transcripts)                                                                                                            | Not shown on cards (decided).                                                                     |
| Request content (approval command, question and options)              | `environmentThreadDetails.pendingRequestsAtom(ref)`, which subscribes to that thread's detail; upstream already uses it for waiting child threads                                                                                                                                          | Read only by Needs-you cards.                                                                     |
| Failure and usage limit text                                          | `runtime.lastError`, `lastErrorClass`, `usageLimitResetAt`, `limitRecovery`                                                                                                                                                                                                                | None.                                                                                             |
| Diff chip                                                             | PR snapshot `additions`/`deletions` when a PR exists                                                                                                                                                                                                                                       | No per-turn diff stats in the shell (the sidebar's `latestRunDiff` is a stub returning null).     |
| Times: last activity, working duration, waiting since                 | `updatedAt`; `runtime.activityStartedAt` / `latestRun.startedAt`; `pendingRuntimeRequest.createdAt`                                                                                                                                                                                        | None.                                                                                             |
| Queued follow-up                                                      | `latestRun.status === "queued"` while `runtime.status` is live (`hasQueuedFollowUp`); `hasQueuedTurnStart` is the snooze gate, true while setting up and only briefly after a send                                                                                                         | A flag, not a count.                                                                              |
| Started by a scheduled task                                           | Not checked yet (`lineage`, `linkOrigin`, `workflowRun` are candidates)                                                                                                                                                                                                                    | Drop the chip for v1 unless one of these says it.                                                 |
| (Former peek) summary, files, activity                                | Thread detail (`createEnvironmentThreadDetailAtoms`, `threadDetail.ts`), checkpoints (`threadCheckpoints.ts`)                                                                                                                                                                              | Not needed since the peek is gone.                                                                |

**Performance rule:** the board subscribes to nothing per card beyond the shells it already
has. Thread detail is read only by approval and question cards in or near the visible part of the
board (none while it is hidden); a card that leaves it keeps what it showed. No per-card PR status
queries: the shell's PR snapshot is enough. A thread's change re-renders its own card only, so
card objects and the callbacks handed to cards stay the same until what they show changes.

## Decision log

Add new entries at the bottom: date, decision, reason.

- **2026-11-24** Build in a fork (`cogwal/t3code`), and maybe propose it upstream later.
  Reason: upstream closed earlier board PRs (#9046, #3135), so building first and
  proposing with a demo has the best odds.
- **2026-11-24** Build on upstream `main`, not on the redesign stack (#28839–#28845).
  Reason: that stack is unmerged, marked DO NOT MERGE, and changes daily. Keep the board
  self-contained.
- **2026-11-24** Keep project context in this file plus a pointer at the top of
  `AGENTS.md`, under the fork-only `fork/` folder.
- **2026-11-24** Prototype the UX with fake data before changing app code.
- **2026-11-25** The board is a page next to the sidebar, like Pull requests, not an overlay.
  Reason: the thread list stays in reach, so new threads start the usual way from the sidebar.
- **2026-11-25** No _Done_ lane; merged or settled threads leave the board (sidebar keeps them,
  Reopen brings them back). Reason: the lane added nothing and cost horizontal space.
- **2026-11-25** Swimlanes per project crossed with the lanes. Reason: groups related threads.
- **2026-11-25** Failed turns and PRs with failing checks go in _Needs you_.
- **2026-11-25** Needs-you cards get quick actions; deeper triage stays in the peek.
- **2026-11-25** Leaner cards: waiting cards drop the grey line (the status and the request say
  enough); project, branch and model leave the card.
- **2026-11-25** The peek is a side panel with the popover's floating look.
- **2026-11-25** Sorting: _Needs you_ oldest wait first, other lanes newest first.
- **2026-11-25** The peek moves to the left of the lanes; it keeps pushing them aside for now.
- **2026-11-25** Entry point: the board icon in the sidebar footer.
- **2026-11-25** The grey line comes from thread state; no LLM summary.
- **2026-11-25** The third lane is called _Done_, matching the sidebar's word for a finished turn.
- **2026-11-25** Trying a full-screen board with its own New thread buttons, after seeing the
  beside-the-sidebar page. Reason: start threads without leaving the board.
- **2026-11-25** Keep the full-screen board. New thread and search move to the top left, where
  the main page has them; the per-swimlane New thread buttons go (not useful).
- **2026-11-25** The peek keeps pushing the lanes aside (no floating variant).
- **2026-11-25** Swimlanes with Needs-you cards move to the top; the rest keep sidebar order.
- **2026-11-25** Snoozed threads leave the board until they wake, then return with "Woke".
  Reason: snooze means "not now", same as upstream's sidebar shelf.
- **2026-11-25** No LLM summaries; thread state is enough.
- **2026-11-25** The board will not move into upstream's pane system.
- **2026-11-25** Mobile is out of scope for now.
- **2026-11-25** Phase 1 is done; the prototype is the reference for the build.
- **2026-11-25** Prototype merged into the fork's `main`; the build happens on
  `fork/thread-board`.
- **2026-11-25** Correction to the data map: the shell carries no message text, so the grey line
  is not free; it is left out until decided (open question 1).
- **2026-11-25** No grey line on cards. Reason: the shell carries no message text, and cards
  stay lean; the peek shows the latest exchange instead.
- **2026-11-25** Quick actions on Needs-you cards: approve or decline (with the provider's other
  options in a menu) and one-click answers for a single single-choice question; anything richer
  opens the thread. Upstream has no single "retry", "switch model" or "fix checks" action that
  works without the thread, so failed and limited cards show the error or reset time, and
  failing-checks cards offer "Open pull request". Follow-ups for those go through the peek.
- **2026-11-25** For now the board's New thread button opens the usual "New thread in…" project
  picker, which then opens the regular new-thread composer (leaving the board). Reason: a
  new thread's defaults (model, permissions, worktree, `t3.json`) live in that flow; starting
  one from the board without leaving it needs a server RPC or a copy of that logic.
- **2026-11-25** No keyboard shortcut to open the board yet: keybinding commands live in the
  contracts and the keybinding settings, a bigger upstream touch than the palette entry.
- **2026-11-25** Data choices: request text comes from thread detail fetched only for Needs-you
  cards (server preview only if that proves costly); checks show running/failing without
  counts, failing names only when the PR is watched; the diff chip shows only with a PR (file
  list in the peek); the grey line uses the latest visible message, also while running.

- **2026-11-27** The board becomes the main overview: T3 Code opens on it (`/`), and opening
  or starting a thread folds it into a rail beside the thread instead of hiding it. Supersedes
  the full-screen-with-hidden-sidebar entry and the "New thread leaves the board" entry.
- **2026-11-27** The rail replaces upstream's thread list in the sidebar while the board is on.
  Reason: one navigation model instead of two; upstream's `Sidebar` is left untouched, so
  merges stay cheap, at the cost of the rail not getting new sidebar features for free.
- **2026-11-27** The peek is gone. Reason: once opening a thread keeps the board in view, the
  peek duplicated the thread view. Settle, snooze and stop moved to a card menu.
- **2026-11-27** The sidebar footer's pages (Settings, Pull requests, Issues, Usage) stay in
  the rail's footer, and sit in the board header when the board fills the window.
- **2026-11-27** Implemented directly in the app, without a prototype round.

- **2026-11-27** Sending a new thread returns to the board (its card highlighted once), so
  starting work never strands you in the rail. Reason: after the first round the developer kept
  "working in the rail" and lost the board.
- **2026-11-27** The full board gets Back-to-thread and Snoozed/Settled menus in its header, and
  the rail auto-opens the section holding the thread on screen. Reason: switching between board
  and thread, and reaching a settled thread from the board, were not discoverable.
- **2026-11-27** Settings and Usage opened from the board show over the board, not over the rail.

- **2026-11-27** Snooze and Settle show on hover in the card itself, like the sidebar row, instead
  of under a "…" menu. Stop leaves the card (the thread view has it).

- **2026-11-27** Direction reads board-first: the rail's button is "← Board" (going home) and the
  board's way into the last thread is a forward "Resume" chip, not a back button. Search and the
  Snoozed/Settled menus move to the right of the board header. Reason: the old arrows made the
  board feel like the secondary page.

- **2026-11-27** The way home to the board is an icon beside the sidebar toggle, not a button
  inside the rail. Reason: it disappeared with a collapsed sidebar.
- **2026-11-27** The app is called **Threadboard** (domain `threadboard.dev` is free).
  "Switchboard" was dropped: at least four coding-agent tools already use it. Only what users
  see changes: display name, window titles, the desktop app ID (`dev.threadboard.app`), and
  an "unofficial fork of T3 Code" notice in the About panel and README. An installed build
  runs beside the official app with its own data (`~/.threadboard`, its own Electron
  profile). Package names, the `t3` CLI, wire contracts and dev data folders stay as
  upstream has them. Reason: keeps upstream merges cheap (principle 6). Still on T3 naming:
  the `t3code://` scheme (also the desktop page origin that servers allow, so renaming it
  touches server CORS and remote connections).
- **2026-11-27** Threadboard ships without T3 Connect; remote access is local network or
  Tailscale only. Done by leaving the Clerk and relay config out of builds (`fork-nightly.yml`
  no longer copies it from `.env.example`). Upstream hides every Connect entry point when
  that config is missing, so no Connect code is deleted. Reason: Connect is T3's hosted
  service, tied to their accounts and branding; deleting the code would conflict on every
  upstream merge. Don't put the `T3CODE_CLERK_*` / `T3CODE_RELAY_URL` values in a local
  `.env`, or local builds get Connect back.
- **2026-11-27** Empty lanes stay short, with a placeholder ("Nothing waiting"), while lanes with
  cards still reach the bottom. Reason: full-height dashed boxes made the calm state look broken.

- **2026-11-28** A fourth lane, _Unread_, between _Working_ and _Done_: a finished turn stays
  there until you open the thread (or Mark read), and Mark unread sends it back. Reason: a
  thread that finished without needing you went straight to _Done_ before you had read it. The
  column's width is fine now that the peek is gone.
- **2026-11-28** Threads with no visit mark at all read as read, like upstream. That only
  covers imported history: the server sets the first mark when a thread's first turn is sent,
  so threads started by an agent, a delegate or a schedule still land in _Unread_.
- **2026-11-28** The fork uses its own mark (three lane bars) instead of T3 branding on every
  surface: app icons (dev, nightly, prod), web favicons, Android and iOS assets, the widget,
  DMG art and the in-app glyph. Reason: upstream's TRADEMARK.md asks forks to use their own
  branding. Sources: `assets/*/app-icon.icon`, also in the threadboard.dev repo under `brand/`.

- **2026-11-28** The developer handed the overnight build to an agent acting as product
  owner, with the instruction to decide as it goes. Its decisions below are marked (PO); the
  developer can overturn any of them.
- **2026-11-28** (PO) **Stage model.** The board stays on screen: a thread, draft or page opens
  on a stage beside it, tools open beside the thread, and the board folds to a strip only when
  tools need the room (four levels, Esc steps back). The compact board replaces the rail.
  Supersedes the 2026-11-27 entries on the rail and on "sending returns to the board". Reason:
  the developer found the board "hidden" because all real work happened in the rail layout;
  the developer approved the prototype (`prototype/stage.html`) as "really good".
- **2026-11-28** (PO) Tools stay upstream's per-thread right panel; only its container changes.
  Reason: merge cost, and "a thread has its workspace" is already how upstream behaves.
- **2026-11-28** (PO) New thread opens the composer at once with the project preselected and a
  picker inside it; sending stays in the thread. Reason: the board is visible beside it, so
  there is nothing to return to.
- **2026-11-28** (PO) An Unread card you open moves to Done when you leave it, not when you open
  it. Reason: with the board beside the thread, the card would jump lanes under your eyes.
- **2026-11-28** (PO) The repo is renamed **cogwal/threadboard** and issues are enabled; work is
  tracked in an epic issue there. One word, "Threadboard", is the product name everywhere,
  including the logo lockup; "the board" is the feature.
- **2026-11-28** (PO) Nothing goes to T3. No analytics key or host ships, so no usage data or
  agent feedback is delivered, and the notices about it are hidden. Agent feedback is off. Triage
  reads and files on cogwal/threadboard, still only after the user's yes, and suggests the
  installed `t3`, never `npx t3`. Servers started over SSH run with telemetry off. Security
  reports and issue templates point at the fork. Reason: this is an unofficial fork, and T3
  should get neither its users' data nor reports about it. Done with empty defaults and small
  branches, not deleted code ([UPSTREAM-SYNC.md](../UPSTREAM-SYNC.md#privacy-and-reporting)).
- **2026-11-28** (PO) Releases ship installers for macOS (arm64 and x64), Windows (x64) and
  Linux (x64 AppImage and deb), still unsigned and without auto-update (open question 1).
- **2026-11-28** (PO) Every web and desktop surface says Threadboard. Upstream copy keeps
  "T3 Code" in source and catalogs; the name is swapped where strings render
  (`apps/web/src/i18n/forkBrand.ts`, which Vite substitutes for `gt-react`, and the desktop
  `m()`), branding only the message template, never a variable's value. Reason: about 150
  strings in 11 catalogs would conflict on every upstream merge, and new upstream copy follows
  on its own. Links for help, downloads and release notes point at cogwal/threadboard. Kept as
  upstream has them: T3 Connect and T3 Chat copy (hidden without Connect config), "the T3 team"
  in the agent-feedback copy (feedback is off in fork builds), "T3 home" and `T3CODE_HOME`, the
  `t3` CLI, `t3_thread_*` tool labels, and hard-coded English errors in rare desktop paths.
- **2026-11-29** (PO) Threadboard gets its own OS install identity so it installs and uninstalls
  beside T3 Code: package and executable `threadboard` (Windows folder, deb/rpm), Linux desktop
  entry and WM class `dev.threadboard.Threadboard`, AppStream id `dev.threadboard.app`. Overturns
  the 2026-11-27 note that kept Linux desktop-entry IDs on T3: they collided with upstream's
  packages. The `t3code://` scheme stays shared; with both apps installed, links open in
  whichever registered last.

- **2026-11-29** (PO) Esc from a freshly opened thread goes straight back: an empty field doesn't
  take the first Esc, a field with text does. Esc-to-board works only from threads and drafts.
  Reason: the UX review found Esc never worked, because opening a thread focuses the composer.
- **2026-11-29** (PO) Beside the stage, _Needs you_ stays open whenever it has cards; lanes are at
  least 200px, so two fit at 1440px. Reason: the UX review found the narrowed board hid exactly
  the lane it exists for.
- **2026-11-29** (PO) "Read state while open" moved into S1, generalised: the card on stage keeps
  its lane until you leave it. Reason: pinning the open card's lane made whole columns swap.
- **2026-11-29** (PO) Until S2 adds the strip, the board hides while the thread's right panel is
  open, so the chat is never squeezed below upstream's minimum width.
- **2026-11-29** (PO) The app keeps the name **Threadboard (Beta)**. Reason: renaming the product
  moves the Electron profile of existing installs, and it is a beta. Replaced 2026-11-30.
- **2026-11-29** (PO) Threadboard turns the board on by default; the Labs toggle turns it off. The
  release launch test opens threads through the board. Reason: the board is the product.
- **2026-11-29** (PO) Threadboard never downloads or installs official T3 Code for the user
  (`t3 update`, server self-update, service install, SSH host setup). Reason: the fork
  publishes no CLI, and those flows would silently swap a Threadboard server for T3's. A
  release source the user configures still works, as does anything already on the machine
  ([how](../UPSTREAM-SYNC.md#cli-releases-and-downloads)).
- **2026-11-29** (S2) ⤢ (thread focus) sits in the fork's stage controls beside the close button,
  not in `ChatHeader.tsx`, and only on threads and drafts with the right panel closed. It lasts
  across thread switches from the strip and ends on the board or a page. Reason: no upstream
  touch, and at levels 3 and 4 the board is folded already.
- **2026-11-29** (S2) Esc closes the right panel and restores a maximized tool first; upstream has
  no Esc for either, so nothing is handled twice. It closes through upstream's own panel toggle,
  so a browser or device view floats into the mini player as the user set it (PO). The terminal
  and the browser page keep their Esc; the rest of the panel does not.
- **2026-11-29** (S2) B works only on threads and drafts while the board is folded (strip, or a
  narrow window, where the flyout takes the whole width); at level 2 the board is already in
  view. It is read by its key on any layout, Shift+B is left alone, and it gives way to fields,
  any keybinding on the key and the right panel's launcher letters. The flyout is the same board
  instance (no second subscription), a modal over an inert stage, 70% of the window up to 720px.
- **2026-11-29** (S2) While the thread's right panel is open (or maximized), the board folds to the
  strip instead of hiding (S1's stopgap). The strip renders from the board, so both show the same
  lanes. Its lane counts open the flyout too; its marks clip on a short window, New thread stays
  at the bottom.
- **2026-11-29** (PO) No strip whenever upstream shows the right panel as a sheet (900–980px):
  the sheet's backdrop covers it and a click only closes the sheet. The flyout then takes the
  whole width, as on a narrow window.
- **2026-11-29** (PO) The open thread always has a strip mark, in any lane; marks that do not
  fit (seven at most, or fewer on a short window) leave their place to a "+N" that opens the
  board. Reason: the cap hid the thread on stage.
- **2026-11-29** (PO) Switching threads from the strip or the flyout keeps the board folded: a
  thread without its tools open goes into thread focus instead of level 2.
- **2026-11-29** (PO) Strip marks show status by colour, a divider separates Needs you from
  Unread, the open mark has a background, and the Needs-you count lives only in the board
  icon's badge. B stays the board key; the "(B)" hint shows only while B reaches the board.
  A draft's Resume chip names its project.
- **2026-11-29** (PO) Settings and Usage stay upstream's modal over the board and the stage;
  Pull requests, Issues and Workflows open on the stage. Reason: rebuilding Settings and Usage as
  stage pages costs too much upstream churn. Supersedes "pages open on the stage" for those two.
- **2026-11-29** (S3) New thread opens a draft at once from every way in, the full board too: no
  "New thread in…" step and no Shift-click picker. Reason: the UX review sent a message into the
  wrong project because level 1 asked and level 2 did not. The project is changed inside the
  draft with upstream's own picker, so `ChatComposer.tsx` and `ChatView.tsx` stay untouched.
  Upstream's ⌘N (`chat.new`) does the same while the board is on (a fork scope that wins over
  upstream's, no upstream edit); with every project archived, the palette's picker still opens.
- **2026-11-29** (S3) N follows B's rules: by its key on any layout, no modifiers, not while
  typing (a freshly opened thread focuses its composer, so N there is a letter until you click
  away or press Esc), and it gives way to any keybinding on N, the right panel's launcher
  letters, the palette, popups, Settings and Usage.
- **2026-11-29** (S3) With the board on, upstream's next/previous/jump-to-thread commands (and
  the user's bindings for them) walk the board in attention order: Needs you, Unread, Working,
  Done. Unread comes before Working, unlike the lanes, because a finished turn wants you and a
  running one does not. Reason: the commands lived in the sidebar, so they did nothing with the
  board on.
- **2026-11-29** (S3) Esc from Issues and Workflows goes back to the board, after a focused field
  lets go. Overturns "pages keep their own Esc" for those two; Settings and Usage keep theirs.
  Reason: Esc and the back arrow must work from pages on a narrow window, and one rule at every
  width is less surprising.
- **2026-11-30** (PO) With the board on, Esc on Pull requests also goes back to the board, not
  back in history as upstream's does. Done by a board scope that consumes the key, so
  `AppSidebarLayout.tsx` stays untouched. On every page a focused field takes the first Esc,
  empty or not, and an open issue panel closes before the page does.
- **2026-11-30** (PO) Unsent drafts show on the board as dashed cards in _Working_ (see
  "Drafts"); clicking one opens it on the stage; Discard is upstream's. The strip has no draft
  marks.
- **2026-11-30** (PO) N starts a thread only with focus on the board, the strip or nothing, never
  from inside the stage. The thread shortcuts walk the visible board (the filter, the search and
  collapsed swimlanes leave threads out); "previous" not returning to an Unread thread you just
  left (now in _Done_) is accepted.
- **2026-11-29** (PO) Board cards don't follow upstream's customizable sidebar thread rows (new
  in the 2026-11-29 sync). Reason: the card has its own anatomy (see "Card"), and mirroring
  sidebar row settings would couple the board to fast-moving upstream code.

- **2026-11-29** (gaps) The project filter narrows swimlanes, lane counts and the Snoozed and
  Settled menus, but not the strip: the strip keeps what needs you in sight and has no room to
  show a filter or clear it. A bar under the header names the filtered projects, counts the
  threads that need you elsewhere and clears in one click; the thread on stage keeps its card.
  Archived projects are not choices, and a choice whose projects are all gone shows everything.
- **2026-11-29** (gaps) The card menu is upstream's thread menu, not a shorter board one, so
  its actions, confirmations and permissions stay upstream's; the one addition is "Mark read"
  in place of "Mark unread" on an Unread card. Rename edits the card's title in place.
- **2026-11-29** (gaps) Pinned cards show a pin and keep their place: pinning orders upstream's
  sidebar, while lanes sort by state. Reason: every action needs a visible result.
- **2026-11-29** (gaps) The board records a wake as seen when its thread is on stage. Upstream's
  web only dismisses "Woke" from the thread view; the board's rule is "cleared once you open it".
- **2026-11-29** (gaps) "Queued" reads the queued run the shell presents as latest, not
  `hasQueuedTurnStart`, which also covers setup and forgets a send after two minutes.
- **2026-11-29** (gaps) Older settled threads load into the Settled menu itself ("Show more",
  25 at a time, like the sidebar's shelf). No settled page: upstream has none to link to.
- **2026-11-30** (perf) Checked with 423 threads in 10 projects (324 cards, 41 in Needs you,
  126 in the longest lane). Needs-you cards read thread detail only near the visible part of the
  board: with 28 approval and question cards a fresh device went from 28 subscriptions to 6, at
  the cost of a request sometimes arriving as you jump or fling to it. Lanes are not virtualized:
  scrolling holds 60 fps, and reopening or closing a thread takes under 90 ms on the test Mac.

- **2026-11-30** (PO) A failure, a usage limit and failing checks stay in _Needs you_ until the
  thread is retried or another turn starts, or it is settled or snoozed. Opening is not handling.
  The red status stays. Reason: the final UX review found that opening a failed thread moved it
  to _Done_ (the sidebar's row status reads a seen failure as done).
- **2026-11-30** (PO) The card on stage keeps its lane only when it would move out of _Needs you_
  or _Unread_; a move into _Needs you_ always happens and is counted. Narrows the 2026-11-29 rule
  that the card keeps its lane whatever happens. Reason: the review found an approval card
  sitting in _Working_. Following the rule, a card that moved into _Needs you_ on stage, or one
  you retry from there, stays until you leave.
- **2026-11-30** (PO) Final polish for 1.0: Labs hides "Guest links" without T3 Connect; below
  1024px the full board takes the compact header; Settings and Usage leave the board's layout
  alone; the Snoozed and Settled menus show times; a disabled Archive says why; failed cards show
  one readable line; working cards show one time; "N need you elsewhere" clears the filter; the
  window title follows the stage; swimlanes hold still while you work; an empty board with no
  usable project offers "Add project". Renaming upstream's Settings "Sidebar" section is not done
  (open question 2).
- **2026-11-30** Undo notices keep upstream's five seconds, although about eight were wanted
  if the board owned the timer. It does not: `showThreadUndoNotice` does, for the sidebar too
  (open question 3).
- **2026-11-30** (PO) A narrow card drops the approval row's ⋯, so Decline and Approve are never
  cut off; its options are in the card menu, and a wide card keeps the ⋯. Reason: at 1440px beside
  the stage, and in the flyout, the buttons read "Decl…" and "Appr…".

- **2026-11-30** (PO) **Threadboard 1.0** is cut as `threadboard-v1.0.0` from main: the stage
  model (S1–S3), the board gaps, the 1.0 polish and performance rounds, branding, privacy (no data
  to T3, no official downloads) and installers for every platform. Follow-ups are issues #18–#22
  on cogwal/threadboard; the most important is checking the desktop title-bar controls by hand on
  a Mac (#18), which no agent could drive.
- **2026-11-30** (PO) Both macOS installers build on `macos-15-intel`, arm64 cross-compiled, so
  the Apple Silicon app ships without the prebuilt compile cache (slower first start). The arm64
  launch check blocks a release only when it fails; when GitHub provides no runner, the release
  publishes and its notes say arm64 was not launch-tested
  ([how](../RELEASING.md#when-there-is-no-apple-silicon-runner)). Reason: GitHub's Apple Silicon
  runners were repeatedly unavailable and 1.0.0 took four attempts.
- **2026-11-30** (PO) The swimlane's + is always visible (muted until the header is hovered or
  focused), and the draft's project name keeps a dotted underline. "What should we build in …?"
  stays one sentence whenever it fits the stage, not only in windows 1024px and wider. Reason: hidden
  until hover, both were a guessing game; upstream's redesign had dropped the picker's underline,
  and its narrow layout split the sentence even when the stage had room for it.
- **2026-11-30** (PO) The app is named **Threadboard**, without "(Beta)", in the app, window
  and tab titles and the installers; Nightly and Dev keep their labels. Replaces the
  2026-11-29 naming decision: the installed profile and the macOS keychain entry are both
  named `threadboard`, so the rename moves neither. The stage label stays `Beta` internally, so
  upstream's contract is untouched.
- **2026-11-30** Starting a thread in a new project: New thread becomes a split button whose ▾
  opens the palette's "New thread in…", with New project and Add project on top (⌘K's list too,
  with the board on); the draft picker lists Add project first. Setup stays in the palette's own
  steps, not a new window. Reason: the board had no visible way to add a project; a chevron the
  user opens on purpose does not bring back the "New thread in…" step dropped on 2026-11-29.
- **2026-11-30** The draft on stage keeps its project's swimlane even when the project has no
  threads. Reason: otherwise a draft in a new project has no place on the board.
- **2026-11-30** Drafts move from _Working_ to the bottom of _Needs you_, and count nowhere.
  Supersedes the 2026-11-30 (PO) entry that put them in _Working_. Reason: nothing runs for a
  draft, it waits on you; below the requests and out of the counts, an old draft never outranks
  a blocked agent or inflates "needs you".
- **2026-11-30** Open projects with nothing on the board show as thin rows below the swimlanes,
  and each swimlane gets a project menu with Archive (Undo) or Unarchive and Project settings.
  Reason: a new or quiet project needs a place to start from, and with every open project on the
  board, archiving is how one leaves it. Full empty swimlanes were rejected: four empty lanes per
  quiet project would bury the work.
- **2026-11-30** (PO) The edge between the board and the stage drags to resize the board (arrow
  keys too); lanes fold and unfold as it moves. The width is kept per device until a double-click
  on the edge returns to the 40% share. Reason: a draft or thread beside the board could only get
  more room by folding the board away (#27).
- **2026-12-11** (PO) The card on stage moves from _Needs you_ or _Unread_ to _Working_ as soon
  as the agent starts or resumes (a prompt, a retry, an answered request); only moves to _Unread_
  or _Done_ wait until you leave. Supersedes the 2026-11-30 rule that it stays in those lanes,
  also when you retry from there. Reason: in use it was odd to see a thread in _Needs you_ or
  _Unread_ while its agent worked.

## Prior art (upstream, all closed)

- #9046: board view of simultaneous live chats; maintainers declined it "in its current
  form".
- #3135 / #3032: Workflow Boards, kanban lanes that drive agents.
- #7091: flexible live session board (beejsbj's fork).
- #3170: `/dashboard` issues view joining PRs with worktrees and threads.

Read these before designing something they already tried.

## Fork workflow

- Remotes: `origin` = cogwal/threadboard (renamed from cogwal/t3code on 2026-11-28; push here); `upstream` = pingdotgg/t3code (fetch
  only, push disabled).
- Pull upstream changes often (upstream moves many times a day): merge `upstream/main` on a
  `sync/upstream-<date>` branch and open a PR here, following
  [UPSTREAM-SYNC.md](../UPSTREAM-SYNC.md).
- Board work: feature branches off `main`, merged into the fork's `main`.
- Upstreaming later: branch from `upstream/main` and cherry-pick the board commits,
  leaving out `fork/` and the pointer block in `AGENTS.md`.
