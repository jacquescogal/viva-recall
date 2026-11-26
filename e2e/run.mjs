#!/usr/bin/env node
/**
 * End-to-end run of the built app (npm run e2e). Launches out/main with Playwright's Electron support
 * against a throwaway user-data directory seeded from e2e/fixture.json, walks the main screens in Light
 * and Dark, saves screenshots to e2e-artifacts/ and checks a few things jsdom can't see (real heights,
 * visible progress track, no horizontal scroll). The marker and agents are stubbed by the app's e2e
 * switch (src/main/e2e), and every outbound request is refused and must not happen at all.
 *
 * Needs a display: without $DISPLAY it re-runs itself under xvfb-run. Uses the machine's installed
 * `playwright` package (require('playwright')); it is not a project dependency. Tracing is never started
 * (no context.tracing.start() call), which is the library-API equivalent of `--trace off`.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'e2e-artifacts')
const WIDTH = 1280
const HEIGHT = 800

if (!process.env.DISPLAY) {
  const r = spawnSync('xvfb-run', ['-a', '-s', '-screen 0 1600x1000x24', process.execPath, fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    stdio: 'inherit'
  })
  if (r.error) {
    console.error(`No $DISPLAY and xvfb-run could not start (${r.error.message}). Install xvfb or run under a display.`)
    process.exit(1)
  }
  process.exit(r.status ?? 1)
}

const require = createRequire(import.meta.url)
const { _electron: electron } = require('playwright')
const electronPath = require(join(root, 'node_modules', 'electron'))

/** Every screenshot each theme must write, in flow order. */
const EXPECTED_SHOTS = [
  'settings-appearance',
  'library',
  'library-deck',
  'library-deck-delete',
  'library-search',
  'library-card-search',
  'write-free-text',
  'write-mcq',
  'write-from-notes',
  'write-radio-focus',
  'study-lobby-forecast-selected',
  'study-lobby',
  'study-history',
  'study-card',
  'study-correct',
  'study-wrong',
  'study-mcq',
  'study-retry',
  'study-summary',
  'exam-question',
  'exam-navigator',
  'exam-review',
  'exam-marking',
  'exam-marked',
  'exam-review-dispute'
]
const THEMES = ['light', 'dark']

const failures = []
const check = (ok, message) => {
  if (ok) console.log(`  ok   ${message}`)
  else {
    console.log(`  FAIL ${message}`)
    failures.push(message)
  }
}

/** Launches the built app on a fresh user-data directory. */
async function launch() {
  const userData = mkdtempSync(join(tmpdir(), 'viva-recall-e2e-'))
  const app = await electron.launch({
    executablePath: electronPath,
    // --no-sandbox: Chromium's sandbox can't start as root in a container; e2e only.
    args: ['--no-sandbox', root],
    cwd: root,
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: '',
      VIVA_RECALL_E2E: '1',
      VIVA_RECALL_E2E_USER_DATA: userData,
      VIVA_RECALL_E2E_FIXTURE: join(root, 'e2e', 'fixture.json'),
      TZ: process.env.TZ ?? 'UTC'
    }
  })
  const page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }, [w, h]) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.setMinimumSize(400, 300)
    win.setContentSize(w, h)
  }, [WIDTH, HEIGHT])
  await page.waitForSelector('nav.nav')
  return { app, page, userData }
}

const nav = (page, label) => page.locator('nav.nav > button', { hasText: label }).click()

/** Screenshot bytes by `${theme}-${name}`, so a shot can be checked against another. */
const shotBytes = new Map()

/** Screenshot plus the no-horizontal-scroll check for every captured screen. */
async function shot(page, theme, name) {
  // Lets CSS transitions (hover, focus, theme) finish; there's no DOM condition for that.
  await page.waitForTimeout(150)
  const size = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }))
  const scroll = await page.evaluate(() =>
    [document.documentElement, document.body, ...document.querySelectorAll('.main, .shell')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => `${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''} ${el.scrollWidth}>${el.clientWidth}`)
  )
  check(size.w === WIDTH && size.h === HEIGHT, `${theme}/${name}: window is ${size.w}x${size.h}`)
  check(scroll.length === 0, `${theme}/${name}: no horizontal scroll${scroll.length ? ` (${scroll.join(', ')})` : ''}`)
  const file = join(out, `${theme}-${name}.png`)
  shotBytes.set(`${theme}-${name}`, await page.screenshot({ path: file }))
}

