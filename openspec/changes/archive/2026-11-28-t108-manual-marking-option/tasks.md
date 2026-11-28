## 1. Main process

- [x] 1.1 Add `CreateCardOptions` to shared types and the optional fifth `cards:create` IPC argument; pass it through the handler
- [x] 1.2 `CardService.create` saves a `{ manual: true }` card ready, manually marked and scheduled in one transaction with no job, sharing import's manual-ready state
- [x] 1.3 Service and IPC tests: self-marked create, 3/4-argument calls unchanged, no generation job

## 2. Write cards

- [x] 2.1 Reusable `StickyOption` checkbox and the "Mark these myself" option beside Tags (free text only), sticky across cards and types
- [x] 2.2 Send `{ manual: true }` when checked; self-marked hint and status flash
- [x] 2.3 Author tests: saves self-marked, sticky across three cards and a type switch, hidden for multiple choice, Tab order, flash

## 3. End to end

- [x] 3.1 Keyboard walkthrough writes one self-marked card and checks it is ready, manual and scheduled
- [x] 3.2 Run test, typecheck, lint, e2e and strict validation
