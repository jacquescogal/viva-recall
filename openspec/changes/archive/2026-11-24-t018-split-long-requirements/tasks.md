# Tasks

## 1. Split requirements

- [x] 1.1 Split answer-marking "Verdict logic" (steps 5–7 and unsure handling into their own requirements)
- [x] 1.2 Split card-repair "Fix with assistant", "Plain-language diagnosis with one-click options" and "Applying an option"
- [x] 1.3 Split grade-appeals "Seven appeal outcomes" into outcome groups
- [x] 1.4 Split marker-calibration "Threshold calibration" (report into its own requirement)

## 2. Verify

- [x] 2.1 Check that new scenarios match current code
- [x] 2.2 `openspec validate t018-split-long-requirements --strict` and `openspec validate --specs --strict` pass
- [x] 2.3 `npm test` and `npm run typecheck` pass
