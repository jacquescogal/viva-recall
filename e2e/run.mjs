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
  'shortcuts-help',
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
  'exam-review-dispute',
  'exam-not-answered'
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
  // Keyboard: focus today's cell and press ↑ (weeks are columns, so ↑ is the previous day); the shot shows the ring
  // and the detail line.
  await page.locator('.heat-day.today').focus()
  const todayDate = await page.locator('.heat-day.today').getAttribute('data-date')
  await page.keyboard.press('ArrowUp')
  const focused = await page.evaluate(() => ({
    date: document.activeElement?.getAttribute('data-date') ?? '',
    label: document.activeElement?.getAttribute('aria-label') ?? '',
    outline: getComputedStyle(document.activeElement).outlineStyle,
    detail: document.querySelector('.heat-detail')?.textContent ?? ''
  }))
  const yesterday = new Date(Date.parse(`${todayDate}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  check(
    focused.date === yesterday && !!focused.label && focused.detail === focused.label && focused.outline !== 'none',
    `${theme}: ArrowUp in the heatmap focuses the previous day (${focused.date}, expected ${yesterday}) with a ring and spells it out ("${focused.detail}" for "${focused.label}", outline ${focused.outline})`
  )
  await shot(page, theme, 'study-history')
  await page.evaluate(() => document.activeElement?.blur())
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

/** Chooses "Na", the right option of the exam deck's one multiple-choice card (its options are shuffled). */
const chooseNa = (page) => page.getByRole('radio', { name: /Na$/ }).click()

/** Answers the exam question shown and saves it; true when it was free text (the marker will see it at submit). */
async function answerExamQuestion(page) {
  const free = (await page.locator('.mcq-choices').count()) === 0
  if (free) await page.locator('.panel textarea').fill('The nucleus.')
  else await chooseNa(page)
  await page.getByRole('button', { name: /^Save/ }).click()
  return free
}

/** On the exam setup screen: choose only the seeded "Exam practice" deck (1 multiple-choice, 2 free-text cards). */
async function chooseExamDeck(page) {
  const chips = page.locator('.picker-button .chip')
  if ((await chips.count()) === 1 && (await chips.first().textContent()).includes('Exam practice')) return
  for (let n = await chips.count(); n > 0; n--) await page.locator('.picker-button .chip-x').first().click()
  await page.locator('.picker-button').click()
  await page.getByRole('option', { name: 'Exam practice' }).click()
  await page.keyboard.press('Escape')
  const chosen = await page.locator('.picker-button .chip').allTextContents()
  check(chosen.length === 1 && chosen[0].includes('Exam practice'), `exam setup uses the "Exam practice" deck (${chosen.join(', ') || 'none'})`)
}

/**
 * Waits until the marking screen is still: every mark's animation (animationend) and the progress fill's
 * transition (transitionend) have finished. Read through getAnimations(), so one that ended before the wait
 * started doesn't hang it; gives up after 3 s. True when nothing was left running.
 */
const marksSettled = (page) =>
  page.evaluate(async () => {
    const running = () => [...document.querySelectorAll('.exam-mark, .session-progress-fill')].flatMap((el) => el.getAnimations())
    const pending = running().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity)
    await Promise.race([Promise.all(pending.map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 3000))])
    return running().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity)
  })

const markerCalls = (app) => app.evaluate(() => globalThis.__vivaRecallE2e?.markerCalls() ?? null)

/**
 * A 3-question exam with deferred marking: answer question 1, check and shoot the shared tracker on
 * question 2 (1/3 filled, "Question 2 of 3"); open the navigator and shoot it; jump to question 3 with the
 * keyboard, flag it, answer it and question 2; shoot the review step; check the marker saw nothing yet;
 * hold the stub marker and submit (confirming the flag): shoot the marking screen with the free-text answers
 * still "marking…", release, shoot it finished, check reduced motion stops its animations, open the results
 * and check every free-text answer was marked once. The exam uses the seeded "Exam practice" deck, so it
 * always has 1 multiple-choice and 2 free-text questions (in random order); returns how many free-text answers
 * the marker saw (2).
 */
async function examChecks(app, page, theme) {
  const before = await markerCalls(app)
  await nav(page, 'Exam')
  await chooseExamDeck(page)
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
  const progress = await page.locator('.session-progress-text').textContent()
  check(
    free === 2 && pending === 2 && settled === 1 && held && progress === '1 of 3 answers marked',
    `${theme}: marking screen shows the 2 free-text answers marking and the multiple-choice one marked (${free} free text; ${pending} marking, ${settled} marked, "${progress}", See results ${held ? 'disabled' : 'enabled'})`
  )
  await shot(page, theme, 'exam-marking')
  await app.evaluate(() => globalThis.__vivaRecallE2e.releaseMarker())
  await page.locator('button:not([disabled])', { hasText: 'See results' }).waitFor()
  const marked = await page.locator('.exam-mark.settled').count()
  const tally = await page.locator('.exam-tally').textContent()
  const tallied = await page.locator('.exam-tally-item').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  // "The nucleus." is right for the atom card and wrong for the photosynthesis one; "Na" is right.
  check(tallied.join(', ') === '2 correct, 1 wrong', `${theme}: the tally reads 2 correct, 1 wrong (${tallied.join(', ')})`)
  check(marked === 3 && (await page.locator('.exam-mark.pending').count()) === 0, `${theme}: every question shows its mark (${marked}; tally "${tally}")`)
  const motion = () =>
    page.evaluate(() => ({
      mark: getComputedStyle(document.querySelector('.exam-mark.settled')).animationName,
      fill: getComputedStyle(document.querySelector('.session-progress-fill')).transitionDuration
    }))
  const finalText = await page.locator('.session-progress-text').textContent()
  check(finalText === '3 of 3 answers marked', `${theme}: marking progress reads "3 of 3 answers marked" ("${finalText}")`)
  const moving = await motion()
  check(await marksSettled(page), `${theme}: the progress fill's transition and the marks' animations ended before "exam-marked"`)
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
  check(after === before + 2, `${theme}: the marker was asked exactly twice, for the 2 free-text exam answers (${before} → ${after})`)
  await examReviewChecks(page, theme, free)
  await notAnsweredChecks(app, page, theme)
  return free
}

/**
 * A second 3-question exam on the same deck that answers only the multiple-choice question: on submit the two
 * free-text questions show the muted "not answered" mark (not ✗), the progress reads out of the 1 answered
 * question, the tally counts "2 not answered" on its own, and the marker is never asked. Shot "exam-not-answered".
 */
async function notAnsweredChecks(app, page, theme) {
  const before = await markerCalls(app)
  // From the first exam's results, Back returns to exam setup.
  await page.getByRole('button', { name: /^Back/ }).click()
  await page.getByRole('button', { name: /^Start exam/ }).waitFor()
  await chooseExamDeck(page)
  await page.locator('label', { hasText: 'Questions' }).locator('input').fill('3')
  await page.getByRole('button', { name: /^Start exam/ }).click()
  await page.getByRole('progressbar', { name: 'Exam progress' }).waitFor()
  for (let k = 0; k < 3; k++) {
    if (await page.locator('.mcq-choices').count()) {
      await chooseNa(page)
      await page.getByRole('button', { name: /^Save/ }).click()
      // The next unanswered question is free text.
      await page.locator('.panel textarea').waitFor()
      break
    }
    const shown = await page.locator('.question').textContent()
    await page.getByRole('button', { name: 'Skip for now' }).click()
    await page.waitForFunction((q) => document.querySelector('.question')?.textContent !== q, shown)
  }
  await page.getByRole('button', { name: 'Finish' }).click()
  await page.getByRole('heading', { name: 'Review' }).waitFor()
  await page.getByRole('button', { name: 'Submit exam' }).click()
  await page.locator('.confirm').getByRole('button', { name: 'Submit exam' }).click()
  await page.getByRole('heading', { name: 'Marking' }).waitFor()
  await page.locator('button:not([disabled])', { hasText: 'See results' }).waitFor()
  const labels = await page.locator('.exam-mark').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  const glyphs = await page.locator('.exam-mark.muted').allTextContents()
  const progress = await page.locator('.session-progress-text').textContent()
  const notAnswered = await page.getByRole('img', { name: '2 not answered' }).count()
  check(
    labels.filter((l) => l === 'not answered').length === 2 && labels.filter((l) => l === 'correct').length === 1,
    `${theme}: the 2 unanswered questions show "not answered" and the answered one its mark (${labels.join(', ')})`
  )
  check(glyphs.length === 2 && glyphs.every((g) => g === '–'), `${theme}: not-answered marks are a muted – (${glyphs.join(' ')})`)
  check(progress === '1 of 1 answers marked', `${theme}: marking progress counts only the answered question ("${progress}")`)
  check(notAnswered === 1, `${theme}: the tally shows "2 not answered" on its own (${await page.locator('.exam-tally').textContent()})`)
  check((await markerCalls(app)) === before, `${theme}: no marker call for an exam with no free-text answer`)
  check(await marksSettled(page), `${theme}: marks settled before "exam-not-answered"`)
  await shot(page, theme, 'exam-not-answered')
  await page.getByRole('button', { name: /See results/ }).click()
  await page.getByRole('heading', { name: 'Exam results' }).waitFor()
  const badges = await page.locator('.exam-results .badge').allTextContents()
  const muted = await page.locator('.exam-results .badge.muted', { hasText: 'not answered' }).count()
  check(
    muted === 2 && !badges.includes('wrong'),
    `${theme}: results show the 2 unanswered questions as a muted "not answered", not wrong (${badges.join(', ')})`
  )
}

/**
 * From the results, Review questions: every question again with its verdict and correct answer. Moves to the
 * first free-text question (the question order is random) and shoots it with its Dispute action; Dispute opens the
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

/**
 * App-wide keyboard foundation, from Settings: a keyboard-focused sidebar button shows a solid ring (Highlight under
 * forced colours); ⌘/Ctrl+1 opens the Library with focus on its heading; '?' opens the shortcuts help (shot), Tab
 * stays inside it, and Esc closes it and gives focus back to the sidebar button; on a card page, Tab reaches a tab
 * button, which shows the same ring. Ends back on Settings.
 */
async function keyboardChecks(page, theme) {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const ring = () =>
    page.evaluate(() => {
      const el = document.activeElement
      const s = getComputedStyle(el)
      return { text: el.textContent, visible: el.matches(':focus-visible'), style: s.outlineStyle, width: s.outlineWidth, color: s.outlineColor }
    })
  // Keyboard focus onto the sidebar: Shift+Tab from the Settings heading's first control walks back into the nav.
  const settings = page.locator('nav.nav > button', { hasText: 'Settings' })
  await settings.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  /** The focused element shows a solid 2px keyboard ring, and Highlight under forced colours. */
  const ringChecks = async (what, text) => {
    const r = await ring()
    check(
      r.text === text && r.visible && r.style === 'solid' && r.width === '2px',
      `${theme}: keyboard-focused ${what} shows a focus ring (${JSON.stringify(r)})`
    )
    await page.emulateMedia({ forcedColors: 'active' })
    const forced = await ring()
    // Highlight as this forced palette resolves it.
    const highlight = await page.evaluate(() => {
      const probe = document.createElement('div')
      probe.style.color = 'Highlight'
      document.body.append(probe)
      const c = getComputedStyle(probe).color
      probe.remove()
      return c
    })
    await page.emulateMedia({ forcedColors: 'none' })
    check(forced.style === 'solid' && forced.color === highlight, `${theme}/forced-colors: ${what} focus ring uses Highlight (${forced.color} vs ${highlight})`)
  }
  await ringChecks('sidebar button', 'Settings')
  const current = await page.locator('nav.nav > button[aria-current="page"]').allTextContents()
  check(current.length === 1 && current[0] === 'Settings', `${theme}: only the Settings sidebar button is the current page (${JSON.stringify(current)})`)

  await page.keyboard.press(`${mod}+1`)
  await page.waitForSelector('.deck-nav')
  await page.waitForFunction(() => document.activeElement?.tagName === 'H1' || document.activeElement?.tagName === 'MAIN')
  const landed = await page.evaluate(() => ({ tag: document.activeElement.tagName, text: document.activeElement.textContent.slice(0, 40) }))
  check(landed.tag === 'H1', `${theme}: ${mod}+1 opens the Library with focus on its heading (${JSON.stringify(landed)})`)

  await settings.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Slash')
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await dialog.waitFor()
  const inside = []
  for (let k = 0; k < 3; k++) {
    inside.push(await dialog.evaluate((d) => d.contains(document.activeElement)))
    await page.keyboard.press('Tab')
  }
  check(inside.every(Boolean), `${theme}: focus stays inside the shortcuts help while tabbing (${inside.join(', ')})`)
  const fits = await dialog.evaluate((d) => {
    const r = d.getBoundingClientRect()
    return r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth
  })
  check(fits, `${theme}: shortcuts help fits in the window`)
  await shot(page, theme, 'shortcuts-help')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  const back = await page.evaluate(() => document.activeElement?.textContent)
  check(back === 'Settings', `${theme}: Esc closes the help and returns focus to the Settings sidebar button ("${back}")`)

  // A card page's tab strip, reached with Tab only from the card's heading (focused on opening the card).
  await page.locator('tr.clickable', { hasText: 'What is an allele?' }).click()
  await page.waitForSelector('.tabs button')
  await page.waitForFunction(() => document.activeElement?.tagName === 'H1')
  let onTab = false
  for (let k = 0; k < 60 && !onTab; k++) {
    await page.keyboard.press('Tab')
    onTab = await page.evaluate(() => !!document.activeElement?.matches('.tabs button'))
  }
  check(onTab, `${theme}: Tab reaches the card page's tab strip`)
  if (onTab) await ringChecks('tab button', await page.evaluate(() => document.activeElement.textContent))

  await nav(page, 'Settings')
  await page.getByRole('heading', { name: 'Settings', level: 1 }).waitFor()
}

/**
 * Settings from the keyboard: Tab from the theme bar to Save settings reaches each control once, the radio bars as
 * one stop each, and every control shows a solid 2px ring (a radio's ring is drawn on its segment).
 */
async function settingsKeyboardChecks(page, theme) {
  // Shift+Tab then Tab: the theme bar gets focus from the keyboard (the theme was picked with the mouse above).
  await page.locator('.theme-control input[type="radio"]:checked').focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  const walk = []
  for (let k = 0; k < 30; k++) {
    const r = await page.evaluate(() => {
      const el = document.activeElement
      const ringed = el.matches('.segment-input') ? el.closest('.segment') : el
      const s = getComputedStyle(ringed)
      const name = el.matches('input[type="radio"]') ? `radio:${el.name}` : (el.labels?.[0]?.textContent ?? el.textContent ?? '').trim().slice(0, 30)
      return { name, ring: s.outlineStyle === 'solid' && s.outlineWidth === '2px' }
    })
    walk.push(r)
    if (r.name === 'Save settings') break
    await page.keyboard.press('Tab')
  }
  const names = walk.map((w) => w.name)
  check(names.at(-1) === 'Save settings', `${theme}/settings: Tab from the theme bar reaches Save settings (${names.join(' > ')})`)
  check(new Set(names).size === names.length, `${theme}/settings: each control is reached once (${names.join(' > ')})`)
  check(names[0] === 'radio:theme' && names[1] === 'radio:marker-kind', `${theme}/settings: the theme bar then the marker bar come first, one stop each`)
  const unringed = walk.filter((w) => !w.ring).map((w) => w.name)
  check(unringed.length === 0, `${theme}/settings: every control reached with Tab shows a focus ring (${JSON.stringify(unringed)})`)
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

    await settingsKeyboardChecks(page, theme)
    await keyboardChecks(page, theme)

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
    // Two cards mention the nucleus: Cells' DNA card and the Exam practice atom card.
    await page.getByRole('heading', { name: /^Cards · 2 of \d+$/ }).waitFor()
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
