# Viva Recall — working conventions

## Branches

- Name: `<type>/<short-kebab-description>`, 2–5 words, lowercase, no ticket numbers.
  - e.g. `feat/question-navigation`, `fix/live-tests-behind-proxy`, `docs/readme-diagrams`
- `<type>` is one of the commit types below.
- When working on an OpenSpec change, match the change name: `feat/<change-name>`.
- This naming applies even if a session suggests an auto-generated branch name (e.g. `claude/...`).

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<optional scope>): <summary>

<optional body: why, not what>
```

- Types: `feat`, `fix`, `refactor`, `test`, `docs`, `style`, `perf`, `build`, `chore`.
- Scope (optional) is the area touched: `study`, `marker`, `scheduler`, `library`, `repair`, `appeals`, `setup`, `db`, `ipc`, `ui`.
- Summary: imperative mood ("add", not "added"), lowercase, no trailing period, ≤ 72 chars.
- Body: wrap at 72; explain the reason or trade-off. Skip it for obvious changes.
- One logical change per commit — don't bundle unrelated fixes (split "Add demo GIF; fix stale state" into two).
- Breaking change: add `!` after the type (`feat(db)!: ...`) and a `BREAKING CHANGE:` footer.

Examples:
- `feat(study): let users skip a question and return to it later`
- `fix(marker): retry Jev requests on proxy timeouts`
- `test: route fetch through HTTPS_PROXY so live marker tests work behind a proxy`

## Pushing

- Commit as work progresses and push the working branch whenever it
  helps (e.g. after each merge); no need to ask.
- Update `develop` whenever too, by fast-forward from the working
  branch (`git push origin <working-branch>:develop`); no need to ask.
- Pushing doesn't change the Foreman rule below: `.foreman/` board
  updates stay uncommitted until the next squash or sprint close.

## Foreman merges

Each Foreman task lands on the base branch as **one** Conventional Commit.
This overrides the `git merge --no-ff` and per-transition `foreman: ...`
commits in the Foreman run skill (§4):

- Don't commit `.foreman/` on every state change. Leave board updates
  uncommitted until the task's merge or the sprint close.
- Merge a task with a squash, folding in the board update:
  ```
  git merge --squash foreman/<ID>
  board.py task set <ID> merge_commit=pending && board.py task move <ID> done
  git add -A && git commit -m "<type>(<scope>): <summary>

  <why>

  Foreman: <ID> (<R-id>), OpenSpec: <change>"
  board.py task set <ID> merge_commit=$(git rev-parse HEAD)
  ```
  Then commit the final `merge_commit` id with the next squash or the
  sprint close, not on its own.
- Pick `<type>`/`<scope>` from what the task changed, not `foreman(...)`.
- The squashed branch isn't an ancestor of base, so clean up with
  `git branch -D foreman/<ID>` after `git worktree remove --force`.
- Sprint planning, approval and close get a single
  `chore(foreman): ...` commit each.