const box = async (locator) => {
  const b = await locator.boundingBox()
  return b ? { width: Math.round(b.width * 100) / 100, height: Math.round(b.height * 100) / 100 } : null
}

async function forecastChecks(page, theme) {
  const panel = page.locator('.panel', { has: page.locator('.cal') })
  const month = page.locator('.cal-month')
  const settled = () => page.waitForSelector('.cal:not([aria-busy])')
  await settled()
  const heights = []
  const names = []
  for (let k = 0; k < 3; k++) {
    if (k > 0) {
      const before = await month.textContent()
      await page.getByRole('button', { name: 'Next month' }).click()
      await page.waitForFunction((b) => document.querySelector('.cal-month')?.textContent !== b, before)
      await settled()
    }
    names.push(await month.textContent())
    heights.push((await box(panel)).height)
    // The rows past the month show the adjacent months' days: no invisible padding cells.
    const blanks = await page.locator('.cal .cal-day.blank').count()
    check(blanks === 0, `${theme}: ${names[k]} forecast has no invisible padding cells (${blanks})`)
    const cells = await page.locator('.cal .cal-day').count()
    check(cells === 42, `${theme}: ${names[k]} forecast lays out 6 × 7 days (${cells})`)
  }
  const cal = await widthInPanel(page, '.cal', '.cal-day')
  check(cal.width >= cal.content - 1, `${theme}: forecast grid uses the panel's content width (${Math.round(cal.width)} of ${Math.round(cal.content)})`)
  // A day with cards due in the third month, selected.
  const day = page.locator('button.cal-day:not(.s0)').first()
  await day.click()
  await page.waitForSelector('button.cal-day.sel')
  heights.push((await box(panel)).height)
  names.push(`${names[2]} + selected day`)
  await page.locator('[data-testid="cal-detail"]').scrollIntoViewIfNeeded()
  await shot(page, theme, 'study-lobby-forecast-selected')
  check(new Set(heights).size === 1, `${theme}: forecast panel height identical across ${names.join(', ')} (${heights.join(', ')})`)
  // Back to this month for the plain lobby screenshot.
  await page.getByRole('button', { name: 'Previous month' }).click()
  await page.getByRole('button', { name: 'Previous month' }).click()
  await settled()
  await page.evaluate(() => window.scrollTo(0, 0))
}

/**
 * How wide the `cells` inside `grid` are drawn (leftmost cell edge to rightmost: the grid's tracks, not its
 * box), and the content width (minus padding) of the `.panel` around the grid.
 */
const widthInPanel = (page, grid, cells) =>
  page.evaluate(([g, c]) => {
    const el = document.querySelector(g)
    const rects = [...el.querySelectorAll(c)].map((x) => x.getBoundingClientRect())
    const width = Math.max(...rects.map((r) => r.right)) - Math.min(...rects.map((r) => r.left))
    const panel = el.closest('.panel')
    const cs = getComputedStyle(panel)
    const content = panel.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
    return { width, content }
  }, [grid, cells])

/** Is `inner` fully inside `outer` (both bounding boxes)? */
const inside = (inner, outer) =>
  inner.x >= outer.x - 0.5 &&
  inner.y >= outer.y - 0.5 &&
  inner.x + inner.width <= outer.x + outer.width + 0.5 &&
  inner.y + inner.height <= outer.y + outer.height + 0.5

/**
 * Card search from the deck panel: grouped card results with the match highlighted, each result line clamped to
 * two lines. Every highlight must be drawn, line box by line box, inside its two-line box (not in the clamped-off
 * part), its result row and the panel's visible width. Cards match each query but no deck does, so no "no match"
 * line may show.
 */
