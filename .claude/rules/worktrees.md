# Worktrees and commits (agents)

Learned on vocab-recycle (2026-10-20/21), where an agent lost its worktree and kept going in another
task's, cross-committing, then committed around the gitleaks hook.

- Work only in the worktree you were given. Never `git switch`/`checkout` a branch in a worktree you
  didn't create, and never `cd` into another task's worktree.
- If your worktree is missing or empty, stop and report. Don't recreate it or borrow another one.
- Commit only with plain `git commit`. Never `git commit-tree`, `git update-ref`, `--no-verify` or
  anything else that skips the pre-commit hooks (gitleaks, guard-tests).
- Leads: launch agents from the main checkout, not from inside a task worktree, or the agent's
  branch is cut from that worktree's HEAD.
