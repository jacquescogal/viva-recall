# Viva Recall — working conventions

## Branches

- Always branch from the latest `origin/main`.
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

- Commit locally as work progresses; **don't push unless asked**.