async function cardSearchChecks(page, theme) {
  const box = page.getByRole('searchbox', { name: 'Search decks and cards' })
  if (!(await box.count())) return check(false, `${theme}: deck panel card search box (searchbox "Search decks and cards") not found`)
  // "ribosome" ends a question that fits two lines, so it is shown from its start (the screenshot); "cell have" ends
  // past what two lines can show, so it gets a "…" lead; the 47-character query nearly fills two lines on its own, so
  // it starts right after "…" with its whole highlight shown. None matches a deck name.
  for (const [query, label, start] of [
    ['ribosome', 'library-card-search', 'Which molecule'],
    ['cell have', null, '…'],
    ['chromosomes does a typical human body cell have', null, '…chromosomes']
  ]) {
    await box.fill(query)
    const results = page.locator('.deck-nav-cards')
    await results.locator('mark', { hasText: new RegExp(query, 'i') }).first().waitFor()
    if (label) await shot(page, theme, label)
    const first = await results.locator('.deck-nav-card-q', { has: page.locator('mark') }).first().textContent()
    check(first.startsWith(start), `${theme}: "${query}" question snippet starts with "${start}" ("${first}")`)
    await cardSearchMarkChecks(page, `${theme} "${query}"`)
  }
  await box.fill('')
}

/** The highlight and no-match checks for the card search results on screen (see cardSearchChecks). */
async function cardSearchMarkChecks(page, theme) {
  const marks = await page.evaluate(() => {
    const panel = document.querySelector('.deck-nav')
    const nav = panel.getBoundingClientRect()
    const rect = (r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })
    const lineHeight = (el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getClientRects()[0]?.height || Infinity
    }
    return [...document.querySelectorAll('.deck-nav-cards mark')].map((m) => {
      const clamp = m.closest('.deck-nav-card-q, .deck-nav-card-note')
      const style = getComputedStyle(clamp)
      return {
        text: m.textContent,
        // One box per line the highlight is drawn on (it may wrap).
        lines: [...m.getClientRects()].map(rect),
        clamp: rect(clamp.getBoundingClientRect()),
        // Rendered lines: the box's height over one line's (line-height, or a drawn line's height when "normal").
        clampLines: Math.round(clamp.getBoundingClientRect().height / (parseFloat(style.lineHeight) || lineHeight(clamp))),
        lineClamp: style.webkitLineClamp,
        row: rect(m.closest('button').getBoundingClientRect()),
        nav: rect(nav),
        // The panel's visible width: its box minus a vertical scrollbar.
        navVisibleRight: nav.x + panel.clientWidth
      }
    })
  })
  check(marks.length > 0, `${theme}: card search shows highlighted card results (${marks.length})`)
  check(
    marks.every((m) => m.lineClamp === '2' && m.clampLines <= 2),
    `${theme}: card-search result lines are clamped to two lines (${marks.map((m) => `${m.lineClamp}/${m.clampLines}`).join(', ')})`
  )
  const clipped = marks.filter(
    (m) =>
      !m.lines.length ||
      m.lines.some((l) => !inside(l, m.clamp) || !inside(l, m.row) || l.x + l.width > m.navVisibleRight + 0.5 || l.x < m.nav.x)
  )
  check(
    clipped.length === 0,
    `${theme}: every card-search highlight is within its two-line box, its row and the panel's visible width${clipped.length ? ` (clipped: ${clipped.map((m) => `"${m.text}" lines ${m.lines.map((l) => `${Math.round(l.x)},${Math.round(l.y)}+${Math.round(l.width)}x${Math.round(l.height)}`).join(' ')} vs box ${Math.round(m.clamp.x)},${Math.round(m.clamp.y)}+${Math.round(m.clamp.width)}x${Math.round(m.clamp.height)}, visible right ${Math.round(m.navVisibleRight)}`).join('; ')})` : ''}`
  )
  const noMatch = await page.locator('.deck-nav').getByText(/No decks match|No matches/).count()
  check(noMatch === 0, `${theme}: no "No decks match"/"No matches" line while cards match (${noMatch} found)`)
}

