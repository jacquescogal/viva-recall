# Proposal

## Why

The Study history heatmap is one continuous 26-week strip, so months only show as small labels over shared week columns and are hard to tell apart. The user chose to group it by month: each month its own small bordered calendar block.

## What Changes

- The heatmap covers the current month and the 5 before it (6 calendar months, from the 1st of the oldest through today) instead of 26 Monday-first weeks.
- Each month is drawn as its own block: a month-name label on top, then week columns × 7 Monday-first weekday rows, one cell per day, inside a thin rounded border. Blocks sit in a row, oldest first; they wrap to a second row only when they can't fit.
- Days after today, and the padding before the 1st and after the month's last day, are blank.
- Cell size scales from the panel's content width (between a minimum and a maximum) so the six blocks fit at 1280×800 without horizontal scroll; cells stay square.
- Unchanged: per-day shading steps and colours, the hover/accessible text per day ("Mon 23 Nov: 5 reviews"), today's outline, the streak line, Recall by deck, and a fixed panel size across loading and loaded (loading shows the same blocks).
- e2e history checks updated to the block layout.

## Capabilities

### New Capabilities

### Modified Capabilities
- `study-stats`: the Study history heatmap's window and layout (month blocks), its constant-size rule and its width-scaling rule.

## Impact

- `src/main/domain/stats.ts` (`historyDays` window), its tests.
- `src/renderer/src/components/StudyStats.tsx` (`StudyHistoryPanel`, month grouping helpers), its tests.
- `src/renderer/src/styles.css` heatmap block only.
- `e2e/run.mjs` `historyChecks` only; README e2e paragraph if wording refers to the heatmap.

## Assumptions

- "Last ~6 months" means the current calendar month plus the 5 before it, starting on the 1st of the oldest month, so every past month is complete and the main process sends exactly those days.
- The current month's block is drawn full size, with days after today blank (kept in place, hidden), so its size doesn't change as the month goes on.
- Labels are short month names ("Jun"); the block's accessible name adds the year ("June 2026"). No other text is added.
- While loading, the blocks are computed from the renderer's local today, so the loaded layout (from the main process's today) has the same footprint except across a midnight that changes month.
