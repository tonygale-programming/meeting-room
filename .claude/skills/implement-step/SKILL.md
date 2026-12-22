---
name: implement-step
description: Implement and verify one step from the meeting-room booking plan, then stop for review.
argument-hint: '<step-number> [optional focus]'
disable-model-invocation: true
---

Apply this workflow once, to this request only. Work in English.

> $ARGUMENTS

## Establish scope

- Read `PLAN.md` and all pages of `.local/test-task.pdf`. If the PDF is unavailable, say so and rely on the documented requirements.
- Match the first argument to an exact step number in the plan, and treat the rest as guidance. If the number is missing or ambiguous, ask. If the step is already done, report its status and stop, unless the user asked for a follow-up.
- Separate the employer's requirements from project decisions. Before editing, discuss any UI design, stack or requirement decision that `PLAN.md` and `CLAUDE.md` don't already settle.
- Inspect the relevant code, tests and working tree, including untracked files. If the tree holds changes that don't belong to this step, list them and ask before editing.

## Implement

- State the intended outcome and how you will verify it, then proceed.
- Make the smallest complete change that follows the agreed design and existing patterns. Leave unrelated cleanup and deferred items for their planned steps.
- Check existing coverage, then add focused tests for new behaviour and realistic failures. For a bug fix, reproduce it first when feasible, and confirm the new test fails without the fix.
- Keep discussion and documentation steps within their scope. Get explicit permission before publishing or deploying anything.

## Verify and hand off

- For UI changes, exercise the main flow and one likely failure in headless Chrome, against a dev server you start on 127.0.0.1 (or use the `run` skill). Check keyboard focus and both layouts where relevant. Stop only servers you started. jsdom tests and reading the source don't count as browser coverage: if the browser check is blocked, say so.
- Update `PLAN.md`. Change `CLAUDE.md` only if a lasting convention changed.
- Run `npm run check` after the final edits. Fix failures this step caused and rerun; never weaken a check to get a pass. If you are blocked, leave the step incomplete and say what remains.
- Report in under 150 words: key changes, checks actually run, anything unverified, deviations from the plan, and one short manual check when useful. Then stop: don't start the next step or run the review workflow.