/** The Study history panel sits below the fold: scroll it in, check it's in the window, shoot, scroll back. */
async function historyChecks(page, theme) {
  const panel = page.locator('.panel', { has: page.locator('.heat') })
  if (!(await panel.count())) return check(false, `${theme}: Study history panel (.panel with .heat) not found on the Study lobby`)
  await page.waitForSelector('.heat:not([aria-busy])')
  await panel.scrollIntoViewIfNeeded()
  const grid = await page.locator('.heat').boundingBox()
  check(!!grid && inside(grid, { x: 0, y: 0, width: WIDTH, height: HEIGHT }), `${theme}: study history heatmap is inside the window when shot`)
  // Six bordered month blocks, side by side, within the panel's content box; every cell square.
  const m = await page.evaluate(() => {
    const heat = document.querySelector('.heat')
    const panel = heat.closest('.panel')
    const cs = getComputedStyle(panel)
    const pr = panel.getBoundingClientRect()
    const left = pr.left + panel.clientLeft + parseFloat(cs.paddingLeft)
    const right = pr.left + panel.clientLeft + panel.clientWidth - parseFloat(cs.paddingRight)
    const blocks = [...heat.querySelectorAll('.heat-month')].map((b) => {
      const s = getComputedStyle(b)
      const r = b.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, border: parseFloat(s.borderTopWidth), radius: parseFloat(s.borderTopLeftRadius), label: b.querySelector('.heat-label')?.textContent ?? '' }
    })
    const cells = [...heat.querySelectorAll('.heat-day')].map((c) => c.getBoundingClientRect())
    const doc = document.scrollingElement
    return {
      left,
      right,
      blocks,
      cells: cells.length,
      unsquare: cells.filter((c) => Math.abs(c.width - c.height) >= 0.5).length,
      cell: cells.length ? `${cells[0].width.toFixed(1)}x${cells[0].height.toFixed(1)}` : 'none',
      scroll: `scrollWidth ${doc.scrollWidth}, clientWidth ${doc.clientWidth}`,
      sideways: doc.scrollWidth > doc.clientWidth + 1
    }
  })
  check(m.blocks.length === 6, `${theme}: study history shows 6 month blocks (${m.blocks.length}: ${m.blocks.map((b) => b.label).join(' ')})`)
  check(
    m.blocks.every((b) => b.border > 0 && b.radius > 0 && b.label.trim()),
    `${theme}: every study history month block is labelled and has a rounded border`
  )
  check(
    m.blocks.every((b) => b.left >= m.left - 0.5 && b.right <= m.right + 0.5),
    `${theme}: study history month blocks are within the panel's content width (${Math.round(m.left)}–${Math.round(m.right)}; blocks ${m.blocks.map((b) => `${Math.round(b.left)}–${Math.round(b.right)}`).join(', ')})`
  )
  check(new Set(m.blocks.map((b) => Math.round(b.top))).size === 1, `${theme}: study history month blocks fit in one row`)
  check(m.cells > 0 && m.unsquare === 0, `${theme}: study history heatmap cells are square (${m.unsquare} of ${m.cells} not; first ${m.cell})`)
  check(!m.sideways, `${theme}: Study lobby has no horizontal scroll with the history shown (${m.scroll})`)
  await shot(page, theme, 'study-history')
  const a = shotBytes.get(`${theme}-study-lobby`)
  const b = shotBytes.get(`${theme}-study-history`)
  check(!!a && !!b && !a.equals(b), `${theme}: study history shot differs from the lobby shot`)
  await page.evaluate(() => window.scrollTo(0, 0))
}

async function answerFree(page, text) {
  await page.locator('.panel textarea').fill(text)
  await page.getByRole('button', { name: /^Submit/ }).click()
  // The result's Next button; clicks aren't affected by the result guard, which only holds keys.
  await page.getByRole('button', { name: /^Next/ }).waitFor()
}
const next = (page) => page.getByRole('button', { name: /^Next/ }).click()

/** Answers the exam question shown and saves it; true when it was free text (the marker will see it at submit). */
async function answerExamQuestion(page) {
  const free = (await page.locator('.mcq-choices').count()) === 0
  if (free) await page.locator('.panel textarea').fill('The nucleus.')
  else await page.locator('.mcq-choice').first().click()
  await page.getByRole('button', { name: /^Save/ }).click()
  return free
}

const markerCalls = (app) => app.evaluate(() => globalThis.__vivaRecallE2e?.markerCalls() ?? null)

/**
 * A 3-question exam with deferred marking: answer question 1, check and shoot the shared tracker on
 * question 2 (1/3 filled, "Question 2 of 3"); open the navigator and shoot it; jump to question 3 with the
 * keyboard, flag it, answer it and question 2; shoot the review step; check the marker saw nothing yet;
 * hold the stub marker and submit (confirming the flag): shoot the marking screen with the free-text answers
 * still "marking…", release, shoot it finished, check reduced motion stops its animations, open the results
 * and check every free-text answer was marked once. Questions are random, so returns how many free-text
 * answers the marker saw.
 */
