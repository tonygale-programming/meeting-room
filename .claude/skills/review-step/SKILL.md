---
name: review-step
description: Independently review a frontend implementation step, reproduce defects and report prioritized findings without changing the project.
argument-hint: '[step number | full | focus area]'
disable-model-invocation: true
context: fork
agent: general-purpose
background: false
disallowed-tools: Edit, Write, NotebookEdit
---

Review the implementation as a senior frontend engineer evaluating this take-home test-task. Work independently. Answer in English. Stop after the report.

Requested scope or focus: $ARGUMENTS

## Establish scope

- Read the entire test-task in `.local/test-task.pdf` if present, plus `CLAUDE.md`, `PLAN.md` and the relevant package scripts. If a source is missing or unreadable, say so and continue with the available evidence.
- Separate employer requirements, project decisions and assumptions. Use the brief for acceptance criteria. Report contradictions that affect the user.
- With no argument, review the current changes. With a step number, use the plan to find that step's implementation even if it is already committed. With a focus area, follow the relevant flow. With `full`, review the whole implementation against the brief and check deliverables.
- Inspect `git status --short --untracked-files=all`, `git diff` and `git diff --cached` when Git is available. Read relevant untracked files too. If the tree is clean, use the latest completed step. If Git is unavailable, inspect the files directly. Trace affected callers, domain rules, API handlers and tests.
- Keep future steps out of the findings unless the current work blocks them. Prioritize user-visible failures and data loss. Respect the time budget.

## Protect the workspace

- The user owns Git. Use read-only Git commands only. Do not edit the project, update the plan, stage, commit, create worktrees, install dependencies, deploy or apply fixes.
- Inspect scripts before running them. Run `npm run check` if available and feasible. Use a disposable copy for builds, generated files and extra probes. Include current untracked source files. Keep secrets, Git metadata and private user data out of temporary copies.
- Use only a verified local test server with mock data and an isolated browser context. Reuse an existing project server when suitable. Otherwise start one in the copy on loopback. Stop only processes you started. Never remove locks, bypass them or kill another process.
- If a check is blocked, record the reason, then continue with other checks. Never claim browser coverage from jsdom or source inspection.

## Try to disprove the implementation

First derive a few concrete expected outcomes from the requirements. Predict what should happen before reading test assertions. Pick the most relevant probes below. Seek at least one counterexample missing from the current tests. Do not invent findings.

- Compare independent paths in both directions. Can the UI express each bookable gap? Is every offered range actually valid? Account for the edited booking's own ID. Test touching intervals, duration limits, off-grid boundaries, ongoing and past meetings.
- Check time transitions in an already open tab. Compare the rendered options, client validation and API immediately before, exactly at and just after a boundary. Include elapsed seconds, tab return and a date change where relevant.
- Exercise invalid requests and stale state. Compare stored data before and after failures, including simulated conflicts. Check malformed response and storage values. Distinguish an intentional competing booking from an unintended write.
- For UI changes, use a real browser when available. Start with a normal user journey. Type dates digit by digit, clear and re-enter values, use Tab, arrows, Enter and Escape. Check calendar boundaries and inspect the console and rendered DOM. Verify the app remains usable.
- Try rapid navigation, late responses, cancelled requests, offline navigation to an uncached date, recovery and failed background refreshes. Check actual request counts and visible feedback. Compare test configuration with production defaults.
- When the form exists, check create, edit, delete, duplicate submission, permission changes and a 409 followed by a refetch. Track the exact draft through resizing, selecting another slot and retrying. Check list refresh, focus and error announcements.
- Check empty and fully booked days separately, including days with existing bookings but no remaining availability. Compare desktop, 375px and both sides of the layout breakpoint. Inspect wrapping, sticky header height, overflow, long titles, accessible names and keyboard focus.
- Prefer small deterministic reproductions. When useful, run randomized cases with a fixed seed and reduce a failure to the smallest reliable example. Avoid spending the time budget chasing cosmetic details.

## Report

Lead with the most important findings. Group related symptoms by root cause. For each finding give severity, file and line, user impact, a short reproduction, expected versus actual behavior, the smallest reasonable fix and a regression check. Label evidence as reproduced or code inspection. Keep unverified hypotheses separate.

End with checks actually run, relevant gaps and a recommendation on whether to proceed. If no meaningful issues were found, say so. Aim for under 400 words for a single step. Leave all fixes to the user and the implementation session.
