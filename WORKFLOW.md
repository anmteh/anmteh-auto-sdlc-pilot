# Autonomous SDLC Workflow (Linear + T3 Code)

This repository uses **Linear** as the state machine (control plane) and **T3 Code** as the execution engine.
In the initial semi-autonomous mode, the human has **two control gates**:
1. Approving ideas (`Proposed` -> `Approved`)
2. Merging Pull Requests (`In Review` -> merge -> `Done`)

Everything between those gates runs autonomously.

---

## 1. Linear Board States

Create these workflow states in your Linear team:

| State | Linear Category | Owner | Meaning |
|---|---|---|---|
| `Proposed` | Triage / Backlog | Research / Improvement Agent | Raw hypothesis or improvement proposal awaiting human pick |
| `Approved` | Backlog | Human -> Spec Agent | Human picked this idea; triggers Spec & Breakdown |
| `AI Ready` | Unstarted | Spec / Coordinator -> Coder | Atomic task with clear Acceptance Criteria, ready for autonomous coding |
| `In Progress` | Started | Coder Agent | Actively being implemented in an isolated git worktree |
| `In Review` | Started | Reviewer + PR Watch -> Human | PR opened, verified, reviewed; awaiting CI & human merge |
| `Done` | Completed | GitHub / Coordinator | Merged to `main` and verified |
| `Blocked` | Canceled / Backlog (or label `blocked`) | Human | Agent hit ambiguity, red-zone decision, or 3 failed retry cycles |

Recommended labels: `epic`, `ai-task`, `improvement`, `bug`, `red-zone`, `blocked`.

---

## 2. Stage Playbooks

### Stage A — Discovery & Research (Scheduled)
- **Trigger:** T3 Scheduled Task (`Research & Discovery`).
- **Actions:**
  1. Read existing issues (`list_issues`) and recent commits/specs to avoid duplicates.
  2. Research 2-4 concrete product ideas, UX gaps, or technical improvements aligned with the current product direction.
  3. Create issues in Linear in state `Proposed` (label `improvement` or `epic`) with:
     - **Problem / Opportunity**
     - **Proposed Solution**
     - **Impact vs Effort (S/M/L)**
     - **Risks / Open Questions**
- **Do NOT** write code or move anything to `Approved`.

### Stage B — Spec & Breakdown (`Approved` -> `AI Ready`)
- **Trigger:** Linear webhook when an issue moves to `Approved` (or manual run in T3 Code).
- **Actions:**
  1. Read the issue (`read_issue`) and inspect the codebase.
  2. If requirements are materially ambiguous, post concise questions via `comment_on_issue`, move to `Blocked`, and stop.
  3. Otherwise, write `specs/<ISSUE-KEY>.md` using `specs/TEMPLATE.md` (goals, non-goals, architecture, Acceptance Criteria, verification plan).
  4. Break the work into 1-5 atomic, testable implementation issues (`create_issue`) with label `ai-task`.
  5. Every child issue must contain: exact scope, files/modules likely touched, concrete Acceptance Criteria, and `npm run verify` expectation.
  6. Move independent leaf tasks (no unmet blockers) to `AI Ready`. Leave dependent tasks in `Backlog` with explicit `Blocked by <KEY>` note in the description.
  7. Comment on the parent epic with links to the spec and child issues, and move the epic to `In Progress`.

### Stage C — Autonomous Coding & Independent Review (`AI Ready` -> `In Review`)
- **Trigger:** Linear webhook when an issue moves to `AI Ready`.
- **Execution rules:**
  1. Always run in a **fresh session** and an **isolated git worktree** (`worktree` branch `feat/<issue-key>-<slug>`).
  2. Link the issue (`link_issue`) and immediately transition it to `In Progress` (`set_issue_state`).
  3. Read `AGENTS.md`, any linked `specs/<KEY>.md`, and the issue body/comments.
  4. Implement the change with minimal, clean diff + tests under `tests/`.
  5. Run `export PATH="/opt/homebrew/bin:$PATH" && npm run verify`. Fix failures locally.
  6. **Independent Review Gate:** Delegate a read-only diff review (`delegate_task` with role `review`, ideally using a second model/provider) against the Acceptance Criteria and `AGENTS.md` red zones. Fix all valid findings and re-run `npm run verify`.
  7. Commit cleanly, push branch, open a Pull Request referencing `<ISSUE-KEY>`, and call `link_pull_request`.
  8. Post a **Proof-of-Work** comment on the Linear issue (`comment_on_issue`): PR URL, summary of changes, `npm run verify` output, and any review notes.
  9. Transition the issue to `In Review` and call `watch_pull_request` (until checks finish) so CI failures or PR comments are fixed automatically.

### Stage D — Post-Merge Sync & Unblocking (PR Merged -> `Done`)
- **Trigger:** GitHub webhook on `pull_request` (`action: closed`, `merged: true`).
- **Actions:**
  1. Move the linked Linear issue to `Done` (if Linear-GitHub sync did not already do it).
  2. Check the parent epic's remaining child tasks: if any `Backlog` task has all `Blocked by` dependencies now in `Done`, move it to `AI Ready`.
  3. If all child tasks of an epic are `Done`, move the parent epic to `Done` and post a short release summary.

### Stage E — Post-Deploy Improvement Audit (Scheduled)
- **Trigger:** T3 Scheduled Task (`Post-Deploy Improvement Audit`).
- **Actions:**
  1. Inspect recent merged PRs, open issues, test coverage gaps, error logs/telemetry (when configured), and code quality/TODOs.
  2. Propose up to 3 high-leverage next improvements as new Linear issues in `Proposed` with label `improvement`.

---

## 3. Hard Guardrails

- **Anti-recursion:** Never trigger webhooks on generic "issue updated" events without filtering on exact target state (`Approved`, `AI Ready`). Always configure webhook `dedupe` (`replayKey` / `coalesceKey`).
- **Retry cap:** Max **3** automated fix cycles per issue (local verification or CI). On the 4th failure, stop, comment diagnostics on the Linear issue, move to `Blocked`, and leave for the human.
- **Fresh context:** One issue = one fresh thread + one worktree. Never run multiple unrelated tasks inside a single long-lived thread.
- **No self-merge in semi-auto mode:** Agents open and maintain PRs, never merge to `main`.