async function examChecks(app, page, theme) {
  const before = await markerCalls(app)
  await nav(page, 'Exam')
  await page.locator('label', { hasText: 'Questions' }).locator('input').fill('3')
  await page.getByRole('button', { name: /^Start exam/ }).click()
  const bar = page.getByRole('progressbar', { name: 'Exam progress' })
  await bar.waitFor()
  let free = 0
  if (await answerExamQuestion(page)) free++
  await page.locator('.session-progress-text', { hasText: 'Question 2 of 3' }).waitFor()
  const now = await bar.getAttribute('aria-valuenow')
  const text = await bar.getAttribute('aria-valuetext')
  check(now === '1' && text === 'Question 2 of 3', `${theme}: exam tracker is 1/3 filled with "Question 2 of 3" (now ${now}, "${text}")`)
  const track = await box(page.locator('.session-progress-track'))
  check(!!track && track.width > 0 && track.height > 0, `${theme}: exam progress track visible (${track && `${track.width}x${track.height}`})`)
  await shot(page, theme, 'exam-question')

  // The navigator, from the keyboard: focus its button, open, End, Enter jumps to question 3.
  await page.locator('.session-progress-text').focus()
  await page.keyboard.press('Enter')
  const options = page.getByRole('listbox', { name: 'Questions' }).getByRole('option')
  await options.first().waitFor()
  const labels = await options.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  check(
    labels.length === 3 && /— answered$/.test(labels[0]) && labels.slice(1).every((l) => /unanswered$/.test(l)),
    `${theme}: navigator lists 3 questions, the first answered (${labels.join(' | ')})`
  )
  const pop = await box(page.locator('.qnav-list'))
  check(!!pop && pop.width > 0 && pop.height > 0, `${theme}: navigator list visible (${pop && `${pop.width}x${pop.height}`})`)
  await shot(page, theme, 'exam-navigator')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.locator('.session-progress-text', { hasText: 'Question 3 of 3' }).waitFor()

  await page.getByRole('button', { name: /Come back to this/ }).click()
  if (await answerExamQuestion(page)) free++
  await page.locator('.session-progress-text', { hasText: 'Question 2 of 3' }).waitFor()
  if (await answerExamQuestion(page)) free++
  await page.getByRole('heading', { name: 'Review' }).waitFor()
  const rows = await page.locator('.exam-review-row').count()
  const flagged = await page.locator('.exam-review-row', { hasText: 'flagged' }).count()
  check(rows === 3 && flagged === 1, `${theme}: review lists 3 questions, 1 flagged (${rows}, ${flagged})`)
  await shot(page, theme, 'exam-review')
  const during = await markerCalls(app)
  check(during === before, `${theme}: no marker call while the exam runs (${before} → ${during})`)

  await app.evaluate(() => globalThis.__vivaRecallE2e.holdMarker())
  await page.getByRole('button', { name: 'Submit exam' }).click()
  await page.locator('.confirm').getByRole('button', { name: 'Submit exam' }).click()
  await page.getByRole('heading', { name: 'Marking' }).waitFor()
  const seeResults = page.getByRole('button', { name: /See results/ })
  const pending = await page.locator('.exam-mark.pending').count()
  const settled = await page.locator('.exam-mark.settled').count()
  const held = await seeResults.isDisabled()
  check(
    pending === free && settled === 3 - free && (free === 0 || held),
    `${theme}: marking screen shows the ${free} free-text answers marking and the rest marked (${pending} marking, ${settled} marked, See results ${held ? 'disabled' : 'enabled'})`
  )
  await shot(page, theme, 'exam-marking')
  await app.evaluate(() => globalThis.__vivaRecallE2e.releaseMarker())
  await page.locator('button:not([disabled])', { hasText: 'See results' }).waitFor()
  const marked = await page.locator('.exam-mark.settled').count()
  const tally = await page.locator('.exam-tally').textContent()
  check(marked === 3 && (await page.locator('.exam-mark.pending').count()) === 0, `${theme}: every question shows its mark (${marked}; tally "${tally}")`)
  const motion = () =>
    page.evaluate(() => ({
      mark: getComputedStyle(document.querySelector('.exam-mark.settled')).animationName,
      fill: getComputedStyle(document.querySelector('.session-progress-fill')).transitionDuration
    }))
  const moving = await motion()
  await shot(page, theme, 'exam-marked')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const still = await motion()
  await page.emulateMedia({ reducedMotion: null })
  check(
    moving.mark === 'exam-mark-in' && moving.fill !== '0s' && still.mark === 'none' && still.fill === '0s',
    `${theme}: marks animate only without reduced motion (${JSON.stringify(moving)} → ${JSON.stringify(still)})`
  )
  await seeResults.click()
  await page.getByRole('heading', { name: 'Exam results' }).waitFor()
  const after = await markerCalls(app)
  check(after === before + free, `${theme}: submitting marked the ${free} free-text exam answers once (${before} → ${after})`)
  await examReviewChecks(page, theme, free)
  return free
}

/**
 * From the results, Review questions: every question again with its verdict and correct answer. Moves to the
 * first free-text question (questions are random) and shoots it with its Dispute action; Dispute opens the
 * appeal chat on the exam answer (the e2e appeal agent is stubbed to fail, so nothing is sent), and closing
 * it returns to the same question. With no free-text question, shoots the first one (no Dispute).
 */
async function examReviewChecks(page, theme, free) {
  await page.getByRole('button', { name: 'Review questions' }).click()
  await page.getByRole('heading', { name: 'Exam review' }).waitFor()
  const dispute = page.getByRole('button', { name: 'Dispute' })
  for (let k = 0; k < 3 && !(await dispute.count()); k++) await page.getByRole('button', { name: 'Next' }).click()
  const shown = await page.locator('.session-progress-text').textContent()
  const facts = await page.locator('.exam-reviewed-facts dt').allTextContents()
  check(facts.includes('Correct answer') && facts.includes('Reason'), `${theme}: review mode shows the correct answer and reason (${facts.join(', ')})`)
  check((await dispute.count()) === (free > 0 ? 1 : 0), `${theme}: review offers Dispute on a free-text answer only (${free} free text, on ${shown})`)
  await shot(page, theme, 'exam-review-dispute')
  if (free > 0) {
    await dispute.click()
    await page.getByRole('heading', { name: 'Dispute a mark' }).waitFor()
    check((await page.getByText('Your exam answer').count()) === 1, `${theme}: the appeal chat opens on the exam answer`)
    await page.getByRole('button', { name: /^Close/ }).click()
    await page.getByRole('heading', { name: 'Exam review' }).waitFor()
    const back = await page.locator('.session-progress-text').textContent()
    check(back === shown, `${theme}: closing the appeal returns to the same question (${shown} → ${back})`)
  }
  await page.getByRole('button', { name: 'Back to results' }).click()
  await page.getByRole('heading', { name: 'Exam results' }).waitFor()
}

async function run(theme) {
  console.log(`\n${theme}`)
  const { app, page, userData } = await launch()
  try {
    await nav(page, 'Settings')
    await page.getByRole('radio', { name: theme === 'light' ? 'Light' : 'Dark' }).check()
    await page.waitForFunction((t) => document.documentElement.getAttribute('data-theme') === t, theme)
    const themeInput = await box(page.getByRole('radio', { name: 'System' }))
    const themeOption = await box(page.locator('.theme-control .segment', { hasText: 'System' }))
    check(!!themeInput && JSON.stringify(themeInput) === JSON.stringify(themeOption), `${theme}/settings: theme option input fills its option`)
    // Every radio group is a segmented bar: each option's input covers its segment, the checked one is accent-filled.
    const segments = await page.evaluate(() => {
      const accent = getComputedStyle(document.querySelector('.segmented .segment.checked') ?? document.body).backgroundColor
      const probe = document.createElement('div')
      probe.style.color = 'var(--accent)'
      document.body.append(probe)
      const want = getComputedStyle(probe).color
      probe.remove()
      const all = [...document.querySelectorAll('.segment')]
      const filled = all.every((l) => {
        const a = l.getBoundingClientRect()
        const b = l.querySelector('input[type="radio"]').getBoundingClientRect()
        return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
      })
      return { count: all.length, filled, accent, want, groups: document.querySelectorAll('.segmented[role="radiogroup"]').length }
    })
    check(segments.count >= 5 && segments.groups >= 2 && segments.filled, `${theme}/settings: every radio group option's input fills its segment (${JSON.stringify(segments)})`)
    check(segments.accent === segments.want, `${theme}/settings: the checked segment is filled with the accent (${segments.accent})`)
    await shot(page, theme, 'settings-appearance')
    // Forced colours: the checked segment keeps a system highlight fill, focus uses Highlight, selects are native.
    await page.emulateMedia({ forcedColors: 'active' })
    const forced = await page.evaluate(() => {
      const bg = (sel) => (document.querySelector(sel) ? getComputedStyle(document.querySelector(sel)).backgroundColor : 'missing')
      const sel = document.querySelector('select')
      return {
        checked: bg('.segment.checked'),
        unchecked: bg('.segment:not(.checked)'),
        select: sel ? getComputedStyle(sel).appearance : 'missing'
      }
    })
    await page.emulateMedia({ forcedColors: 'none' })
    check(
      forced.checked !== 'missing' &&
        forced.unchecked !== 'missing' &&
        forced.checked !== forced.unchecked &&
        forced.checked !== 'rgba(0, 0, 0, 0)' &&
        forced.select !== 'none' &&
        forced.select !== 'missing',
      `${theme}/forced-colors: the checked segment stays distinguishable and selects use native drawing (${JSON.stringify(forced)})`
    )

    await nav(page, 'Library')
    await page.waitForSelector('.deck-nav')
    await shot(page, theme, 'library')
    await page.locator('.deck-nav-toggle[aria-label="Subdecks of Biology"]').click()
    await page.locator('.deck-nav-name', { hasText: 'Cells' }).click()
    await page.waitForSelector('h1.breadcrumb')
    await shot(page, theme, 'library-deck')
    // Delete dialog: its long choices stack in one radio group and no label is clipped.
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await page.getByRole('radiogroup', { name: 'Delete choice' }).waitFor()
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('.segmented.stacked .segment span')]
        .filter((s) => s.scrollWidth > s.clientWidth + 1 || s.getBoundingClientRect().right > s.closest('.segment').getBoundingClientRect().right + 0.5)
        .map((s) => s.textContent)
    )
    const choices = await page.locator('.segmented.stacked .segment').count()
    check(choices === 2 && clipped.length === 0, `${theme}/library-deck-delete: ${choices} delete choices, none clipped (${JSON.stringify(clipped)})`)
    await shot(page, theme, 'library-deck-delete')
    await page.locator('.confirm').getByRole('button', { name: 'Cancel' }).click()
    await page.locator('.deck-nav-name', { hasText: 'All decks' }).click()
    await page.getByPlaceholder('Search questions and answers…').fill('nucleus')
    await page.getByRole('heading', { name: /^Cards · 1 of \d+$/ }).waitFor()
    await shot(page, theme, 'library-search')
    await page.getByPlaceholder('Search questions and answers…').fill('')
    await cardSearchChecks(page, theme)

    await nav(page, 'Write cards')
    await page.waitForSelector('h1:text("Write cards")')
    await shot(page, theme, 'write-free-text')
    await page.getByRole('radio', { name: 'Multiple choice' }).check()
    await shot(page, theme, 'write-mcq')
    await page.getByRole('radio', { name: 'From notes' }).check()
    await shot(page, theme, 'write-from-notes')
    // Tab from Notes lands on the checked draft-type option with keyboard (focus-visible) focus, ringed on its segment;
    // an arrow key moves the selection within the group.
    await page.getByPlaceholder('Paste your notes').click()
    await page.keyboard.press('Tab')
    const focusRing = () =>
      page.evaluate(() => {
        const el = document.activeElement
        const seg = el?.matches('.segment-input:focus-visible') ? el.closest('.segment') : null
        return seg ? { ring: getComputedStyle(seg).outlineStyle, label: seg.textContent, checked: el.checked } : null
      })
    const first = await focusRing()
    await page.keyboard.press('ArrowRight')
    const moved = await focusRing()
    check(first?.ring === 'solid' && first.checked, `${theme}/write-radio-focus: keyboard-focused option shows a focus ring (${JSON.stringify(first)})`)
    check(!!moved && moved.checked && moved.label !== first?.label, `${theme}/write-radio-focus: an arrow key selects the next option (${JSON.stringify(moved)})`)
    await shot(page, theme, 'write-radio-focus')

    await nav(page, 'Study')
    await page.waitForSelector('.cal')
    await forecastChecks(page, theme)
    await shot(page, theme, 'study-lobby')
    await historyChecks(page, theme)

    await page.getByRole('button', { name: /^Start session/ }).click()
    await page.waitForSelector('.session-progress')
    const track = await box(page.locator('.session-progress-track'))
    check(!!track && track.width > 0 && track.height > 0, `${theme}: progress track visible on the first card (${track && `${track.width}x${track.height}`})`)
    const studyText = await page.locator('.session-progress-text').textContent()
    check(/^Question 1 of \d+$/.test(studyText), `${theme}: study tracker reads "Question 1 of n" beside the bar ("${studyText}")`)
    await shot(page, theme, 'study-card')

    // 1: free text, correct.
    await answerFree(page, "It makes ATP, the cell's energy currency.")
    await shot(page, theme, 'study-correct')
    await next(page)
    // 2: free text, a misconception: comes back later as a Retry.
    await answerFree(page, "I think it's the ribosome.")
    await shot(page, theme, 'study-wrong')
    await next(page)
    // 3: multiple choice.
    await page.waitForSelector('.mcq-choices')
    await shot(page, theme, 'study-mcq')
    await page.locator('.mcq-choice', { hasText: 'tRNA' }).click()
    await page.getByRole('button', { name: /^Submit/ }).click()
    await page.waitForSelector('.mcq-choice.correct')
    await next(page)
    // 4: the missed card again.
    const retry = page.locator('.badge', { hasText: 'Retry' })
    check((await retry.count()) === 1, `${theme}: missed card returns with a Retry badge`)
    await shot(page, theme, 'study-retry')
    await answerFree(page, 'The nucleus.')
    await next(page)

    await page.waitForSelector('text=Session complete')
    await shot(page, theme, 'study-summary')

    const examMarked = await examChecks(app, page, theme)

    // A link the app would open in the browser: in e2e it must be recorded, never opened.
    await page.evaluate(() => window.open('https://example.invalid/e2e-external-link'))
    const readProbe = () =>
      app.evaluate(() => {
        const p = globalThis.__vivaRecallE2e
        return p ? { blocked: p.blocked, markerCalls: p.markerCalls(), llmCalls: p.llmCalls() } : null
      })
    // The window-open request reaches the main process asynchronously: poll until it shows up (or 2 s pass).
    let probe = await readProbe()
    for (let k = 0; k < 40 && probe && !probe.blocked.some((b) => b.via === 'external'); k++) {
      await new Promise((r) => setTimeout(r, 50))
      probe = await readProbe()
    }
    check(!!probe, `${theme}: e2e switch active in the main process`)
    const external = probe?.blocked.filter((b) => b.via === 'external') ?? []
    const outbound = probe?.blocked.filter((b) => b.via !== 'external') ?? []
    check(
      external.length === 1 && external[0].url === 'https://example.invalid/e2e-external-link',
      `${theme}: external link recorded, not opened (${external.map((b) => b.url).join(', ') || 'none recorded'})`
    )
    check(outbound.length === 0, `${theme}: no outbound requests${outbound.length ? `: ${outbound.map((b) => `${b.via} ${b.url}`).join(', ')}` : ''}`)
    check(probe?.markerCalls === 3 + examMarked, `${theme}: stub marker marked the ${3 + examMarked} free-text answers (${probe?.markerCalls})`)
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
}

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
try {
  for (const theme of THEMES) await run(theme)
} catch (e) {
  failures.push(`run aborted: ${e.message}`)
  console.error(e)
}
const written = readdirSync(out).sort()
console.log(`\n${written.length} screenshots in ${out}:`)
for (const f of written) console.log(`  ${f}`)
const expected = THEMES.flatMap((t) => EXPECTED_SHOTS.map((n) => `${t}-${n}.png`)).sort()
const missing = expected.filter((f) => !written.includes(f))
const unexpected = written.filter((f) => !expected.includes(f))
check(missing.length === 0, `every expected screenshot was written${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`)
check(unexpected.length === 0, `no unexpected screenshots${unexpected.length ? ` (unexpected: ${unexpected.join(', ')})` : ''}`)
if (failures.length) {
  console.log(`\n${failures.length} failure(s):`)
  for (const f of failures) console.log(`  - ${f}`)
  process.exit(1)
}
console.log('\ne2e passed')
