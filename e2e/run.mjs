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
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, readdirSync, writeFileSync } from 'node:fs'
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
  'settings-daily-limits',
  'settings-scheduling',
  'settings-autosave',
  'settings-backups',
  'settings-backups-restore-notice',
  'library-restore-notice',
  'shortcuts-help',
  'library',
  'library-deck',
  'library-deck-delete',
  'library-deck-study-options',
  'library-deck-retention',
  'library-deck-exam-planner',
  'library-search',
  'library-card-search',
  'library-tag-filter',
  'library-bulk-tag',
  'write-free-text',
  'write-mcq',
  'write-from-notes',
  'write-from-file',
  'write-radio-focus',
  'card-variants',
  'card-variants-stale',
  'study-lobby-forecast-selected',
  'study-lobby',
  'study-history',
  'study-lobby-limits',
  'study-card',
  'study-correct',
  'study-session-tools',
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
  'exam-not-answered',
  'card-suspended',
  'library-suspended',
  'keyboard-help',
  'keyboard-focus-ring',
  'settings-leeches',
  'library-leech',
  'card-leech',
  'library-import-tags',
  'card-tags',
  'card-maths',
  'study-maths',
  'card-image',
  'card-image-missing',
  'write-image-preview',
  'study-answer-image',
  'library-package-preview',
  'library-package-error',
  'exam-setup',
  'exam-past-exams',
  'exam-results-review',
  'study-manual-rating',
  'study-ended-early',
  'setup-wizard',
  'calibration'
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

/**
 * Import preview of a plain-text note export whose header lines name a tags column (the screenshot), then the Tags
 * column choice changed with the arrow keys alone: the preview follows it, focus stays on it, and the panel's Tab
 * order is the same afterwards. Nothing is imported; the panel is closed again.
 */
async function importTagsChecks(page, theme) {
  const long = 'x'.repeat(41)
  const text = [
    '#separator:tab',
    '#html:false',
    '#deck column:1',
    '#tags column:4',
    'Biology::Imported\tWhich organelle packages proteins for export?\tThe Golgi apparatus\tbio ch-4',
    `Biology::Imported\tWhat does a lysosome digest?\tWorn-out organelles and food particles\tbio ch-5 ${long}`
  ].join('\n')
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByLabel('File to import').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from(text) })
  const summary = page.locator('p', { hasText: /tags? to import/ })
  await summary.waitFor()
  // The select's accessible name includes its selected option, so find it by its wrapping label.
  const tags = page.locator('label.inline', { hasText: /^Tags/ }).locator('select')
  const first = await summary.textContent()
  check(
    (await tags.inputValue()) === '3' && first.startsWith('3 tags to import') && first.includes('1 tag dropped'),
    `${theme}: the export's tags column is mapped, with 3 tags to import and 1 dropped ("${first}")`
  )
  check((await page.getByRole('cell', { name: 'bio ch-4' }).count()) === 1, `${theme}: the sample shows a card's tags`)
  const cardsLine = await page.locator('p', { hasText: /cards? to import/ }).first().textContent()
  check(cardsLine.startsWith('2 cards to import') && !cardsLine.includes('Skipped'), `${theme}: the preview counts the cards to import ("${cardsLine}")`)
  await shot(page, theme, 'library-import-tags')

  const tabStops = async () => {
    await page.getByRole('button', { name: 'Choose CSV or text file…' }).focus()
    const seen = []
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab')
      seen.push(await page.evaluate(() => {
        const el = document.activeElement
        return `${el.tagName.toLowerCase()}:${el.closest('label')?.firstChild?.textContent ?? el.textContent}`
      }))
    }
    return seen.join(' | ')
  }
  const before = await tabStops()
  await tags.focus()
  await page.keyboard.press('ArrowUp')
  await page.locator('p', { hasText: /^\d+ tags? to import/ }).filter({ hasNotText: first }).waitFor()
  const moved = await summary.textContent()
  check((await tags.inputValue()) === '2', `${theme}: ArrowUp on the Tags choice maps column 3 for tags ("${moved}")`)
  check(await tags.evaluate((el) => el === document.activeElement), `${theme}: focus stays on the Tags choice after the preview updates`)
  await page.keyboard.press('ArrowDown')
  await page.locator('p', { hasText: first }).waitFor()
  check((await tabStops()) === before, `${theme}: the import panel's Tab order is unchanged after a keyboard tags change (${before})`)
  await page.locator('.form-panel').getByRole('button', { name: 'Close', exact: true }).click()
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

/**
 * Daily limits: a temporary top-level deck of 5 new multiple-choice cards with a new-card limit of 2 stands in for an
 * import, so 3 new cards are held back. The lobby says so, today's forecast cell names them, and "Study them anyway"
 * (Tab from Start session, then Enter) starts a session of every due card with the "Beyond daily limits" badge. The
 * deck is deleted afterwards, so the rest of the flow sees the fixture as before. (The fixture's own due cards are
 * all being learned, which limits never hold back.)
 */
async function limitsChecks(page, theme) {
  const deckId = await page.evaluate(async () => {
    const deck = await window.api.invoke('decks:create', ['Imported', null])
    if (!deck?.id) throw new Error(`decks:create: ${JSON.stringify(deck)}`)
    for (let n = 1; n <= 5; n++) {
      const options = ['A', 'B', 'C', 'D'].map((x, k) => ({ text: `${x}${n}`, correct: k === 0 }))
      const card = await window.api.invoke('cards:createMcq', [deck.id, `Imported question ${n}?`, options])
      if (!card?.id) throw new Error(`cards:createMcq: ${JSON.stringify(card)}`)
    }
    await window.api.invoke('decks:setLimits', [deck.id, { newPerDay: 2, reviewsPerDay: null }])
    return deck.id
  })
  const held = page.getByTestId('held-back')
  await held.waitFor()
  await page.waitForSelector('.cal:not([aria-busy])')
  const counts = (await page.getByTestId('lobby-counts').textContent()) ?? ''
  const m = /^(\d+) to study today · (\d+) due/.exec(counts)
  const due = m ? Number(m[2]) : 0
  check(!!m && Number(m[1]) === due - 3, `${theme}/study-lobby-limits: lobby reads "N to study today · M due", 3 fewer to study ("${counts}")`)
  const heldText = (await held.textContent()) ?? ''
  check(
    heldText.startsWith('3 new cards held back by daily limits. Each deck has its own daily limit'),
    `${theme}/study-lobby-limits: held-back line says what and which limit ("${heldText}")`
  )
  const todayLabel = (await page.locator('.cal-day.today').getAttribute('aria-label')) ?? ''
  check(todayLabel.endsWith(', 3 held back by daily limits'), `${theme}/study-lobby-limits: today's forecast cell names the held-back cards ("${todayLabel}")`)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole('button', { name: /^Start session/ }).focus()
  await shot(page, theme, 'study-lobby-limits')

  await page.keyboard.press('Tab')
  const tabbed = await page.evaluate(() => document.activeElement?.textContent ?? '')
  check(tabbed === 'Study them anyway', `${theme}/study-lobby-limits: Tab from Start session reaches Study them anyway ("${tabbed}")`)
  await page.keyboard.press('Enter')
  await page.waitForSelector('.session-progress')
  const badge = await page.getByText('Beyond daily limits').count()
  const tracker = (await page.locator('.session-progress-text').textContent()) ?? ''
  check(badge === 1 && tracker === `Question 1 of ${due}`, `${theme}/study-lobby-limits: Study them anyway queues all ${due} due cards with the badge ("${tracker}", badge ${badge})`)

  // Back to the fixture's own lobby for the rest of the flow.
  await page.evaluate((id) => window.api.invoke('decks:delete', [id, { mode: 'delete_cards' }]), deckId)
  await nav(page, 'Library')
  await nav(page, 'Study')
  await page.waitForSelector('.cal:not([aria-busy])')
  await page.getByTestId('lobby-counts').waitFor()
  check((await held.count()) === 0, `${theme}: nothing is held back once the stand-in import is deleted`)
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
    free === 2 && pending === 2 && settled === 1 && held && progress === 'Marked 1 of 3 answers',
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
  check(finalText === 'Marked 3 of 3 answers', `${theme}: marking progress reads "Marked 3 of 3 answers" ("${finalText}")`)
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
    labels.filter((l) => l === 'Not answered').length === 2 && labels.filter((l) => l === 'Correct').length === 1,
    `${theme}: the 2 unanswered questions show "Not answered" and the answered one its mark (${labels.join(', ')})`
  )
  check(glyphs.length === 2 && glyphs.every((g) => g === '–'), `${theme}: not-answered marks are a muted – (${glyphs.join(' ')})`)
  check(progress === 'Marked 1 of 1 answer · 2 not answered', `${theme}: marking progress counts only the answered question ("${progress}")`)
  check(notAnswered === 1, `${theme}: the tally shows "2 not answered" on its own (${await page.locator('.exam-tally').textContent()})`)
  check((await markerCalls(app)) === before, `${theme}: no marker call for an exam with no free-text answer`)
  check(await marksSettled(page), `${theme}: marks settled before "exam-not-answered"`)
  await shot(page, theme, 'exam-not-answered')
  await page.getByRole('button', { name: /See results/ }).click()
  await page.getByRole('heading', { name: 'Exam results' }).waitFor()
  const badges = await page.locator('.exam-results .badge').allTextContents()
  const muted = await page.locator('.exam-results .badge.muted', { hasText: 'Not answered' }).count()
  check(
    muted === 2 && !badges.includes('Wrong'),
    `${theme}: results show the 2 unanswered questions as a muted "Not answered", not wrong (${badges.join(', ')})`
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
  const values = await page.locator('.exam-reviewed-facts dd').allTextContents()
  // A Reason row shows only when the mark has a reason, so every row shown has a value.
  check(
    facts.includes('Correct answer') && values.every((v) => v.trim() !== ''),
    `${theme}: review mode shows the correct answer, and no empty row (${facts.map((f, i) => `${f}: ${values[i]}`).join(' | ')})`
  )
  check((await dispute.count()) === (free > 0 ? 1 : 0), `${theme}: review offers Dispute on a free-text answer only (${free} free text, on ${shown})`)
  // The finished exam's review of a question: score, tracker, facts and its Previous / Next / Dispute row.
  await shot(page, theme, 'exam-results-review')
  if (free === 0) await shot(page, theme, 'exam-review-dispute')
  if (free > 0) {
    await dispute.click()
    await page.getByRole('heading', { name: 'Dispute a mark' }).waitFor()
    check((await page.getByText('Your exam answer').count()) === 1, `${theme}: the appeal chat opens on the exam answer`)
    // The dispute form itself: the exam answer being disputed, and the reply box.
    await page.getByRole('textbox').first().waitFor()
    await shot(page, theme, 'exam-review-dispute')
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
 * Settings from the keyboard: Tab from the theme bar to the last backup's Restore… reaches each control once, the radio
 * bars as one stop each, and every control shows a solid 2px ring (a radio's ring is drawn on its segment). There is no
 * Save settings: each setting saves when changed.
 */
async function settingsKeyboardChecks(page, theme) {
  // Shift+Tab then Tab: the theme bar gets focus from the keyboard (the theme was picked with the mouse above).
  await page.locator('.theme-control input[type="radio"]:checked').focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  const walk = []
  for (let k = 0; k < 45; k++) {
    const r = await page.evaluate(() => {
      const el = document.activeElement
      if (!el?.closest('.settings-screen')) return null
      const ringed = el.matches('.segment-input') ? el.closest('.segment') : el
      const s = getComputedStyle(ringed)
      const base = el.matches('input[type="radio"]') ? `radio:${el.name}` : (el.labels?.[0]?.textContent ?? el.textContent ?? '').trim().slice(0, 30)
      // Each backup row has its own Restore… button: name it by its row so the once-each check holds.
      const row = el.closest('[data-backup]')
      const name = row ? `${base} ${row.getAttribute('data-backup')}` : base
      return { name, ring: s.outlineStyle === 'solid' && s.outlineWidth === '2px' }
    })
    // Past the last control, focus leaves the Settings page.
    if (!r) break
    walk.push(r)
    await page.keyboard.press('Tab')
  }
  const names = walk.map((w) => w.name)
  check(
    names.at(-1)?.startsWith('Restore… study-') && !(await page.getByRole('button', { name: 'Save settings' }).count()),
    `${theme}/settings: Tab from the theme bar ends on the last backup's Restore…, with no Save settings (${names.join(' > ')})`
  )
  check(new Set(names).size === names.length, `${theme}/settings: each control is reached once (${names.join(' > ')})`)
  check(
    names[0] === 'radio:theme' &&
      names[1] === 'New cards per day' &&
      names[2] === 'Reviews per day' &&
      names[3] === 'Desired retention (%)' &&
      names[4] === 'Maximum interval (days)' &&
      names[5] === 'Fuzz due dates' &&
      names[6] === 'Leech threshold' &&
      names[7] === 'Suspend leeches automatically' &&
      names[8] === 'radio:marker-kind',
    `${theme}/settings: the theme bar, the two daily limit fields, the three scheduling controls, the two leech controls, then the marker bar come first, one stop each`
  )
  const unringed = walk.filter((w) => !w.ring).map((w) => w.name)
  check(unringed.length === 0, `${theme}/settings: every control reached with Tab shows a focus ring (${JSON.stringify(unringed)})`)
  const at = (name) => names.findIndex((n) => n.startsWith(name))
  const order = ['Test connections', 'Keep daily backups for', 'Back up now', 'Restore from file…', 'Open backups folder', 'Restore… study-'].map(at)
  check(
    order.every((i, k) => i >= 0 && (k === 0 || i > order[k - 1])),
    `${theme}/settings: the Backups controls come after Test connections, in order (${JSON.stringify(order)})`
  )
}

/**
 * Settings Backups from the keyboard: Back up now adds a Manual row and keeps focus; Restore… opens a dialog naming the
 * backup's date with focus on Cancel, and Esc closes it back onto that row's button (nothing is restored in e2e);
 * Open backups folder is recorded by the e2e switch, never opened.
 */
async function backupsChecks(app, page, theme, userData) {
  const panel = page.locator('.panel', { has: page.getByRole('heading', { name: 'Backups', level: 3 }) })
  const rows = panel.locator('tbody tr')
  const before = await rows.count()
  const backUp = panel.getByRole('button', { name: 'Back up now' })
  await backUp.focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(
    (n) => document.querySelectorAll('.backups-table tbody tr').length > n,
    before
  )
  const first = rows.first()
  check((await first.locator('td').nth(1).textContent()) === 'Manual', `${theme}/backups: Back up now adds a Manual row at the top`)
  const announced = await panel.locator('[role="status"]').allTextContents()
  check(announced.some((t) => t.startsWith('Backup created:')), `${theme}/backups: the new backup is announced (${JSON.stringify(announced)})`)
  check(await backUp.evaluate((el) => el === document.activeElement), `${theme}/backups: focus stays on Back up now`)
  await panel.scrollIntoViewIfNeeded()
  await shot(page, theme, 'settings-backups')

  const restore = first.getByRole('button', { name: 'Restore…' })
  const date = await first.locator('td').first().textContent()
  await restore.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  const title = await dialog.getByRole('heading').textContent()
  check(title === `Restore the backup from ${date}?`, `${theme}/backups: the restore dialog names the backup's date (${title})`)
  check(
    await dialog.getByRole('button', { name: 'Cancel' }).evaluate((el) => el === document.activeElement),
    `${theme}/backups: the restore dialog opens with focus on Cancel`
  )
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  check(await restore.evaluate((el) => el === document.activeElement), `${theme}/backups: Esc closes the dialog back onto that row's Restore…`)

  await panel.getByRole('button', { name: 'Open backups folder' }).click()
  const want = join(userData, 'backups')
  let opened = []
  for (let k = 0; k < 40 && !opened.includes(want); k++) {
    opened = await app.evaluate(() => globalThis.__vivaRecallE2e?.opened ?? [])
    if (!opened.includes(want)) await new Promise((r) => setTimeout(r, 50))
  }
  check(opened.length === 1 && opened[0] === want, `${theme}/backups: Open backups folder is recorded, not opened (${JSON.stringify(opened)})`)

  // Restore from file… opens no native dialog in e2e: the pick is recorded and answers as cancelled.
  await panel.getByRole('button', { name: 'Restore from file…' }).click()
  let picks = 0
  for (let k = 0; k < 40 && picks === 0; k++) {
    picks = await app.evaluate(() => globalThis.__vivaRecallE2e?.filePicks() ?? 0)
    if (!picks) await new Promise((r) => setTimeout(r, 50))
  }
  check(picks === 1 && (await page.getByRole('dialog').count()) === 0, `${theme}/backups: Restore from file… opens no file dialog in e2e (${picks} pick)`)
  const relaunches = await app.evaluate(() => globalThis.__vivaRecallE2e?.relaunches() ?? -1)
  check(relaunches === 0, `${theme}/backups: the app never restarted (${relaunches})`)
}

/**
 * After a restore that could not find some images (T-098): Settings › Backups says how many, and Dismiss from the
 * keyboard removes the message for good with focus on Back up now. The notice file a restore writes is planted here,
 * since nothing is restored in e2e.
 */
async function restoreNoticeChecks(page, theme, userData) {
  const noticeFile = join(userData, 'study.db.restore-notice.json')
  writeFileSync(noticeFile, JSON.stringify({ at: new Date().toISOString(), missingImages: 3 }))
  // Leaving and coming back reloads the panel.
  await nav(page, 'Library')
  await page.waitForSelector('.deck-nav')
  await nav(page, 'Settings')
  const panel = page.locator('.panel', { has: page.getByRole('heading', { name: 'Backups', level: 3 }) })
  const text = panel.getByText(/^3 images in this backup could not be found/)
  await text.waitFor()
  await panel.scrollIntoViewIfNeeded()
  await shot(page, theme, 'settings-backups-restore-notice')
  await panel.getByRole('button', { name: 'Open backups folder' }).focus()
  await page.keyboard.press('Tab')
  const dismiss = panel.getByRole('button', { name: 'Dismiss' })
  check(await dismiss.evaluate((el) => el === document.activeElement), `${theme}/backups: Tab from Open backups folder reaches Dismiss`)
  await page.keyboard.press('Enter')
  await text.waitFor({ state: 'detached' })
  check(
    await panel.getByRole('button', { name: 'Back up now' }).evaluate((el) => el === document.activeElement),
    `${theme}/backups: dismissing the missing-images message moves focus to Back up now`
  )
  check(!existsSync(noticeFile), `${theme}/backups: a dismissed missing-images message is forgotten`)
}

/**
 * The same notice on the Library, the screen the app opens on (T-121): shown and announced when the Library shows,
 * without taking focus or leaving the Library; Dismiss from the keyboard forgets it everywhere and puts focus on the
 * Library's heading. Planted like above; the Library reads it whenever it shows, as it does when the app opens.
 */
async function libraryRestoreNoticeChecks(page, theme, userData) {
  const noticeFile = join(userData, 'study.db.restore-notice.json')
  writeFileSync(noticeFile, JSON.stringify({ at: new Date().toISOString(), missingImages: 2 }))
  await nav(page, 'Library')
  await page.waitForSelector('.deck-nav')
  const notice = page.locator('.app-restore-notice')
  await notice.getByText(/^2 images in this backup could not be found/).waitFor()
  const heading = page.getByRole('heading', { level: 1 })
  check(
    (await page.locator('nav.nav > button[aria-current="page"]').textContent())?.startsWith('Library') &&
      !(await notice.evaluate((el) => el.contains(document.activeElement))),
    `${theme}/library: the restore notice shows on the Library without taking focus`
  )
  // Each announcement is its own entry in the region; the restore notice's is the latest.
  const announced = await page.getByTestId('app-announcement').locator(':scope > *').last().textContent()
  check(announced?.startsWith('2 images in this backup could not be found'), `${theme}/library: the restore notice is announced (${announced})`)
  await shot(page, theme, 'library-restore-notice')
  await notice.getByRole('button', { name: 'Dismiss' }).focus()
  await page.keyboard.press('Enter')
  await notice.waitFor({ state: 'detached' })
  check(await heading.evaluate((el) => el === document.activeElement), `${theme}/library: dismissing the restore notice puts focus on the Library heading`)
  check(!existsSync(noticeFile), `${theme}/library: a restore notice dismissed on the Library is forgotten`)
  await nav(page, 'Settings')
  const panel = page.locator('.panel', { has: page.getByRole('heading', { name: 'Backups', level: 3 }) })
  // The list loads with the notice, so once its rows show the notice would have too.
  await panel.locator('.backups-table tbody tr').first().waitFor()
  check((await panel.getByText(/could not be found/).count()) === 0, `${theme}/backups: a notice dismissed on the Library is gone from Settings too`)
}

/** Settings' Daily limits panel: the defaults shown, with the parent/subdeck explanation. */
async function dailyLimitSettingsChecks(page, theme) {
  const panel = page.locator('.panel', { has: page.getByRole('heading', { name: 'Daily limits' }) })
  await panel.scrollIntoViewIfNeeded()
  const values = [await page.getByRole('spinbutton', { name: 'New cards per day' }).inputValue(), await page.getByRole('spinbutton', { name: 'Reviews per day' }).inputValue()]
  check(values[0] === '30' && values[1] === '300', `${theme}/settings: Daily limits shows the 30 / 300 defaults (${values.join(' / ')})`)
  const explained = await panel.getByText(/a subdeck on its own uses only the subdeck's limits, not its parent's/).count()
  check(explained === 1, `${theme}/settings: Daily limits explains subdeck and parent limits`)
  await shot(page, theme, 'settings-daily-limits')
  await page.evaluate(() => document.querySelector('.main')?.scrollTo(0, 0))
}

/**
 * The workload estimate line a retention field describes itself with: whether the field's aria-describedby names it,
 * and whether it reads as a rough estimate (or says there isn't enough review history yet).
 */
async function workloadLine(page, field) {
  const line = page.locator('.workload-estimate')
  await line.filter({ hasNotText: 'Estimating' }).waitFor()
  const id = await line.getAttribute('id')
  const described = ((await field.getAttribute('aria-describedby')) ?? '').split(' ').includes(id)
  const text = (await line.textContent()) ?? ''
  const ok = /^(About|Under) .+ reviews\/day at \d+%.* \(rough estimate\)$/.test(text) || text.includes("there isn't enough review history yet")
  return { described, ok, text }
}

/**
 * Settings' Scheduling section: the defaults, the trade-off and future-only notes; a maximum interval of 0 is refused
 * inline and in the section's status when Enter would save it, then put back (nothing saved, the refusal gone).
 */
async function schedulingSettingsChecks(page, theme) {
  const panel = page.locator('.panel', { has: page.getByRole('heading', { name: 'Scheduling' }) })
  await panel.scrollIntoViewIfNeeded()
  const retention = page.getByRole('spinbutton', { name: 'Desired retention (%)' })
  const interval = page.getByRole('spinbutton', { name: 'Maximum interval (days)' })
  const fuzz = page.getByRole('checkbox', { name: 'Fuzz due dates' })
  const values = [await retention.inputValue(), await interval.inputValue(), await fuzz.isChecked()]
  check(values[0] === '90' && values[1] === '36500' && values[2] === true, `${theme}/settings: Scheduling shows 90% / 36500 days / fuzz on (${values.join(' / ')})`)
  const notes = [
    await panel.getByText(/Higher means you remember more but review more often/).count(),
    await panel.getByText(/Changes apply from each card's next review/).count()
  ]
  check(notes.every((n) => n === 1), `${theme}/settings: Scheduling explains the retention trade-off and that changes are future-only`)
  const estimate = await workloadLine(page, retention)
  check(estimate.described && estimate.ok, `${theme}/settings: the workload estimate is under Desired retention, as its description ("${estimate.text}")`)
  await shot(page, theme, 'settings-scheduling')

  await interval.fill('0')
  const inline = await panel.getByText('Enter a whole number of days from 1 to 36500.').count()
  await interval.press('Enter')
  const sectionStatus = panel.locator('.settings-saved')
  await sectionStatus.filter({ hasText: 'Not saved' }).waitFor()
  const status = await sectionStatus.textContent()
  check(
    inline === 1 && status === 'Not saved: Maximum interval: Enter a whole number of days from 1 to 36500.',
    `${theme}/settings: a maximum interval of 0 is refused inline and in the section's status ("${status}")`
  )
  await shot(page, theme, 'settings-autosave')
  // Put back (the same value as saved): nothing to save, and the refusal goes.
  await interval.fill('36500')
  await interval.press('Enter')
  await page.waitForFunction(() => [...document.querySelectorAll('.settings-saved')].every((s) => !s.textContent.startsWith('Not saved')))
  await page.evaluate(() => document.querySelector('.main')?.scrollTo(0, 0))
}

/** Settings' Leeches panel: threshold 8 and automatic suspension off, with the no-bulk-suspension explanation. */
async function leechSettingsChecks(page, theme) {
  const panel = page.locator('.panel', { has: page.getByRole('heading', { name: 'Leeches' }) })
  await panel.scrollIntoViewIfNeeded()
  const threshold = await page.getByRole('spinbutton', { name: 'Leech threshold' }).inputValue()
  const auto = await page.getByRole('checkbox', { name: 'Suspend leeches automatically' }).isChecked()
  check(threshold === '8' && !auto, `${theme}/settings: Leeches shows threshold 8 and automatic suspension off (${threshold}, ${auto})`)
  const explained = await panel.getByText(/A new threshold applies from now on.*never\s+suspends cards in bulk/s).count()
  check(explained === 1, `${theme}/settings: Leeches explains a new threshold never suspends cards in bulk`)
  await shot(page, theme, 'settings-leeches')
  await page.evaluate(() => document.querySelector('.main')?.scrollTo(0, 0))
}

/** Saves the leech threshold from Settings (typed, then Enter) and waits for its section to say "Saved". */
async function saveLeechThreshold(page, n) {
  await nav(page, 'Settings')
  const field = page.getByRole('spinbutton', { name: 'Leech threshold' })
  // An earlier save's "Saved" may still show: mark it, so only this save's (a new node) counts.
  await page.evaluate(() => document.querySelectorAll('.settings-saved > span').forEach((s) => s.setAttribute('data-old', '')))
  await field.fill(String(n))
  await field.press('Enter')
  await page.locator('.panel', { has: page.getByRole('heading', { name: 'Leeches' }) }).locator('.settings-saved > span:not([data-old])', { hasText: 'Saved' }).waitFor()
}

/**
 * The seeded leech (8 lapses): "Leeches only" lists it with its Leech badge; its page shows the leech notice, whose
 * Fix with assistant (from the keyboard) opens the repair pane. Then the threshold from Settings: 9 hides it, 5 shows it.
 */
async function leechChecks(page, theme) {
  const question = 'What is the difference between a genotype and a phenotype?'
  await nav(page, 'Library')
  await page.waitForSelector('.deck-nav')
  await page.getByRole('checkbox', { name: 'Leeches only' }).check()
  await page.getByRole('heading', { name: /^Cards · 1 of \d+$/ }).waitFor()
  const rows = await page.locator('button.card-link').allTextContents()
  const badges = await page.locator('tbody .badge.leech').allTextContents()
  check(rows.length === 1 && rows[0].trim() === question && badges.join() === 'Leech', `${theme}/library-leech: "Leeches only" lists the seeded leech with its badge (${rows.join(', ')}; ${badges.join(', ')})`)
  await shot(page, theme, 'library-leech')

  await page.locator('button.card-link', { hasText: question }).click()
  await page.waitForSelector('[role="tablist"]')
  const notice = (await page.locator('.leech-notice').textContent()) ?? ''
  check(notice.includes('This card has lapsed 8 times — it may be badly worded'), `${theme}/card-leech: the card page shows the leech notice ("${notice.trim()}")`)
  const fix = page.locator('.leech-notice').getByRole('button', { name: 'Fix with assistant' })
  await fix.focus()
  await page.keyboard.press('Enter')
  await page.locator('.repair-pane').getByRole('heading', { name: 'Fix with assistant' }).waitFor()
  check(true, `${theme}/card-leech: Fix with assistant in the leech notice opens the repair pane`)
  await shot(page, theme, 'card-leech')
  await page.locator('.repair-pane').getByRole('button', { name: 'Close' }).click()
  const back = await page.evaluate(() => document.activeElement?.textContent)
  check(back === 'Fix with assistant', `${theme}/card-leech: closing the chat returns focus to the notice's button ("${back}")`)

  // The threshold applies from the saved settings: at 9 the 8-lapse card is no leech, at 5 it is one again.
  await saveLeechThreshold(page, 9)
  await nav(page, 'Library')
  await page.waitForSelector('.deck-nav')
  await page.getByRole('heading', { name: /^Cards · 0 of \d+$/ }).waitFor()
  check(true, `${theme}/library-leech: with threshold 9 "Leeches only" lists no cards`)
  await saveLeechThreshold(page, 5)
  await nav(page, 'Library')
  await page.waitForSelector('.deck-nav')
  await page.getByRole('heading', { name: /^Cards · \d+ of \d+$/ }).waitFor()
  const at5 = await page.locator('tbody tr', { has: page.locator('.badge.leech') }).allTextContents()
  check(at5.some((t) => t.includes(question)), `${theme}/library-leech: with threshold 5 saved, the 8-lapse card shows the Leech badge again (${at5.length} leech rows)`)
  await page.getByRole('checkbox', { name: 'Leeches only' }).uncheck()
}

/** The current deck's Study options (Cells): a custom new-card limit saved, shown in the header, then cleared. */
async function studyOptionsChecks(page, theme) {
  const header = page.locator('.deck-header')
  await page.getByRole('button', { name: 'Study options' }).click()
  const newCards = page.getByRole('radiogroup', { name: 'New cards per day' })
  await newCards.waitFor()
  await newCards.getByRole('radio', { name: 'Custom' }).check()
  await page.getByRole('spinbutton', { name: 'Custom new cards per day' }).fill('10')
  await shot(page, theme, 'library-deck-study-options')
  await header.getByRole('button', { name: 'Save', exact: true }).click()
  await newCards.waitFor({ state: 'detached' })
  const line = header.locator('.deck-limits')
  await line.waitFor()
  const text = await line.textContent()
  check(text === 'Limits: 10 new (custom) · 300 reviews (default)', `${theme}/library: the deck header shows the saved limits ("${text}")`)
  await page.getByRole('button', { name: 'Study options' }).click()
  await newCards.getByRole('radio', { name: 'Use default (30)' }).check()
  await header.getByRole('button', { name: 'Save', exact: true }).click()
  await line.waitFor({ state: 'detached' })
  await newCards.waitFor({ state: 'detached' })
  const lines = await header.locator('.deck-limits').count()
  check(lines === 0, `${theme}/library: Use default clears the override and the limits line (${lines} left)`)

  // Desired retention: Custom 80% saved, shown as the deck's choice when reopened, then back to the default.
  await page.getByRole('button', { name: 'Study options' }).click()
  const retention = page.getByRole('radiogroup', { name: 'Desired retention' })
  await retention.waitFor()
  const inherited = await retention.getByRole('radio', { name: 'Use default (90%)' }).isChecked()
  check(inherited, `${theme}/library: a deck without its own retention offers Use default (90%), chosen`)
  await retention.getByRole('radio', { name: 'Custom' }).check()
  await page.getByRole('spinbutton', { name: 'Custom desired retention' }).fill('80')
  await header.getByRole('button', { name: 'Save', exact: true }).click()
  await retention.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Study options' }).click()
  await retention.waitFor()
  const kept = [await retention.getByRole('radio', { name: 'Custom' }).isChecked(), await page.getByRole('spinbutton', { name: 'Custom desired retention' }).inputValue()]
  check(kept[0] && kept[1] === '80', `${theme}/library: the saved retention override reopens as Custom 80 (${kept.join(' ')})`)
  const estimate = await workloadLine(page, retention)
  check(
    estimate.described && estimate.ok && (estimate.text.includes('at 80%') || estimate.text.includes("isn't enough review history")),
    `${theme}/library: Study options shows the deck's workload estimate at 80% as the retention row's description ("${estimate.text}")`
  )
  await shot(page, theme, 'library-deck-retention')
  await retention.getByRole('radio', { name: 'Use default (90%)' }).check()
  await header.getByRole('button', { name: 'Save', exact: true }).click()
  await retention.waitFor({ state: 'detached' })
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

    await dailyLimitSettingsChecks(page, theme)
    await schedulingSettingsChecks(page, theme)
    await leechSettingsChecks(page, theme)
    await settingsKeyboardChecks(page, theme)
    await backupsChecks(app, page, theme, userData)
    await restoreNoticeChecks(page, theme, userData)
    await libraryRestoreNoticeChecks(page, theme, userData)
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
    await studyOptionsChecks(page, theme)
    await page.locator('.deck-nav-name', { hasText: 'All decks' }).click()
    await page.getByPlaceholder('Filter this list…').fill('nucleus')
    // Two cards mention the nucleus: Cells' DNA card and the Exam practice atom card.
    await page.getByRole('heading', { name: /^Cards · 2 of \d+$/ }).waitFor()
    await shot(page, theme, 'library-search')
    await page.getByPlaceholder('Filter this list…').fill('')
    await cardSearchChecks(page, theme)
    await tagChecks(page, theme)
    await importTagsChecks(page, theme)

    await nav(page, 'Write cards')
    await page.waitForSelector('h1:text("Write cards")')
    await shot(page, theme, 'write-free-text')
    await page.getByRole('radio', { name: 'Multiple choice' }).check()
    await shot(page, theme, 'write-mcq')
    await page.getByRole('radio', { name: 'From notes' }).check()
    await shot(page, theme, 'write-from-notes')
    // Tab from Notes, past From file…, lands on the checked draft-type option with keyboard (focus-visible) focus,
    // ringed on its segment; an arrow key moves the selection within the group.
    await page.getByPlaceholder('Paste your notes').click()
    await page.keyboard.press('Tab')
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
    await limitsChecks(page, theme)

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
    // Card 2, unanswered: the session tools row has Undo last answer (card 1 is undoable), Bury and Suspend.
    const tools = await page.evaluate(() =>
      [...document.querySelectorAll('.study-session-tools button')].map((b) => `${b.textContent.trim()}${b.disabled ? ' (disabled)' : ''}`)
    )
    check(
      tools.length === 4 && /^Undo last answer/.test(tools[0]) && tools[1] === 'Bury' && tools[2] === 'Suspend' && tools[3] === 'End sessionEsc',
      `${theme}/study-session-tools: the tools row holds Undo last answer, Bury, Suspend and End session (Esc), all enabled (${tools.join(', ')})`
    )
    await shot(page, theme, 'study-session-tools')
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
    await examSetupShots(page, theme)
    // After study and the exams, so suspending a card changes neither.
    await suspensionChecks(page, theme)
    await leechChecks(page, theme)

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
    // Last: it adds a card (and its generation), which the counts above must not see.
    await cardTagsChecks(page, theme)
    await richTextChecks(app, page, theme)
    await mediaChecks(page, theme)
    await imageAuthoringChecks(app, page, theme)
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
}

/**
 * The Library's Tag filter (the fixture's `dna` tag spans Cells and Genetics) and a bulk Add tag / Remove tag on the
 * filtered cards, which leaves their tags as the fixture has them.
 */
async function tagChecks(page, theme) {
  const tagFilter = page.getByRole('combobox', { name: 'Tag', exact: true })
  await tagFilter.selectOption('dna')
  await page.getByRole('heading', { name: /^Cards · 2 of \d+$/ }).waitFor()
  const rows = (await page.locator('button.card-link').allTextContents()).map((t) => t.trim()).sort()
  const want = ['What is an allele?', "Which organelle holds most of a cell's DNA?"]
  check(JSON.stringify(rows) === JSON.stringify(want), `${theme}/library-tag-filter: "dna" lists its cards from two decks (${rows.join(', ')})`)
  const chips = await page.locator('tbody tr', { hasText: 'Which organelle' }).locator('.tag-chip').allTextContents()
  check(chips.join() === 'cells,dna', `${theme}/library-tag-filter: the row shows its tag chips (${chips.join(', ')})`)
  const chipTabStops = await page.locator('.tag-chip[tabindex], .tag-chips button, .tag-chips a').count()
  check(chipTabStops === 0, `${theme}/library-tag-filter: tag chips are not Tab stops`)
  await shot(page, theme, 'library-tag-filter')

  await page.getByRole('checkbox', { name: 'Select all shown cards' }).check()
  await page.getByRole('button', { name: 'Add tag', exact: true }).click()
  const field = page.getByRole('combobox', { name: 'Tag to add to 2 cards' })
  await field.waitFor()
  await field.fill('revise')
  await shot(page, theme, 'library-bulk-tag')
  await field.press('Enter')
  await page.getByRole('status').filter({ hasText: 'Added “revise” to 2 cards' }).waitFor()
  await page.getByRole('option', { name: 'revise (2)' }).waitFor({ state: 'attached' })
  const tagged = await page.locator('tbody tr', { hasText: 'What is an allele?' }).locator('.tag-chip').allTextContents()
  check(tagged.join() === 'dna,revise', `${theme}/library-bulk-tag: Add tag tags the selected cards (${tagged.join(', ')})`)
  await page.getByRole('button', { name: 'Remove tag', exact: true }).click()
  await page.getByRole('combobox', { name: 'Tag to remove from 2 cards' }).fill('revise')
  await page.getByRole('combobox', { name: 'Tag to remove from 2 cards' }).press('Enter')
  await page.getByRole('status').filter({ hasText: 'Removed “revise” from 2 cards' }).waitFor()
  await page.getByRole('option', { name: 'revise (2)' }).waitFor({ state: 'detached' })
  await tagFilter.selectOption('')
  await page.getByRole('button', { name: 'Dismiss' }).click()
}

/** Suspends a card from its page (badge, toggled button), then finds it in the Library with "Suspended only". */
async function suspensionChecks(page, theme) {
  await nav(page, 'Library')
  await page.waitForSelector('.deck-nav')
  const link = page.locator('button.card-link').first()
  const question = (await link.textContent()).trim()
  await link.click()
  await page.waitForSelector('[role="tablist"]')
  await page.getByRole('button', { name: 'Suspend', exact: true }).click()
  await page.getByRole('button', { name: 'Unsuspend', exact: true }).waitFor()
  const badge = await page.locator('.badge.suspension').allTextContents()
  check(badge.includes('Suspended'), `${theme}/card-suspended: the card page shows a Suspended badge (${badge.join(', ') || 'none'})`)
  await shot(page, theme, 'card-suspended')
  await page.getByRole('button', { name: '← Library' }).click()
  await page.waitForSelector('.deck-nav')
  await page.getByRole('checkbox', { name: 'Suspended only' }).check()
  await page.getByRole('heading', { name: /^Cards · 1 of \d+$/ }).waitFor()
  const rows = await page.locator('button.card-link').allTextContents()
  const rowBadge = await page.locator('tbody .badge.suspension').allTextContents()
  check(rows.length === 1 && rows[0].trim() === question && rowBadge.join() === 'Suspended', `${theme}/library-suspended: "Suspended only" lists the suspended card with its badge (${rows.join(', ')}; ${rowBadge.join(', ')})`)
  await shot(page, theme, 'library-suspended')
  await page.getByRole('checkbox', { name: 'Suspended only' }).uncheck()
}

/**
 * Card page tags: tags typed on a standalone card are saved on it and announced (the shot has focus in Tags), and the
 * page offers no Add reverse card and no related cards.
 */
async function cardTagsChecks(page, theme) {
  const question = 'What is an allele?'
  await nav(page, 'Library')
  await page.waitForSelector('.deck-nav')
  await page.locator('button.card-link', { hasText: question }).click()
  await page.getByRole('heading', { name: question, level: 1 }).waitFor()
  const noteParts = await page.evaluate(() => ({
    addReverse: [...document.querySelectorAll('button')].some((b) => /reverse/i.test(b.textContent ?? '')),
    related: /Related cards/.test(document.body.innerText)
  }))
  check(!noteParts.addReverse && !noteParts.related, `${theme}/card-tags: the card page has no Add reverse card and no related cards (${JSON.stringify(noteParts)})`)
  const tags = page.getByLabel('Tags', { exact: true })
  await tags.fill('bio ch-4')
  await tags.press('Enter')
  await page.locator('[role="status"]', { hasText: 'Tags saved' }).waitFor()
  await page.waitForFunction(() => document.querySelector('#card-tags-input')?.value === 'bio ch-4')
  const saved = await page.evaluate(async (q) => (await window.api.invoke('cards:list', [undefined])).find((c) => c.question === q)?.tags, question)
  check(saved?.join(' ') === 'bio ch-4', `${theme}/card-tags: tags typed on the card page are saved on the card (${JSON.stringify(saved)})`)
  await tags.focus()
  await shot(page, theme, 'card-tags')
  await page.getByRole('button', { name: '← Library' }).click()
  await page.waitForSelector('.deck-nav')
}

/**
 * Card images (card-media spec): the fixture's Diagrams deck has a card whose seeded image shows on its page, and a
 * card whose image file is missing, which shows a placeholder while the page keeps working. From the window, only
 * vr-media://m/<stored hash> loads: an unknown hash, a traversal, another host and fetch() all fail. media:add over
 * real IPC stores the same bytes under the same hash and refuses bytes that only claim to be an image.
 */
async function mediaChecks(page, theme) {
  const question = 'Which shape in this picture is purple?'
  const alt = 'Shapes: a large green oval holding a purple circle and a small orange oval'
  await nav(page, 'Library')
  await page.waitForSelector('.deck-nav')
  await page.locator('.deck-nav-name', { hasText: 'Diagrams' }).click()
  await page.locator('button.card-link', { hasText: question }).click()
  await page.waitForSelector('[role="tablist"]')
  const img = page.locator('h1 img.media-image')
  await img.waitFor()
  await page.waitForFunction(() => document.querySelector('h1 img.media-image')?.complete)
  const shown = await img.evaluate((el) => ({ alt: el.alt, src: el.getAttribute('src'), width: el.naturalWidth, height: el.naturalHeight }))
  const hash = /^vr-media:\/\/m\/([0-9a-f]{64})$/.exec(shown.src ?? '')?.[1]
  check(!!hash && shown.alt === alt && shown.width === 240 && shown.height === 150, `${theme}/card-image: the seeded image loads from vr-media:// with its alt text (${JSON.stringify(shown)})`)
  await shot(page, theme, 'card-image')

  const loads = await page.evaluate(async (h) => {
    const probe = (src) =>
      new Promise((resolve) => {
        const i = new Image()
        i.onload = () => resolve('load')
        i.onerror = () => resolve('error')
        i.src = src
      })
    const urls = [`vr-media://m/${h}`, `vr-media://m/${'0'.repeat(64)}`, 'vr-media://m/../study.db', 'vr-media://m/%2e%2e/study.db', `vr-media://other/${h}`, `vr-media://m/${h}?x`]
    const out = {}
    for (const u of urls) out[u] = await probe(u)
    out.fetch = await fetch(`vr-media://m/${h}`).then(
      () => 'fetched',
      () => 'refused'
    )
    return out
  }, hash)
  const results = Object.values(loads)
  check(
    results[0] === 'load' && results.slice(1, -1).every((r) => r === 'error') && loads.fetch === 'refused',
    `${theme}/card-image: only vr-media://m/<stored hash> loads; unknown hash, traversal, other host, query and fetch() fail (${JSON.stringify(loads)})`
  )

  const png = [...readFileSync(join(root, 'e2e', 'fixture-shapes.png'))]
  const added = await page.evaluate(async (bytes) => {
    const ok = await window.api.invoke('media:add', [new Uint8Array(bytes)])
    const svg = await window.api.invoke('media:add', [new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')])
    return { ok, svg }
  }, png)
  check(added.ok === hash, `${theme}/card-image: media:add over IPC returns the stored image's hash (${JSON.stringify(added.ok)})`)
  check(added.svg?.__ipcError && /not supported/.test(added.svg.message), `${theme}/card-image: media:add refuses SVG bytes with a readable message (${added.svg?.message})`)

  await page.getByRole('button', { name: '← Library' }).click()
  await page.waitForSelector('.deck-nav')
  await page.locator('button.card-link', { hasText: 'What does this diagram show?' }).click()
  await page.waitForSelector('[role="tablist"]')
  const missing = page.getByRole('img', { name: 'Missing image: A diagram that was deleted' })
  await missing.waitFor()
  check((await page.locator('h1 img').count()) === 0, `${theme}/card-image-missing: the missing image shows a placeholder with its alt text`)
  await shot(page, theme, 'card-image-missing')
  // The rest of the page keeps working: the tabs still switch.
  await page.getByRole('tab', { name: 'Edit card' }).click()
  await page.getByRole('tab', { name: 'Edit card', selected: true }).waitFor()
  check(true, `${theme}/card-image-missing: the card page keeps working around the missing image`)
}

/** A media reference at the end of a field's text, as the editors insert it. */
const TRAILING_REF = /!\[\]\(media:([0-9a-f]{64})\)$/

/**
 * Images while writing (card-authoring spec): a real clipboard image pasted with Ctrl/⌘+V into Write cards' Question
 * goes in as a reference and the Preview draws it (shot); a dropped text file is refused with an alert and inserts
 * nothing. Then an existing free-text card's Answer gets the fixture image through Insert image… (the e2e dialog stub)
 * on its card page, is saved, and Study shows it in the answer when the card is revealed (shot). Runs last: it adds a
 * deck.
 */
async function imageAuthoringChecks(app, page, theme) {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  await nav(page, 'Write cards')
  await page.waitForSelector('h1:text("Write cards")')
  await page.getByRole('radio', { name: 'Write' }).check()
  await page.getByRole('radio', { name: 'Free text' }).check()
  const question = page.getByLabel(/^Question/)
  await question.fill('Which shape is inside the green oval? ')
  await app.evaluate(({ clipboard, nativeImage }, file) => clipboard.writeImage(nativeImage.createFromPath(file)), join(root, 'e2e', 'fixture-shapes.png'))
  await question.focus()
  await page.keyboard.press(`${mod}+v`)
  await page.waitForFunction((re) => new RegExp(re).test(document.querySelector('textarea:focus')?.value ?? ''), TRAILING_REF.source)
  const pasted = await question.inputValue()
  check(pasted.startsWith('Which shape is inside the green oval? ![](media:'), `${theme}/write-image-preview: Ctrl/⌘+V puts a clipboard PNG in at the caret as a reference (${pasted})`)
  await page.getByLabel(/^Answer/).fill('The purple circle, about $\\frac{1}{4}$ of its width.')
  await page.getByRole('button', { name: 'Preview' }).click()
  const preview = page.getByRole('region', { name: 'Preview' })
  await page.waitForFunction(() => {
    const img = document.querySelector('.image-preview img.media-image')
    return !!img && img.complete && img.naturalWidth > 0
  })
  const shown = await preview.evaluate((el) => ({ img: el.querySelector('img.media-image')?.naturalWidth, maths: el.querySelectorAll('.katex .mfrac').length }))
  check(shown.img === 240 && shown.maths === 1, `${theme}/write-image-preview: the Preview draws the pasted image and the answer's maths (${JSON.stringify(shown)})`)
  await page.getByRole('button', { name: 'Preview' }).blur()
  await shot(page, theme, 'write-image-preview')

  // A text file dropped on the Answer: refused with an alert, the Answer unchanged.
  const answerBefore = await page.getByLabel(/^Answer/).inputValue()
  await page.getByLabel(/^Answer/).evaluate((el) => {
    const dt = new DataTransfer()
    dt.items.add(new File(['just text'], 'notes.txt', { type: 'text/plain' }))
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  })
  const alert = page.locator('.image-tools [role="alert"]')
  await alert.waitFor()
  const alertText = await alert.textContent()
  check(/not supported/.test(alertText) && (await page.getByLabel(/^Answer/).inputValue()) === answerBefore, `${theme}/write-image-preview: a dropped text file inserts nothing and says why (${alertText})`)
  // Leave the form empty, unsaved.
  await question.fill('')
  await page.getByLabel(/^Answer/).fill('')
  await page.getByRole('button', { name: 'Preview' }).click()

  // An existing free-text card: Insert image… on its Answer, save, then Study shows the image in the answer.
  const card = await makeReadyCard(page, 'Image practice', ['Which organelle holds the DNA?', 'The nucleus. See the picture:'])
  await nav(page, 'Library')
  await page.waitForSelector('.deck-nav')
  await page.locator('.deck-nav-name', { hasText: 'Image practice' }).click()
  await page.locator('button.card-link', { hasText: card.question }).click()
  await page.getByRole('heading', { name: card.question, level: 1 }).waitFor()
  await page.getByRole('tab', { name: 'Edit card' }).click()
  // The Edit card tab's second field: the Answer.
  const editAnswer = page.locator('[role="tabpanel"] textarea').nth(1)
  await editAnswer.focus()
  await page.keyboard.press('End')
  await page.keyboard.type(' ')
  const picksBefore = await app.evaluate(() => globalThis.__vivaRecallE2e.imagePicks())
  await page.getByRole('button', { name: 'Insert image…' }).click()
  await page.waitForFunction((re) => new RegExp(re).test(document.querySelector('[role="tabpanel"] textarea:focus')?.value ?? ''), TRAILING_REF.source)
  const picks = (await app.evaluate(() => globalThis.__vivaRecallE2e.imagePicks())) - picksBefore
  const backIn = await editAnswer.evaluate((el) => el === document.activeElement)
  check(picks === 1 && backIn, `${theme}/study-answer-image: Insert image… asked for one file and put focus back in the Answer (${picks} picks, in Answer ${backIn})`)
  await page.getByRole('button', { name: 'Save and regenerate' }).click()
  // Saving regenerates the checks, which the e2e generator fails: make the card studyable again (setup).
  await makeReady(page, [card.id])
  await page.waitForFunction(() => document.querySelector('.card-answer .answer-text img.media-image')?.complete)

  await nav(page, 'Study')
  await page.waitForFunction(() => !!document.querySelector('.cal') || document.body.textContent.includes('Session complete'))
  if (await page.getByText('Session complete').count()) await page.getByRole('button', { name: /^Back/ }).click()
  await page.waitForSelector('.cal:not([aria-busy])')
  await page.locator('.picker-button').click()
  await page.getByRole('option', { name: 'Image practice' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Start session/ }).click()
  await page.waitForSelector('.session-progress')
  await answerFree(page, 'It is the nucleus.')
  await page.waitForFunction(() => {
    const img = document.querySelector('.answer-text img.media-image')
    return !!img && img.complete && img.naturalWidth > 0
  })
  const revealed = await page.evaluate(() => ({
    answer: document.querySelector('.answer-text')?.textContent,
    width: document.querySelector('.answer-text img.media-image')?.naturalWidth,
    passage: !!document.querySelector('.study-cloze, .cloze-text')
  }))
  check(!!revealed.answer?.startsWith('The nucleus. See the picture:') && !revealed.passage, `${theme}/study-answer-image: the revealed card shows the answer's text (${JSON.stringify(revealed)})`)
  check(revealed.width === 240, `${theme}/study-answer-image: Study shows the image added on the card page in the answer (${JSON.stringify(revealed)})`)
  await shot(page, theme, 'study-answer-image')
}

/**
 * Makes cards studyable (setup, through the API): the e2e generator always fails, so once it has, each card gets a
 * one-point check set naming its answer's first word (saved as a user edit) and self-marking is toggled: off makes a
 * card with passing checks ready, on schedules a ready card, and off again leaves it ready and scheduled with its
 * checks.
 */
async function makeReady(page, ids) {
  await page.evaluate(async (wanted) => {
    const settled = async (done) => {
      for (let k = 0; k < 200; k++) {
        const all = await window.api.invoke('cards:list', [undefined])
        const cards = Array.isArray(all) ? all.filter((c) => wanted.includes(c.id)) : []
        if (cards.length === wanted.length && cards.every(done)) return cards
        await new Promise((r) => setTimeout(r, 50))
      }
      throw new Error(`cards did not settle: ${JSON.stringify(wanted)}`)
    }
    const cards = await settled((c) => c.status !== 'queued' && c.status !== 'generating')
    const crit = { true: 'The answer states this point, in any wording.', false: 'The answer does not state this point.' }
    for (const c of cards) {
      const word = c.answer.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w.length > 3)[0] ?? c.answer
      const checks = {
        key_points: [{ id: 'kp1', instructions: `Does \`learner_answer\` name ${word}?`, criteria: crit }],
        misconceptions: [],
        rule: { groups: [{ any_of: ['kp1'] }] },
        test_answers: [
          { answer: `It is ${word}.`, expected: 'correct', category: 'paraphrase' },
          { answer: `${word}.`, expected: 'correct', category: 'paraphrase' },
          { answer: 'I do not know.', expected: 'wrong', category: 'incomplete' }
        ]
      }
      const saved = await window.api.invoke('checks:save', [c.id, checks, true])
      if (saved?.status !== 'saved') throw new Error(`checks:save: ${JSON.stringify(saved)}`)
      await window.api.invoke('cards:setManual', [c.id, false])
      // Switching self-marking on for a ready card schedules it; off again keeps it ready with its checks.
      await window.api.invoke('cards:setManual', [c.id, true])
      await window.api.invoke('cards:setManual', [c.id, false])
    }
    await settled((c) => c.status === 'ready')
  }, ids)
}

/** Makes a free-text card (setup, through the API) in a new top-level deck and makes it studyable; returns it. */
async function makeReadyCard(page, deckName, [question, answer]) {
  const card = await page.evaluate(
    async ([name, q, a]) => {
      const deck = await window.api.invoke('decks:create', [name, null])
      if (!deck?.id) throw new Error(`decks:create: ${JSON.stringify(deck)}`)
      const made = await window.api.invoke('cards:create', [deck.id, q, a])
      if (!made?.id) throw new Error(`cards:create: ${JSON.stringify(made)}`)
      return { id: made.id, question: made.question, answer: made.answer }
    },
    [deckName, question, answer]
  )
  await makeReady(page, [card.id])
  return card
}

/** The fixture's formatted card (inactive "Maths" deck): maths and bold in its question, display maths in its answer. */
const MATHS_PLAIN = 'What is \\frac{a}{b} when a is 6 and b is 3?'

/**
 * What the page shows of KaTeX: drawn fractions under `root`, whether the KaTeX fonts in use loaded (and from
 * where: every font request must be a file of the app), and no markup characters left in the text.
 */
const mathsShown = (page, root) =>
  page.evaluate(async (sel) => {
    await document.fonts.ready
    const el = document.querySelector(sel)
    const fonts = [...document.fonts].filter((f) => f.family.replace(/"/g, '').startsWith('KaTeX_'))
    // Every URL the KaTeX @font-face rules may load, resolved against their stylesheet.
    const fontSources = [...document.styleSheets].flatMap((sheet) =>
      [...sheet.cssRules]
        .filter((r) => r instanceof CSSFontFaceRule && r.style.getPropertyValue('font-family').includes('KaTeX_'))
        .flatMap((r) => [...r.style.getPropertyValue('src').matchAll(/url\("?([^")]+)"?\)/g)].map((m) => new URL(m[1], sheet.href ?? document.baseURI).href))
    )
    return {
      fractions: el ? el.querySelectorAll('.katex .mfrac').length : -1,
      bold: el?.querySelector('strong')?.textContent ?? null,
      text: el?.querySelector('.katex-html')?.closest('.rich-text')?.textContent?.includes('**') ?? null,
      loaded: fonts.filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')),
      fontSources,
      mainFont: getComputedStyle(el?.querySelector('.katex') ?? document.body).fontFamily
    }
  }, root)

/**
 * Formatted text end to end: the Library row shows the formatted card as plain text; its card page heading draws
 * the fraction and the bold word, its answer the display maths; a Study session on the deck draws the question the
 * same way. KaTeX's fonts load from the app's own files, and the renderer guard records no request. Runs last: it
 * makes the inactive Maths deck active, which nothing before it may count.
 */
async function richTextChecks(app, page, theme) {
  const deckId = await page.evaluate(async () => {
    const decks = await window.api.invoke('decks:list', [])
    const d = decks.find((x) => x.name === 'Maths')
    await window.api.invoke('decks:setState', [d.id, 'active'])
    return d.id
  })
  check(!!deckId, `${theme}/card-maths: the fixture's Maths deck is made active`)
  await nav(page, 'Library')
  await page.waitForSelector('.deck-nav')
  await page.locator('.deck-nav-name', { hasText: 'Maths' }).click()
  const row = page.locator('button.card-link', { hasText: MATHS_PLAIN })
  await row.waitFor()
  const rowShown = await row.evaluate((b) => ({ text: b.textContent, drawn: !!b.closest('tr')?.querySelector('.katex') }))
  check(rowShown.text === MATHS_PLAIN && !rowShown.drawn, `${theme}/card-maths: the Library row is plain text with no markers or drawn maths (${JSON.stringify(rowShown)})`)

  await row.click()
  await page.waitForSelector('h1 .katex')
  const heading = await mathsShown(page, 'h1')
  check(
    heading.fractions === 1 && heading.bold === 'a' && heading.text === false,
    `${theme}/card-maths: the card page heading draws the fraction and the bold word (${JSON.stringify({ fractions: heading.fractions, bold: heading.bold, markers: heading.text })})`
  )
  check(
    heading.loaded.includes('KaTeX_Main') && heading.loaded.includes('KaTeX_Math') && /KaTeX_Main/.test(heading.mainFont),
    `${theme}/card-maths: KaTeX's fonts are loaded (${heading.loaded.join(', ')}; ${heading.mainFont})`
  )
  check(
    heading.fontSources.length > 0 && heading.fontSources.every((u) => u.startsWith('file://') && /\/out\/renderer\/assets\/KaTeX_[\w-]+\.(woff2|woff|ttf)$/.test(u)),
    `${theme}/card-maths: every KaTeX font is one of the app's own files (${heading.fontSources.length} sources${heading.fontSources.filter((u) => !u.startsWith('file://')).map((u) => `, not a file: ${u}`).join('')})`
  )
  const answer = await page.evaluate(() => {
    const a = document.querySelector('.card-answer')
    const d = a?.querySelector('.rt-math-display')
    return { display: !!d?.querySelector('.katex-display .mfrac'), label: d?.getAttribute('aria-label') ?? null, role: d?.getAttribute('role') ?? null }
  })
  check(
    answer.display && answer.label === '\\frac{6}{3} = 2' && answer.role === 'math',
    `${theme}/card-maths: the answer draws display maths labelled with its source (${JSON.stringify(answer)})`
  )
  await shot(page, theme, 'card-maths')

  await nav(page, 'Study')
  await page.waitForFunction(() => !!document.querySelector('.cal') || document.body.textContent.includes('Session complete'))
  if (await page.getByText('Session complete').count()) await page.getByRole('button', { name: /^Back/ }).click()
  await page.waitForSelector('.cal:not([aria-busy])')
  // Only the Maths deck (whatever deck an earlier check left chosen).
  const chips = page.locator('.picker-button .chip')
  for (let n = await chips.count(); n > 0; n--) await page.locator('.picker-button .chip-x').first().click()
  await page.locator('.picker-button').click()
  await page.getByRole('option', { name: 'Maths' }).click()
  await page.keyboard.press('Escape')
  const chosen = await chips.allTextContents()
  check(chosen.length === 1 && chosen[0].includes('Maths'), `${theme}/study-maths: the session uses only the Maths deck (${chosen.join(', ') || 'none'})`)
  await page.getByRole('button', { name: /^Start session/ }).click()
  await page.waitForSelector('.panel .question .katex')
  const studied = await mathsShown(page, '.panel .question')
  check(
    studied.fractions === 1 && studied.bold === 'a' && studied.text === false,
    `${theme}/study-maths: the question draws the fraction and the bold word (${JSON.stringify({ fractions: studied.fractions, bold: studied.bold, markers: studied.text })})`
  )
  await shot(page, theme, 'study-maths')
  await answerFree(page, 'It equals two.')
  const revealed = await page.evaluate(() => !!document.querySelector('.answer-text .rt-math-display .mfrac'))
  check(revealed, `${theme}/study-maths: the revealed answer draws its display maths`)

  const blocked = await app.evaluate(() => globalThis.__vivaRecallE2e?.blocked.filter((b) => b.via === 'renderer') ?? null)
  check(Array.isArray(blocked) && blocked.length === 0, `${theme}/study-maths: drawing maths made no renderer request (${JSON.stringify(blocked)})`)
}

/** The walkthrough's written card, as question → answer. */
const WRITTEN = ['What does a ribosome build?', 'Proteins.']
/** The walkthrough's tagged card (question, answer before its image) and its tags. */
const TAGGED = ['Which organelle makes ATP?', 'The mitochondrion, shown here:']
const WRITE_TAGS = 'bio ch-4'
/** The walkthrough's self-marked card (Self-marked), as question → answer. */
const SELF_MARKED = ['What does the nucleolus make?', 'Ribosomes.']
/** The walkthrough's card written with Also make 2 reworded questions (and still self-marked), as question → answer. */
const WITH_VARIANTS = ['What does the Golgi apparatus do?', 'It packages proteins.']

/** Each fixture card's right answer by question: a free-text card's answer, a multiple-choice card's right option. */
const ANSWERS = (() => {
  const map = new Map([WRITTEN])
  const walk = (decks) => {
    for (const d of decks) {
      for (const c of d.cards ?? []) map.set(c.question, c.options ? c.options[c.correct] : c.answer)
      walk(d.children ?? [])
    }
  }
  walk(JSON.parse(readFileSync(join(root, 'e2e', 'fixture.json'), 'utf8')).decks)
  return map
})()

/** Most Tab presses any walkthrough step may need to reach its control; more means focus is trapped or lost. */
const TAB_BUDGET = 60

/**
 * Counts mouse and pointer events reaching the window (capturing, so nothing can hide them). The browser's own
 * click for Enter/Space on a button (detail 0, no pointer type) is keyboard activation, not a mouse event.
 */
const installMouseGuard = (page) =>
  page.evaluate(() => {
    const seen = []
    window.__e2eMouseEvents = seen
    for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'pointerdown', 'pointerup', 'wheel']) {
      window.addEventListener(
        type,
        (e) => {
          if ((type === 'click' || type === 'contextmenu') && e.detail === 0 && !e.pointerType) return
          const t = e.target
          seen.push(`${type} on ${t?.tagName?.toLowerCase() ?? '?'}${t?.className ? '.' + String(t.className).split(' ')[0] : ''}`)
        },
        { capture: true }
      )
    }
  })

/**
 * Keyboard-only walkthrough helpers for one theme: every action is a page.keyboard press or typed text; reads go
 * through evaluate/waitFor. `step` checks focus after an action; `tabTo` Tabs to a control within TAB_BUDGET.
 */
function keyboardKit(page, theme) {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  let flow = ''
  /**
   * What has focus, and whether it shows a ring (a segmented radio draws its ring on the segment): its outline or
   * box-shadow must be visible and differ from the same element unfocused, so a permanent decorative shadow (a chosen
   * option, a popup list) doesn't pass for a ring. The unfocused style is read from a copy placed beside it for the
   * moment of the read (names and ids stripped, so a copied radio can't join or change its group); focus never moves.
   * Caveat: the copy is the element's next sibling while it exists, so a style keyed on sibling position (`:last-child`,
   * `+`, `~`) can read differently for the copy, or restyle what follows; the rings checked here don't depend on any.
   * Landing spots are exempt from the ring check, so they are not copied at all.
   */
  const focusInfo = () =>
    page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body || el === document.documentElement) return { body: true, desc: el?.tagName ?? 'none' }
      const text = (el.getAttribute('aria-label') || el.textContent || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 40)
      const desc = `${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).trim().split(/\s+/).join('.') : ''} "${text}"`
      // Landing spots: the heading or main area focus lands on after a screen change, and script-focused headings.
      const landing = el.hasAttribute('data-focus-landing') || el.tagName === 'MAIN' || (/^H[1-6]$/.test(el.tagName) && el.getAttribute('tabindex') === '-1')
      if (landing) return { body: false, desc, landing, ring: false, outline: '', shadow: '' }
      const ringed = el.matches('.segment-input') ? el.closest('.segment') : el
      const look = (node) => {
        const c = getComputedStyle(node)
        return { outline: `${c.outlineStyle} ${c.outlineWidth} ${c.outlineColor}`, outlineOn: c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0, shadow: c.boxShadow }
      }
      const focused = look(ringed)
      const copy = ringed.cloneNode(true)
      for (const n of [copy, ...copy.querySelectorAll('*')]) {
        n.removeAttribute('id')
        n.removeAttribute('name')
        n.removeAttribute('autofocus')
      }
      ringed.after(copy)
      const unfocused = look(copy)
      copy.remove()
      const outline = focused.outlineOn && focused.outline !== unfocused.outline
      const shadow = focused.shadow !== 'none' && focused.shadow !== unfocused.shadow
      return {
        body: false,
        desc,
        landing,
        ring: outline || shadow,
        outline: `${focused.outline}, unfocused ${unfocused.outline}`,
        shadow: `${focused.shadow}, unfocused ${unfocused.shadow}`
      }
    })
  const step = async (name) => {
    const f = await focusInfo()
    const where = `${theme}/keyboard/${flow}: ${name}`
    if (f.body) return check(false, `${where}: focus is on the page body (${f.desc})`), f
    check(f.landing || f.ring, `${where}: focus on ${f.desc}${f.landing ? ' (landing spot)' : ` with a ring (outline ${f.outline}, shadow ${f.shadow})`}`)
    return f
  }
  /** Tabs (Shift+Tab with back) until `pred(activeElement)` holds; fails the step when the budget runs out. */
  const tabTo = async (name, pred, arg, { back = false } = {}) => {
    for (let k = 0; k <= TAB_BUDGET; k++) {
      if (await page.evaluate(pred, arg)) return step(`${name} (${k} Tab${k === 1 ? '' : 's'})`)
      if (k < TAB_BUDGET) await page.keyboard.press(back ? 'Shift+Tab' : 'Tab')
    }
    check(false, `${theme}/keyboard/${flow}: ${name} not reached within ${TAB_BUDGET} Tabs (focus on ${(await focusInfo()).desc})`)
    throw new Error(`keyboard walkthrough: Tab trap before ${name}`)
  }
  /** Tabs to the button whose text (or label) matches `re`, optionally inside `within`. */
  const tabToButton = (re, opts = {}) =>
    tabTo(
      `Tab to "${re.source}"`,
      ([src, within]) => {
        const el = document.activeElement
        if (!(el instanceof HTMLButtonElement)) return false
        if (within && !el.closest(within)) return false
        return new RegExp(src).test((el.getAttribute('aria-label') || el.textContent || '').trim())
      },
      [re.source, opts.within ?? null],
      opts
    )
  const mouseEvents = () => page.evaluate(() => window.__e2eMouseEvents.splice(0))
  const begin = async (name) => {
    if (flow) {
      const seen = await mouseEvents()
      check(seen.length === 0, `${theme}/keyboard/${flow}: no mouse or pointer event reached the window${seen.length ? ` (${seen.join(', ')})` : ''}`)
    }
    flow = name
  }
  const press = (key) => page.keyboard.press(key)
  const section = (n) => press(`${mod}+${n}`)
  const focusedText = () => page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')
  // How the help writes `mod`.
  const modLabel = mod === 'Meta' ? '⌘' : 'Ctrl'
  return { step, tabTo, tabToButton, begin, press, section, focusedText, focusInfo, mod, modLabel }
}

/**
 * Reworded questions by keyboard (question-variants spec), from an empty Write cards Question with Self-marked
 * still checked: write a card with Also make 2 reworded questions ticked (the stub generator writes both), open its
 * card page from the session review, see two (Generate unavailable at the limit), edit the answer, see both stale and
 * regenerate one. Ends back in Write cards' Question, with the card deleted again (setup) so Study's queue is as before.
 */
async function variantsWalkthrough(page, theme, k, inEmptyQuestion) {
  const { step, tabTo, tabToButton, press, section } = k
  await k.begin('variants')
  const where = `${theme}/keyboard/variants`
  await page.keyboard.type(WITH_VARIANTS[0])
  await press('Enter')
  await page.keyboard.type(WITH_VARIANTS[1])
  const onBox = () =>
    document.activeElement?.matches('input[type="checkbox"]') && /^Also make 2 reworded questions$/.test(document.activeElement.closest('label')?.textContent?.trim() ?? '')
  await tabTo('Tab to Also make 2 reworded questions', onBox)
  await press('Space')
  await page.waitForFunction(() => document.activeElement?.checked === true)
  await step('Space checks Also make 2 reworded questions')
  await tabToButton(/^Submit and write the next/)
  await press('Enter')
  await page.waitForFunction(inEmptyQuestion)
  await step('Enter on Submit saves the card, focus back in Question')

  // Setup read: the card and its two reworded questions, written by one stub generator call in the background.
  const ofCard = () =>
    page.evaluate(async (question) => {
      const cards = await window.api.invoke('cards:list', [undefined])
      const card = (Array.isArray(cards) ? cards : []).find((c) => c.question === question)
      if (!card) return null
      const variants = await window.api.invoke('variants:list', [card.id])
      return { id: card.id, use: card.use_variants, variants: Array.isArray(variants) ? variants.map((v) => ({ id: v.id, stale: v.stale })) : [] }
    }, WITH_VARIANTS[0])
  let saved = await ofCard()
  for (let n = 0; n < 50 && (saved?.variants.length ?? 0) < 2; n++) {
    await page.waitForTimeout(100)
    saved = await ofCard()
  }
  check(saved?.variants.length === 2 && saved.use === true, `${where}: the card was saved with two reworded questions and Use reworded questions on (${JSON.stringify(saved)})`)
  if (!saved) throw new Error('variants walkthrough: the card was not saved')

  // The session review lists it: Tab to its question, Enter opens its card page.
  await press('Escape')
  await page.getByText(/^Session review/).waitFor()
  await tabTo('Tab to the card in the session review', (id) => document.activeElement?.getAttribute('data-card-link') === id, saved.id)
  await press('Enter')
  await page.locator('.variants-section').waitFor()
  await page.waitForFunction(() => document.activeElement?.tagName === 'H1')
  await step('Enter opens the card page')
  await page.waitForFunction(() => document.querySelectorAll('.variants-section .variant-row').length === 2)
  const onGenerate = () => !!document.activeElement?.matches('.variants-section button') && /^Generate one more/.test(document.activeElement.textContent ?? '')
  await tabTo('Tab to Generate one more', onGenerate)
  const full = await page.evaluate(() => {
    const el = document.activeElement
    const reason = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
    const use = [...document.querySelectorAll('.variants-section label')].find((l) => /Use reworded questions/.test(l.textContent ?? ''))?.querySelector('input')
    return { disabled: el.getAttribute('aria-disabled'), reason, rows: document.querySelectorAll('.variants-section .variant-row').length, use: use?.checked ?? null }
  })
  check(
    full.rows === 2 && full.disabled === 'true' && full.reason.includes('This card already has two reworded questions. Delete one to make another.') && full.use === true,
    `${where}: the card page lists two reworded questions, Use reworded questions is on, and Generate is unavailable with the limit as its reason (${JSON.stringify(full)})`
  )
  await shot(page, theme, 'card-variants')

  // Edit the answer on the Edit card tab: Tab to the tab list, arrows to Edit card, Tab to the Answer, Enter saves.
  await tabTo('Tab to the selected tab', () => !!document.activeElement?.matches('[role="tab"][aria-selected="true"]'))
  for (let n = 0; n < 6 && (await k.focusedText()) !== 'Edit card'; n++) await press('ArrowRight')
  await page.getByRole('tab', { name: 'Edit card', selected: true }).waitFor()
  await step('arrow keys select Edit card')
  await tabTo('Tab to the Answer', () => document.activeElement?.tagName === 'TEXTAREA' && /^Answer/.test(document.activeElement.closest('label')?.textContent ?? ''))
  await press('End')
  await page.keyboard.type(' Then ships them.')
  await press('Enter')
  await page.waitForFunction(() => document.querySelectorAll('.variants-section .variant-row.stale').length === 2)
  await step('Enter in the Answer saves the edit')
  const stale = await page.evaluate(() => ({
    labels: [...document.querySelectorAll('.variants-section .variant-row.stale .badge')].map((b) => b.textContent),
    recheck: document.querySelectorAll('.variants-section button[aria-label^="Recheck"]').length,
    regenerate: document.querySelectorAll('.variants-section button[aria-label^="Regenerate"]').length
  }))
  check(
    stale.labels.length === 2 && stale.labels.every((l) => l === 'Out of date: question or answer changed') && stale.recheck === 2 && stale.regenerate === 2,
    `${where}: after the answer is edited both reworded questions are stale, each with Recheck and Regenerate (${JSON.stringify(stale)})`
  )
  await tabToButton(/^Regenerate reworded question 1$/, { back: true })
  await shot(page, theme, 'card-variants-stale')
  await press('Enter')
  await page.waitForFunction(
    (before) => {
      const el = document.activeElement
      const id = el?.getAttribute('data-variant-delete')
      return !!id && !before.includes(id) && document.querySelectorAll('.variants-section .variant-row.stale').length === 1
    },
    saved.variants.map((v) => v.id)
  )
  await step('Enter on Regenerate replaces it, focus on the new reworded question’s Delete')
  const after = await ofCard()
  const said = await page.evaluate(() => [...document.querySelectorAll('[role="status"]')].map((s) => s.textContent).join('|'))
  check(
    after?.variants.length === 2 && after.variants.filter((v) => v.stale).length === 1 && said.includes('Reworded question regenerated'),
    `${where}: one reworded question was regenerated, the other is still stale, and it was announced (${JSON.stringify({ after, said })})`
  )

  // Back to Write cards (focus is on a button, so the section key works); delete the card again (setup).
  await section(2)
  await page.getByRole('heading', { name: 'Write cards', level: 1 }).waitFor()
  await page.waitForFunction(inEmptyQuestion)
  await step('Ctrl+2 returns to Write cards in the Question')
  await page.evaluate((id) => window.api.invoke('cards:delete', [id]), saved.id)
  await k.begin('write cards')
}

/**
 * The main flows with the keyboard alone (see the code-linting spec's keyboard walkthrough), on a fresh app: no
 * .click(), .fill(), .check() or page.mouse here, and the mouse guard fails the run if anything else sends one.
 */
async function keyboardWalkthrough(page, theme, app) {
  await installMouseGuard(page)
  const k = keyboardKit(page, theme)
  const { step, tabTo, tabToButton, press, section } = k
  const wait = (sel, opts) => page.waitForSelector(sel, opts)
  const heading = (name, level = 1) => page.getByRole('heading', { name, level }).waitFor()

  // Settings: the theme bar, Tabbed to from the heading and changed with the arrow keys.
  await k.begin('settings')
  await section(5)
  await heading('Settings')
  await step('Ctrl+5 opens Settings')
  await tabTo('Tab to the theme bar', () => document.activeElement?.matches('input[type="radio"][name="theme"]'))
  const want = theme === 'light' ? 'Light' : 'Dark'
  const checkedTheme = () => page.evaluate(() => document.querySelector('input[name="theme"]:checked')?.closest('label')?.textContent.trim())
  const from = await checkedTheme()
  for (let n = 0; n < 4 && (await checkedTheme()) !== want; n++) await press('ArrowRight')
  await page.waitForFunction((t) => document.documentElement.getAttribute('data-theme') === t, theme)
  const to = await checkedTheme()
  check(from !== want && to === want, `${theme}/keyboard/settings: arrow keys on the theme bar move from ${from} to ${to}`)
  await step('arrow keys change the theme')

  // '?' opens the shortcuts help over Settings; Esc closes it with focus back on the theme bar.
  await k.begin('help')
  await press('Shift+Slash')
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await dialog.waitFor()
  check(await dialog.evaluate((d) => d.contains(document.activeElement)), `${theme}/keyboard/help: focus is inside the shortcuts help`)
  await step("'?' opens the shortcuts help")
  await shot(page, theme, 'keyboard-help')
  const helpText = await dialog.textContent()
  const gapKeys = [`${k.modLabel}+Shift+C`, `${k.modLabel}+Alt+Shift+C`]
  check(!gapKeys.some((key) => helpText.includes(key)) && !/cloze|passage/i.test(helpText), `${theme}/keyboard/help: the help lists no cloze gap, Passage or Extra keys`)
  await press('Escape')
  await dialog.waitFor({ state: 'detached' })
  const backOn = await page.evaluate(() => document.activeElement?.getAttribute('name'))
  check(backOn === 'theme', `${theme}/keyboard/help: Esc closes the help with focus back on the theme bar (${backOn})`)
  await step('Esc closes the help')

  // Library: a card's page from its row, the tabs, the Move panel, and Back to the row.
  await k.begin('library')
  await section(1)
  await wait('.deck-nav')
  await page.waitForFunction(() => document.activeElement?.tagName === 'H1')
  await step('Ctrl+1 opens the Library')
  await tabTo('Tab to a card', () => !!document.activeElement?.matches('button.card-link'))
  const cardId = await page.evaluate(() => document.activeElement.getAttribute('data-card-link'))
  await press('Enter')
  await wait('[role="tablist"] [role="tab"]')
  await page.waitForFunction(() => document.activeElement?.tagName === 'H1')
  await step('Enter opens the card page')
  await tabTo('Tab to the selected tab', () => !!document.activeElement?.matches('[role="tab"][aria-selected="true"]'))
  await page.waitForTimeout(150)
  await shot(page, theme, 'keyboard-focus-ring')
  const tabs = []
  for (const key of ['ArrowRight', 'ArrowRight', 'End', 'Home']) {
    await press(key)
    const t = await page.evaluate(() => {
      const el = document.activeElement
      return { tab: el?.getAttribute('role') === 'tab', selected: el?.getAttribute('aria-selected') === 'true', name: el?.textContent }
    })
    tabs.push(t.name)
    check(t.tab && t.selected, `${theme}/keyboard/library: ${key} on the tab list selects and focuses "${t.name}"`)
    await step(`${key} on the tabs`)
  }
  check(new Set(tabs).size >= 3, `${theme}/keyboard/library: the arrow keys moved through the tabs (${tabs.join(' > ')})`)
  await tabToButton(/^Move to/, { back: true })
  await press('Enter')
  await page.waitForFunction(() => document.activeElement?.tagName === 'INPUT' && !!document.activeElement.closest('.card-action-panel'))
  await step('Enter opens the Move panel')
  await press('Escape')
  await page.waitForFunction(() => /^Move to/.test(document.activeElement?.textContent ?? ''))
  const expanded = await page.evaluate(() => document.activeElement.getAttribute('aria-expanded'))
  check(expanded === 'false', `${theme}/keyboard/library: Esc closes the Move panel with focus back on Move to… (aria-expanded ${expanded})`)
  await step('Esc closes the Move panel')
  await tabToButton(/^← Library/, { back: true })
  await press('Enter')
  await wait('.deck-nav')
  await page.waitForFunction((id) => document.activeElement?.getAttribute('data-card-link') === id, cardId)
  await step("Back returns to the card's row")
  // Bulk suspend: Space selects the row (its checkbox is just before the question), then Suspend; focus on the flash.
  // Then the same for Unsuspend, so the study flow below finds the card as before.
  const rowBox = (id) => !!document.activeElement?.matches('input[type="checkbox"]') && !!document.activeElement.closest('tr')?.querySelector(`[data-card-link="${id}"]`)
  for (const [action, flash] of [
    ['Suspend', 'Suspended 1 card'],
    ['Unsuspend', 'Unsuspended 1 card']
  ]) {
    await tabTo('Tab to the row checkbox', rowBox, cardId, { back: action === 'Suspend' })
    await press('Space')
    await page.getByText('1 selected').waitFor()
    await step('Space selects the row')
    await tabToButton(new RegExp(`^${action}$`), { back: true })
    await press('Enter')
    await page.getByRole('status').filter({ hasText: flash }).waitFor()
    await page.waitForFunction((text) => document.activeElement?.matches('[role="status"]') && document.activeElement.textContent.includes(text), flash)
    await step(`Enter on ${action} shows "${flash}" with focus on it`)
    const want = action === 'Suspend' ? 'Suspended' : null
    const rowBadge = () =>
      page.evaluate((id) => document.querySelector(`[data-card-link="${id}"]`)?.closest('tr')?.querySelector('.badge.suspension')?.textContent ?? null, cardId)
    let badge = await rowBadge()
    // The rows are refetched once main reports the change.
    for (let n = 0; n < 40 && badge !== want; n++) {
      await page.waitForTimeout(50)
      badge = await rowBadge()
    }
    check(badge === want, `${theme}/keyboard/library: after ${action} the row's badge is ${badge}`)
  }
  // Bulk Add tag: Space selects the row again, Enter on Add tag puts focus in its field, Enter applies the typed tag;
  // the flash says so and focus is back on Add tag (the selection is kept).
  await tabTo('Tab to the row checkbox', rowBox, cardId)
  await press('Space')
  await page.getByText('1 selected').waitFor()
  await step('Space selects the row')
  await tabToButton(/^Add tag$/, { back: true })
  await press('Enter')
  await page.waitForFunction(() => document.activeElement?.tagName === 'INPUT' && !!document.activeElement.closest('.tag-panel'))
  await step('Enter opens the Add tag panel in its field')
  await page.keyboard.type('exam-2')
  await press('Enter')
  await page.getByRole('status').filter({ hasText: 'Added “exam-2” to 1 card' }).waitFor()
  await page.waitForFunction(() => document.activeElement?.textContent === 'Add tag' && !document.querySelector('.tag-panel'))
  await step('Enter adds the tag, focus back on Add tag')
  const rowTags = () => page.evaluate((id) => [...(document.querySelector(`[data-card-link="${id}"]`)?.closest('tr')?.querySelectorAll('.tag-chip') ?? [])].map((c) => c.textContent), cardId)
  let chips = await rowTags()
  for (let n = 0; n < 40 && !chips.includes('exam-2'); n++) {
    await page.waitForTimeout(50)
    chips = await rowTags()
  }
  check(chips.includes('exam-2'), `${theme}/keyboard/library: after Add tag the row shows the exam-2 chip (${chips.join(', ')})`)
  // Back down to the card's row (the flash is above the deck list), where the next step Shift+Tabs up from.
  await tabTo("Tab back to the card's row", (id) => document.activeElement?.getAttribute('data-card-link') === id, cardId)

  // Study options: open a deck from the pane's deck list, open its Study options with Enter, close it with Esc.
  await tabTo('Shift+Tab to the Biology deck', () => !!document.activeElement?.matches('button.subdeck-name') && document.activeElement.textContent === 'Biology', undefined, { back: true })
  await press('Enter')
  await page.waitForFunction(() => document.querySelector('h1.breadcrumb')?.textContent === 'Biology')
  await step('Enter opens the deck')
  await tabToButton(/^Study options$/)
  await press('Enter')
  await page.waitForFunction(() => !!document.activeElement?.closest('form.deck-options'))
  const optionsFocus = await page.evaluate(() => document.activeElement.closest('[role="radiogroup"]')?.getAttribute('aria-label'))
  check(optionsFocus === 'New cards per day', `${theme}/keyboard/library: Study options opens with focus on its first control (${optionsFocus})`)
  await step('Enter opens Study options')
  await press('Escape')
  await page.waitForFunction(() => document.activeElement?.textContent === 'Study options')
  const optionsClosed = await page.locator('form.deck-options').count()
  check(optionsClosed === 0, `${theme}/keyboard/library: Esc closes Study options with focus back on its button`)
  await step('Esc closes Study options')

  // Write cards: a free-text card with Enter, Enter; Esc shows the session review, Enter goes back to writing.
  await k.begin('write cards')
  await section(2)
  await heading('Write cards')
  await page.waitForFunction(() => document.activeElement?.tagName === 'TEXTAREA')
  await step('Ctrl+2 opens Write cards in the Question field')
  await page.keyboard.type(WRITTEN[0])
  await press('Enter')
  await step('Enter moves to the Answer')
  await page.keyboard.type(WRITTEN[1])
  await press('Enter')
  await page.getByRole('button', { name: /^End session/ }).waitFor()
  await page.waitForFunction(() => document.activeElement?.tagName === 'TEXTAREA' && document.activeElement.value === '')
  await step('Enter submits the card, focus back in Question')
  await press('Escape')
  await page.getByText(/^Session review: 1 card/).waitFor()
  await step('Esc shows the session review')
  await press('Enter')
  await page.getByText(/^Session review/).waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.activeElement?.tagName === 'TEXTAREA')
  await step('Enter returns to writing')

  // A tagged card with an image in its Answer: Tab from the Answer to Insert image…, Enter (the e2e dialog picks the
  // fixture image), focus back in the Answer with the reference; Tab to Preview, Enter draws it; Tab to Tags, Enter
  // submits. No control on the way is a reverse card checkbox.
  await page.keyboard.type(TAGGED[0])
  await press('Enter')
  await page.keyboard.type(TAGGED[1])
  await tabToButton(/^Insert image…$/)
  const noReverse = await page.evaluate(
    () =>
      ![...document.querySelectorAll('form label')].some((l) => /reverse/i.test(l.textContent ?? '')) &&
      [...document.querySelectorAll('input[name="card-mode"]')].map((r) => r.value).join() === 'free,mcq'
  )
  check(noReverse, `${theme}/keyboard/write cards: Write cards has no reverse card checkbox and no Cloze card type`)
  await press('Enter')
  await page.waitForFunction((re) => {
    const el = document.activeElement
    return !!el?.matches('textarea') && /^Answer/.test(el.closest('label')?.textContent ?? '') && new RegExp(re).test(el.value)
  }, TRAILING_REF.source)
  await step('Enter on Insert image… puts the image in the Answer, focus back in the Answer')
  await tabToButton(/^Preview$/)
  await press('Enter')
  await page.waitForFunction(() => {
    const img = document.querySelector('.image-preview img.media-image')
    return document.activeElement?.getAttribute('aria-pressed') === 'true' && !!img && img.complete && img.naturalWidth > 0
  })
  await step('Enter on Preview draws the image')
  await tabTo('Tab to Tags', () => !!document.activeElement?.matches('.write-tags input'))
  await page.keyboard.type(WRITE_TAGS)
  await press('Enter')
  const inEmptyQuestion = () =>
    document.activeElement?.tagName === 'TEXTAREA' && document.activeElement.value === '' && /^Question/.test(document.activeElement.closest('label')?.textContent ?? '')
  await page.waitForFunction(inEmptyQuestion)
  await step('Enter in Tags submits the tagged card, focus back in Question')
  const kept = await page.evaluate(() => document.querySelector('.write-tags input')?.value)
  check(kept === WRITE_TAGS, `${theme}/keyboard/write cards: Tags stay filled (${kept})`)

  // Check what was saved, then delete it again (not a keyboard step: setup), so Study sees the same queue as before.
  const saved = await page.evaluate(async (question) => {
    const cards = await window.api.invoke('cards:list', [undefined])
    const mine = (Array.isArray(cards) ? cards : []).filter((c) => c.question === question)
    const out = mine.map((c) => ({ answer: c.answer, note: c.note?.kind ?? null, tags: c.tags }))
    for (const c of mine) await window.api.invoke('cards:delete', [c.id])
    return out
  }, TAGGED[0])
  check(
    saved.length === 1 && saved[0].note === null && saved[0].tags.join(' ') === WRITE_TAGS && new RegExp(`^${TAGGED[1]} ?${TRAILING_REF.source}`).test(saved[0].answer),
    `${theme}/keyboard/write cards: one standalone card with the tags ${WRITE_TAGS} and the image in its answer was saved (${JSON.stringify(saved)})`
  )

  // A self-marked card: Question, Enter, Answer; Tab to Self-marked (after Tags), Space checks it; Tab to Submit,
  // Enter saves it, the status line says it is self-marked and focus is back in the Question.
  await page.keyboard.type(SELF_MARKED[0])
  await press('Enter')
  await page.keyboard.type(SELF_MARKED[1])
  const onSelfMark = () => document.activeElement?.matches('input[type="checkbox"]') && /^Self-marked$/.test(document.activeElement.closest('label')?.textContent?.trim() ?? '')
  await tabTo('Tab to Self-marked', onSelfMark)
  await press('Space')
  await page.waitForFunction(() => document.activeElement?.checked === true)
  await step('Space checks Self-marked')
  await tabToButton(/^Submit and write the next/)
  await press('Enter')
  await page.getByRole('status').filter({ hasText: 'Saved as self-marked: no checks will be generated.' }).waitFor()
  await page.waitForFunction(inEmptyQuestion)
  await step('Enter on Submit saves the self-marked card, focus back in Question')
  // Check what was saved (ready, self-marked, due now, never queued), then delete it again (setup, as above).
  const selfMarked = await page.evaluate(async (question) => {
    const cards = await window.api.invoke('cards:list', [undefined])
    const mine = (Array.isArray(cards) ? cards : []).filter((c) => c.question === question)
    const due = mine.length ? await window.api.invoke('study:due', [[mine[0].deck_id], undefined, new Date().getTimezoneOffset(), { ignoreLimits: true }]) : []
    const out = mine.map((c) => ({ status: c.status, manual: c.manual_marking, due: Array.isArray(due) && due.some((i) => i.card.id === c.id) }))
    for (const c of mine) await window.api.invoke('cards:delete', [c.id])
    return out
  }, SELF_MARKED[0])
  check(
    selfMarked.length === 1 && selfMarked[0].status === 'ready' && selfMarked[0].manual === true && selfMarked[0].due === true,
    `${theme}/keyboard/write cards: one self-marked card was saved ready, self-marked and due (${JSON.stringify(selfMarked)})`
  )

  await variantsWalkthrough(page, theme, k, inEmptyQuestion)
  await fromFileSteps(page, theme, app, k)

  // Section shortcuts leave text fields alone: Shift+Tab out of the Question first.
  await tabTo('Shift+Tab out of the Question', () => document.activeElement instanceof HTMLButtonElement, undefined, { back: true })

  // Study: Enter starts, each card answered and Next with Enter, Back with Enter at the end.
  await k.begin('study')
  await section(3)
  await page.waitForFunction(() => /^Start session/.test(document.activeElement?.textContent ?? ''))
  await step('Ctrl+3 opens Study on Start session')
  await press('Enter')
  await wait('.session-progress')
  // More cards than the fixture's study queue holds: hitting the cap means the session never ended.
  const STUDY_CAP = 12
  let answered = 0
  // The app keeps Electron's default menu, whose Edit > Undo has CmdOrCtrl+Z: the undo steps below show the page
  // still gets the key (it handles it first and claims it only when it undoes a rating).
  const menuUndo = await app.evaluate(({ Menu }) =>
    (Menu.getApplicationMenu()?.items ?? []).flatMap((i) => i.submenu?.items ?? []).some((i) => i.role?.toLowerCase() === 'undo')
  )
  check(menuUndo, `${theme}/keyboard/study: the default application menu has Edit > Undo`)
  let undoneOnce = false
  let typingChecked = false
  const progressAndQuestion = () =>
    page.evaluate(() => `${document.querySelector('.session-progress-text')?.textContent}|${document.querySelector('.question')?.textContent}`)
  const answerWithKeys = async (state, right) => {
    if (state === 'mcq') {
      const n = await page.evaluate((r) => [...document.querySelectorAll('.mcq-choice')].findIndex((b) => b.textContent.trim().endsWith(r)), right)
      await press(String(Math.max(0, n) + 1))
    } else await page.keyboard.type(right ?? 'I do not know.')
    await press('Enter')
    await page.getByRole('button', { name: /^Next/ }).waitFor()
  }
  for (; answered < STUDY_CAP; answered++) {
    const state = await page.evaluate(() =>
      document.body.textContent.includes('Session complete') ? 'done' : document.querySelector('.mcq-choices') ? 'mcq' : document.querySelector('.panel textarea') ? 'free' : 'other'
    )
    if (state === 'done') break
    await step(`card ${answered + 1} shown`)
    // The right answer, from the fixture (the stub marker passes an answer that names the key point).
    const question = (await page.locator('.question').first().textContent()).trim()
    const right = ANSWERS.get(question)
    check(right !== undefined, `${theme}/keyboard/study: card ${answered + 1} is a known card ("${question}")`)
    // Ctrl/⌘+Z in the answer box (an earlier card is undoable) is text undo: no rating is undone.
    if (state === 'free' && answered > 0 && !typingChecked) {
      typingChecked = true
      const before = await progressAndQuestion()
      const undoable = await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => /^Undo last answer/.test(b.textContent ?? '') && !b.disabled))
      await press(`${k.mod}+z`)
      await page.waitForTimeout(200)
      const after = await progressAndQuestion()
      const inBox = await page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA')
      check(undoable && after === before && inBox, `${theme}/keyboard/study: Ctrl/⌘+Z in the answer box undoes no rating (undoable ${undoable}; ${before} → ${after}; in the box ${inBox})`)
      await step('Ctrl/⌘+Z in the answer box leaves the ratings alone')
      // Bury this card from the keyboard: Shift+Tab out of the answer box to Bury in the session tools row, Enter.
      const total = (t) => Number(/of (\d+)/.exec(t)?.[1])
      await tabToButton(/^Bury$/, { back: true, within: '.study-session-tools' })
      await press('Enter')
      await page.waitForFunction(
        (b) =>
          document.body.textContent.includes('Session complete') ||
          (`${document.querySelector('.session-progress-text')?.textContent}|${document.querySelector('.question')?.textContent}` !== b &&
            (document.activeElement?.tagName === 'TEXTAREA' || !!document.activeElement?.matches('.mcq-choices'))),
        before
      )
      const afterBury = await progressAndQuestion()
      check(
        afterBury.split('|')[1] !== question && total(afterBury) === total(before) - 1,
        `${theme}/keyboard/study: Bury shows the next card and the total shrinks by one (${before} → ${afterBury})`
      )
      await step('Enter on Bury: the next card, focus in its answer')
      // Unbury it again (not a keyboard step: setup), so the card is due as before for anything after.
      const unburied = await page.evaluate(async (q) => {
        const cards = await window.api.invoke('cards:list', [undefined])
        const card = Array.isArray(cards) ? cards.find((c) => c.question === q) : undefined
        if (!card?.buried_until) return false
        await window.api.invoke('cards:unbury', [[card.id]])
        return true
      }, question)
      check(unburied, `${theme}/keyboard/study: the buried card was buried, and is unburied again`)
      continue
    }
    await answerWithKeys(state, right)
    await step(`card ${answered + 1} result`)
    // Ctrl/⌘+Z on the result: the same question again, unanswered, with focus in its answer box; then answer it again.
    if (!undoneOnce) {
      undoneOnce = true
      const before = await progressAndQuestion()
      await press(`${k.mod}+z`)
      await page.waitForFunction(
        () =>
          ![...document.querySelectorAll('button')].some((b) => /^Next/.test(b.textContent ?? '')) &&
          (document.activeElement?.tagName === 'TEXTAREA' || !!document.activeElement?.matches('.mcq-choices'))
      )
      const after = await progressAndQuestion()
      check(after === before, `${theme}/keyboard/study: Ctrl/⌘+Z on the result shows the same question again (${before} → ${after})`)
      await step('Ctrl/⌘+Z undoes the rating: the question is back with focus in its answer box')
      await answerWithKeys(state, right)
      await step(`card ${answered + 1} result, answered again`)
    }
    const shown = await progressAndQuestion()
    // Enter means Next once the result guard is over; inside it Enter is swallowed. So press until the result (its
    // Next button) is gone, never again after that: a further Enter could act on the next card.
    let pressed = false
    for (let tries = 0; tries < 10 && !pressed; tries++) {
      await press('Enter')
      pressed = await page
        .waitForFunction(() => ![...document.querySelectorAll('button')].some((b) => /^Next/.test(b.textContent ?? '')), undefined, { timeout: 150 })
        .then(() => true)
        .catch(() => false)
    }
    check(pressed, `${theme}/keyboard/study: Enter on Next leaves the card ${answered + 1} result`)
    if (!pressed) throw new Error('keyboard walkthrough: Next did not move on')
    // The next card (its tracker or question changed) or the summary.
    await page.waitForFunction(
      (before) =>
        document.body.textContent.includes('Session complete') ||
        (!!document.querySelector('.question') &&
          `${document.querySelector('.session-progress-text')?.textContent}|${document.querySelector('.question')?.textContent}` !== before),
      shown
    )
  }
  const complete = await page.evaluate(() => document.body.textContent.includes('Session complete'))
  check(complete, `${theme}/keyboard/study: the session ended within the walkthrough's ${STUDY_CAP}-card cap (answered ${answered})`)
  await page.getByText('Session complete').waitFor()
  check(answered > 0, `${theme}/keyboard/study: the session answered ${answered} cards`)
  await page.waitForFunction(() => /^Back/.test(document.activeElement?.textContent ?? ''))
  await step('session complete on Back')
  await press('Enter')
  await page.waitForFunction(() => /^Start session/.test(document.activeElement?.textContent ?? ''))
  await step('Back returns to the lobby')

  // Exam on the "Exam practice" deck: answered with keys, the navigator, a flag, submit and confirm, results, review.
  await k.begin('exam')
  await section(4)
  await page.waitForFunction(() => /^Start exam/.test(document.activeElement?.textContent ?? ''))
  await step('Ctrl+4 opens Exam on Start exam')
  await tabTo('Tab to the deck picker', () => !!document.activeElement?.matches('.picker-button'), undefined, { back: true })
  await press('ArrowDown')
  await wait('.picker-pop')
  await step('↓ opens the deck picker')
  const rows = await page.locator('.picker-pop [role="option"]').count()
  for (let n = 0; n < rows; n++) {
    if (n > 0) await press('ArrowDown')
    const row = await page.evaluate(() => {
      const hi = document.querySelector('.picker-pop .picker-row.hi')
      return hi ? { name: hi.getAttribute('aria-label') ?? hi.textContent, selected: hi.getAttribute('aria-selected') === 'true' } : null
    })
    if (row && (row.name === 'Exam practice') !== row.selected) await press('Space')
  }
  await press('Escape')
  await wait('.picker-pop', { state: 'detached' })
  const chosen = await page.locator('.picker-button .chip').allTextContents()
  check(chosen.length === 1 && chosen[0].includes('Exam practice'), `${theme}/keyboard/exam: the picker chose only "Exam practice" (${chosen.join(', ') || 'none'})`)
  await step('Esc closes the deck picker')
  await tabTo('Tab to Questions', () => document.activeElement?.closest('label')?.textContent.includes('Questions') && document.activeElement.tagName === 'INPUT')
  await press(`${k.mod}+A`)
  await page.keyboard.type('3')
  await tabToButton(/^Start exam/)
  await press('Enter')
  await page.getByRole('progressbar', { name: 'Exam progress' }).waitFor()
  /** Answers the question shown with keys: the number of the "Na" option, or typed text; Enter saves. */
  const answerExam = async (label) => {
    await page.waitForFunction(() => !!document.querySelector('.mcq-choices, .panel textarea'))
    await step(`${label} shown`)
    // Focus elsewhere (the flag button, say): Shift+Tab back to the answer box or an option.
    const inAnswer = () => !!document.activeElement?.matches('.panel textarea, .mcq-choices, .mcq-choice')
    if (!(await page.evaluate(inAnswer))) await tabTo(`Shift+Tab back to the ${label} answer`, inAnswer, undefined, { back: true })
    const na = await page.evaluate(() => [...document.querySelectorAll('.mcq-choice')].findIndex((b) => /Na$/.test(b.textContent.trim())))
    if (na >= 0) await press(String(na + 1))
    else await page.keyboard.type('The nucleus.')
    const shown = await page.locator('.session-progress-text').textContent()
    await press('Enter')
    await page.waitForFunction((s) => document.querySelector('.session-progress-text')?.textContent !== s, shown)
  }
  await answerExam('question 1')
  await page.locator('.session-progress-text', { hasText: 'Question 2 of 3' }).waitFor()
  await tabTo('Tab to the question navigator', () => !!document.activeElement?.matches('.session-progress-text'), undefined, { back: true })
  await press('Enter')
  await page.getByRole('listbox', { name: 'Questions' }).waitFor()
  await step('Enter opens the question navigator')
  await press('End')
  await press('Enter')
  await page.locator('.session-progress-text', { hasText: 'Question 3 of 3' }).waitFor()
  await step('End, Enter jumps to question 3')
  await tabToButton(/Come back to this/)
  await press('Enter')
  await page.waitForSelector('.flag-toggle[aria-pressed="true"]')
  await step('Enter flags the question')
  await answerExam('question 3')
  await answerExam('question 2')
  await heading('Review', 3)
  await step('review step')
  await tabToButton(/^Submit exam$/)
  await press('Enter')
  await wait('.confirm')
  await step('Enter opens the submit confirmation')
  await tabToButton(/^Submit exam$/, { within: '.confirm' })
  await press('Enter')
  await heading('Marking', 2)
  await page.locator('button:not([disabled])', { hasText: 'See results' }).waitFor()
  await step('marking finished')
  await tabToButton(/See results/)
  await press('Enter')
  await heading('Exam results')
  await page.waitForFunction(() => /^Back/.test(document.activeElement?.textContent ?? ''))
  await step('results open on Back')
  await tabToButton(/^Review questions/, { back: true })
  await press('Enter')
  await heading('Exam review')
  await step('Enter opens the review')
  const first = await page.locator('.session-progress-text').textContent()
  await press('ArrowRight')
  await page.waitForFunction((s) => document.querySelector('.session-progress-text')?.textContent !== s, first)
  await step('→ shows the next question')
  await press('Escape')
  await heading('Exam results')
  await step('Esc returns to the results')

  // Back to the Library for the package import.
  await k.begin('library')
  await section(1)
  await wait('.deck-nav')
  await page.waitForFunction(() => document.activeElement?.tagName === 'H1')
  await step('Ctrl+1 opens the Library')

  // Deck package import with keys alone (the dialog stubbed to pick E2E_PACKAGE): the preview's counts, mapping and
  // samples (maths typeset, image drawn), a re-plan from the question field, then Import as self-marked with history.
  await k.begin('package import')
  await packageImportByKeyboard(page, theme, k)
  // Exam planner on "Exam practice" (its cards are still unstarted: the exam left their schedules alone).
  await k.begin('exam planner')
  await examPlannerByKeyboard(page, theme, k)
  await k.begin('done')
  // The guard itself is live: a synthetic mousedown is counted (and then dropped).
  const counted = await page.evaluate(() => {
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, detail: 1 }))
    return window.__e2eMouseEvents.splice(0).length
  })
  check(counted === 1, `${theme}/keyboard: the mouse guard counts mouse events (${counted})`)
}

/** The text shown on the page names no other app. */
const namesOtherApp = (page) => page.evaluate(() => /\banki\b/i.test(document.body.innerText))

/** Waits for the package preview's first sample row to read `question` / `answer` (text only, maths as written). */
const sampleRow = (page) =>
  page.evaluate(() => {
    const cells = [...(document.querySelector('.package-samples tbody tr')?.querySelectorAll('td') ?? [])]
    return cells.map((c) => c.textContent.trim())
  })

/** The cards and their review-log sources in the imported Bio / Cells deck (the fixture has its own "Cells"). */
const importedCells = (page) =>
  page.evaluate(async () => {
    const decks = await window.api.invoke('decks:list', [{ includeArchived: true }])
    const bio = decks.find((d) => d.name === 'Bio' && !d.parent_id)
    const cells = bio && decks.find((d) => d.name === 'Cells' && d.parent_id === bio.id)
    const cards = cells ? await window.api.invoke('cards:list', [cells.id]) : []
    if (!Array.isArray(cards)) return { error: JSON.stringify(cards) }
    const logs = await Promise.all(cards.map((c) => window.api.invoke('history:log', [c.id])))
    return { questions: cards.map((c) => c.question), sources: logs.map((l) => (Array.isArray(l) ? l.map((e) => e.source) : l)) }
  })

/** Checks an opened package preview of E2E_PACKAGE: counts, mapping, skipped reverse card, maths and the image drawn. */
async function packagePreviewChecks(page, where) {
  const counts = await page.locator('.package-counts').textContent()
  check(counts === '2 cards to import · 2 new decks · 1 tag · 1 image · 3 history entries on 1 card', `${where}: the preview counts the package ("${counts}")`)
  const mapping = await page.evaluate(() => {
    const nt = document.querySelector('.package-note-type')
    const sel = (label) => [...nt.querySelectorAll('label')].find((l) => l.textContent.startsWith(label))?.querySelector('select')
    const name = (s) => s?.selectedOptions[0]?.textContent
    return `${nt.querySelector('legend').textContent}: ${name(sel('Question'))} → ${name(sel('Answer'))}`
  })
  check(mapping === 'Note type “Basic”: 2 notes, 2 to import: Front → Back', `${where}: the note type's field mapping is shown (${mapping})`)
  const skips = await page.locator('.package-skips').textContent()
  check(/1 card: Reverse cards aren’t supported/.test(skips), `${where}: the reverse card is listed as not supported ("${skips}")`)
  await page.waitForFunction(() => {
    const img = document.querySelector('.package-samples img.media-image')
    return img?.complete && img.naturalWidth > 0
  })
  const drawn = await page.evaluate(() => ({
    maths: document.querySelectorAll('.package-samples .katex').length,
    src: document.querySelector('.package-samples img.media-image')?.getAttribute('src')?.slice(0, 22)
  }))
  // Not stored before the import, the image comes from the open package.
  check(drawn.maths === 1 && drawn.src === 'data:image/png;base64,', `${where}: the sample draws its maths and its image from the package (${JSON.stringify(drawn)})`)
  check(!(await namesOtherApp(page)), `${where}: no shown text names another app`)
}

/**
 * The exam planner with keys alone: the deck search opens "Exam practice", Study options set its new-card limit to 0
 * (so the plan is behind), Enter opens its Exam planner on the date field, a date ten days ahead is typed (in the field
 * order of the renderer's locale) and set with Enter, the plan shows behind with its optimism note, Enter on "Use N new
 * cards a day" sets the deck's limit to N and says on track with focus on that status, and Esc closes the panel with
 * focus back on its button.
 */
async function examPlannerByKeyboard(page, theme, k) {
  const { step, tabTo, tabToButton, press } = k
  const where = `${theme}/keyboard/exam planner`
  await tabTo('Shift+Tab to the deck search', () => !!document.activeElement?.matches('input.deck-nav-search'), undefined, { back: true })
  await page.keyboard.type('Exam practice')
  await press('Enter')
  await page.waitForFunction(() => document.querySelector('.deck-header h1')?.textContent === 'Exam practice')
  await step('Enter in the deck search opens Exam practice')
  // Behind schedule first: a custom limit of 0 new cards a day, set in Study options with keys.
  await tabToButton(/^Study options$/)
  await press('Enter')
  await page.waitForFunction(() => document.activeElement?.closest('[role="radiogroup"]')?.getAttribute('aria-label') === 'New cards per day')
  await press('ArrowRight')
  await tabTo('Tab to the custom new cards a day', () => document.activeElement?.getAttribute('aria-label') === 'Custom new cards per day')
  await press(`${k.mod}+a`)
  await page.keyboard.type('0')
  await press('Enter')
  await page.waitForFunction(() => document.activeElement?.textContent === 'Study options' && !document.querySelector('form.deck-options'))
  const zero = await page.locator('.deck-limits').textContent()
  check(zero.startsWith('Limits: 0 new'), `${where}: Study options set Exam practice to 0 new cards a day ("${zero}")`)
  await step('Enter saves a custom limit of 0 new cards a day')
  await tabToButton(/^Exam planner$/)
  await press('Enter')
  await page.waitForFunction(() => document.activeElement?.matches('input[type="date"]'))
  await step('Enter opens the Exam planner on its date field')
  const date = await page.evaluate(() => {
    const d = new Date()
    d.setDate(d.getDate() + 10)
    const parts = { year: String(d.getFullYear()), month: String(d.getMonth() + 1).padStart(2, '0'), day: String(d.getDate()).padStart(2, '0') }
    const order = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(d)
      .map((p) => p.type)
      .filter((t) => t in parts)
    return { iso: `${parts.year}-${parts.month}-${parts.day}`, typed: order.map((t) => parts[t]) }
  })
  for (const part of date.typed) await page.keyboard.type(part)
  const typed = await page.evaluate(() => document.activeElement?.value)
  check(typed === date.iso, `${where}: the date typed into the field reads ${date.iso} (${typed})`)
  await press('Enter')
  const status = page.locator('.exam-planner [role="status"]')
  await status.filter({ hasText: /^Exam in 10 days\. Behind: your limit of 0 new cards a day is too low\.$/ }).waitFor()
  check(await page.getByText('Assumes you get every review right, so expect more reviews and lower recall than this.').isVisible(), `${where}: the plan says it is optimistic`)
  await step('Enter sets the date and the plan shows, behind')
  const use = await tabToButton(/^Use \d+ new cards? a day$/)
  const n = Number(/Use (\d+)/.exec(use.desc)?.[1])
  await press('Enter')
  await status.filter({ hasText: `On track: your limit of ${n} new card${n === 1 ? '' : 's'} a day` }).waitFor()
  await page.waitForFunction(() => document.activeElement?.matches('.exam-planner [role="status"]'))
  await step('Enter on "Use N new cards a day" says on track, focus on the status')
  const said = await status.textContent()
  const limits = await page.locator('.deck-limits').textContent()
  check(
    n > 0 && said === `Exam in 10 days. On track: your limit of ${n} new card${n === 1 ? '' : 's'} a day is enough.` && limits.startsWith(`Limits: ${n} new`),
    `${where}: the deck's limit is now ${n} and the plan is on track ("${said}", "${limits}")`
  )
  check(!(await page.getByRole('button', { name: /^Use \d+ new/ }).count()), `${where}: nothing more to apply`)
  await shot(page, theme, 'library-deck-exam-planner')
  await press('Escape')
  await page.waitForFunction(() => document.activeElement?.textContent === 'Exam planner')
  check((await page.locator('.exam-planner').count()) === 0, `${where}: Esc closes the planner with focus back on its button`)
  await step('Esc closes the Exam planner')
}

/** The keyboard walkthrough's package import step (see keyboardWalkthrough). */
async function packageImportByKeyboard(page, theme, k) {
  const { step, tabTo, tabToButton, press } = k
  const where = `${theme}/keyboard/package import`
  await tabToButton(/^Import$/, { back: true })
  await press('Enter')
  await page.waitForFunction(() => document.activeElement?.textContent === 'Choose CSV or text file…')
  await step('Enter opens the import panel on its file button')
  await tabToButton(/^Choose deck package…$/)
  await press('Enter')
  const heading = page.getByRole('heading', { name: 'Deck package: e2e-deck.apkg' })
  await heading.waitFor()
  await page.waitForFunction(() => document.activeElement?.matches('.package-heading'))
  await step('Enter on Choose deck package… opens the preview with focus on its heading')
  const status = await page.locator('.package-progress [role="status"]').textContent()
  check(status === 'Preview ready: 2 cards to import from e2e-deck.apkg.', `${where}: the ready preview is announced ("${status}")`)
  await packagePreviewChecks(page, where)
  await shot(page, theme, 'library-package-preview')

  const before = await sampleRow(page)
  await tabTo('Tab to the Question field', () => !!document.activeElement?.matches('.package-note-type select') && document.activeElement.closest('label').textContent.startsWith('Question'))
  await press('ArrowDown')
  await page.locator('.package-progress [role="status"]', { hasText: 'Preview updated' }).waitFor()
  await page.waitForFunction((q) => document.querySelector('.package-samples tbody tr td:nth-child(2)')?.textContent.trim() === q, before[0])
  const after = await sampleRow(page)
  check(after[0].startsWith('ATP, releasing') && after[1] === before[0], `${where}: ArrowDown on Question asks the Back field and the samples follow (${after.slice(0, 2).join(' / ')})`)
  check(await page.evaluate(() => !!document.activeElement?.matches('.package-note-type select')), `${where}: focus stays on the Question field after the re-plan`)
  await step('ArrowDown on Question re-plans the preview')
  await press('ArrowUp')
  await page.waitForFunction((q) => document.querySelector('.package-samples tbody tr td')?.textContent.trim() === q, before[0])
  await page.locator('.package-progress [role="status"]', { hasText: 'Preview updated' }).waitFor()

  await tabTo('Tab to Bring review history', () => document.activeElement?.closest('label')?.textContent.trim() === 'Bring review history')
  check(await page.evaluate(() => document.activeElement.checked), `${where}: Bring review history is on by default`)
  await tabToButton(/^Import as self-marked$/)
  await press('Enter')
  const flash = page.getByRole('status').filter({ hasText: /^Imported 2 cards/ })
  await flash.waitFor()
  await page.waitForFunction(() => document.activeElement?.matches('[role="status"]') && document.activeElement.textContent.startsWith('Imported 2 cards'))
  await step('Enter on Import as self-marked imports, focus on the summary')
  const summary = await flash.textContent()
  check(/3 review history entries kept/.test(summary) && /1 image/.test(summary), `${where}: the summary reports the cards and their history ("${summary}")`)
  check(!(await namesOtherApp(page)), `${where}: no shown text names another app after the import`)
  const got = await importedCells(page)
  const atp = got.questions?.indexOf('Which molecule stores energy?') ?? -1
  const log = { cards: got.questions?.length, entries: atp >= 0 ? got.sources[atp] : got }
  check(log.cards === 2 && log.entries.length === 3 && log.entries.every((s) => s === 'imported'), `${where}: two cards arrive, one with its three imported history entries (${JSON.stringify(log)})`)
}

/** What the e2e From file… pick reads (E2E_NOTES_FILE in src/main/e2e/run.ts): its sections' text. */
const NOTES_FILE_SECTIONS = {
  Cells: '# Cells\nCells are the smallest unit of life.',
  Energy: '# Energy\nMitochondria make ATP for the cell.',
  Genes: '# Genes\nDNA in the nucleus carries the genes.'
}

/**
 * Write cards' From notes, From file… with the keyboard (through the real sources IPC path and the built source
 * reader): the stated limits, a file over 20 MB and one with too much text refused inline with focus back on From
 * file… and the notes unchanged, then the three-section .md picked, two sections ticked with Space and Use selected
 * over typed notes; Undo brings the typed notes back; the same again, then Generate (the e2e generator stub drafts
 * one card per section) and Discard all. Ends back on Write.
 */
async function fromFileSteps(page, theme, app, k) {
  const { step, tabTo, tabToButton, press } = k
  const where = `${theme}/keyboard/write cards`
  await tabTo('Shift+Tab to the Source bar', () => document.activeElement?.matches('input[name="author-source"]'), undefined, { back: true })
  await press('ArrowRight')
  await page.waitForFunction(() => document.activeElement?.matches('input[name="author-source"][value="notes"]:checked'))
  await step('an arrow key on the Source bar opens From notes')
  const limits = (await page.locator('#from-file-limits').textContent()) ?? ''
  check(
    /^(PDF, )?Word, slides, text or Markdown, up to 20 MB and 20,000 characters of text\.$/.test(limits),
    `${where}: the accepted types and limits are stated next to From file… ("${limits}")`
  )
  const TYPED = 'My own notes'
  await tabTo('Tab to Notes', () => document.activeElement?.matches('textarea[placeholder="Paste your notes"]'))
  await page.keyboard.type(TYPED)
  await tabToButton(/^From file…$/)
  const notesValue = () => page.evaluate(() => document.querySelector('textarea[placeholder="Paste your notes"]')?.value)
  const alert = page.locator('.notice.bad[role="alert"]')
  for (const [kind, re, what] of [
    ['tooLarge', /20 MB/, 'a file over 20 MB'],
    ['tooLong', /20,000 characters/, 'a file with more than 20,000 characters of text']
  ]) {
    await app.evaluate((_e, pick) => globalThis.__vivaRecallE2e.nextSourcePick(pick), kind)
    await press('Enter')
    await alert.filter({ hasText: re }).waitFor()
    await page.waitForFunction(() => document.activeElement?.textContent === 'From file…')
    const msg = await alert.textContent()
    check((await notesValue()) === TYPED, `${where}: ${what} is refused inline ("${msg}") and the notes box is unchanged`)
    await step(`Enter on From file… with ${what}: the refusal, focus back on From file…`)
  }
  const want = `${NOTES_FILE_SECTIONS.Cells}\n\n${NOTES_FILE_SECTIONS.Energy}`
  const useTwo = async (first) => {
    await press('Enter')
    await page.waitForFunction(() => document.activeElement?.matches('.source-sections input[type="checkbox"]') && /^Cells/.test(document.activeElement.closest('label')?.textContent ?? ''))
    await step('Enter on From file… lists the sections, focus on the first')
    const labels = await page.evaluate(() => [...document.querySelectorAll('.source-sections-list label')].map((l) => l.textContent.split(' (')[0]))
    check(labels.join() === 'Cells,Energy,Genes', `${where}: the picked .md lists its three sections in order (${labels.join(', ')})`)
    await press('Space')
    await tabTo('Tab to the Energy section', () => /^Energy/.test(document.activeElement?.closest('label')?.textContent ?? ''))
    await press('Space')
    await page.waitForFunction(() => document.querySelectorAll('.source-sections-list input:checked').length === 2)
    await step('Space ticks two sections')
    if (first) await shot(page, theme, 'write-from-file')
    await tabToButton(/^Use selected$/)
    await press('Enter')
    await page.waitForFunction((w) => document.activeElement?.matches('textarea') && document.activeElement.value === w, want)
    await step('Enter on Use selected replaces the notes, focus in the notes box')
  }
  await useTwo(true)
  await press('Tab')
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Undo replacing notes')
  await step('Tab from the notes box reaches Undo')
  await press('Enter')
  await page.waitForFunction((t) => document.activeElement?.matches('textarea') && document.activeElement.value === t, TYPED)
  await step('Enter on Undo brings the typed notes back, focus in the notes box')
  await tabToButton(/^From file…$/)
  await useTwo(false)
  const generateOn = await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Generate' && !b.disabled))
  check(generateOn, `${where}: Generate is enabled with the two sections in the notes box`)
  await tabToButton(/^Generate$/)
  await press('Enter')
  await page.getByText('2 drafts', { exact: true }).waitFor()
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Draft 1 question')
  const questions = await page.evaluate(() => [...document.querySelectorAll('[aria-label$=" question"]')].map((t) => t.value))
  check(
    questions.join('|') === 'What do your notes say about Cells?|What do your notes say about Energy?',
    `${where}: Generate drafts a card from each used section (${questions.join(' | ')})`
  )
  await step('Enter on Generate shows the drafts, focus in the first draft')
  await tabToButton(/^Discard all$/)
  await press('Enter')
  await page.waitForFunction(() => document.activeElement?.textContent === 'Undo')
  await step('Enter on Discard all, focus on Undo')
  const picks = await app.evaluate(() => globalThis.__vivaRecallE2e.sourcePicks())
  check(picks === 4, `${where}: four From file… picks (${picks})`)
  await tabTo('Shift+Tab to the Source bar', () => document.activeElement?.matches('input[name="author-source"]'), undefined, { back: true })
  await press('ArrowLeft')
  await page.waitForFunction(() => document.activeElement?.matches('input[name="author-source"][value="write"]:checked'))
  await step('an arrow key on the Source bar goes back to Write')
}

/** The keyboard walkthrough on its own fresh app, so the main run's counts and queue are untouched. */
async function keyboardRun(theme) {
  console.log(`\n${theme} (keyboard only)`)
  const { app, page, userData } = await launch()
  try {
    await keyboardWalkthrough(page, theme, app)
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
}

/**
 * The deck package import in the import panel, on its own fresh app per theme: a package over the size limit and a
 * file that isn't one are explained inline with nothing imported (the screenshot), the preview of E2E_PACKAGE, then
 * an import with "Bring review history" unchecked whose cards start new. The picks are written by the e2e switch,
 * which also proves the package worker, the collection reader and the media store resolve from out/main.
 */
async function packageImportRun(theme) {
  console.log(`\n${theme} deck package import`)
  const { app, page, userData } = await launch()
  const where = `${theme}/package import`
  try {
    await nav(page, 'Settings')
    await page.getByRole('radio', { name: theme === 'light' ? 'Light' : 'Dark' }).check()
    await page.waitForFunction((t) => document.documentElement.getAttribute('data-theme') === t, theme)
    await nav(page, 'Library')
    await page.waitForSelector('.deck-nav')
    const cardCount = () =>
      page.evaluate(async () => {
        const all = await window.api.invoke('cards:list', [undefined])
        return Array.isArray(all) ? all.length : JSON.stringify(all)
      })
    const before = await cardCount()
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    const choose = page.getByRole('button', { name: 'Choose deck package…' })
    const alert = page.locator('.package-import [role="alert"]')

    await app.evaluate(() => globalThis.__vivaRecallE2e.nextPackagePick('unreadable'))
    await choose.click()
    await alert.filter({ hasText: /isn’t a deck package \(\.apkg\)/ }).waitFor()
    check(true, `${where}: a file that isn't a deck package is explained inline ("${await alert.textContent()}")`)

    await app.evaluate(() => globalThis.__vivaRecallE2e.nextPackagePick('tooLarge'))
    await choose.click()
    await alert.filter({ hasText: /the limit is 500 MB/ }).waitFor()
    const tooLarge = await alert.textContent()
    check(/500 MB/.test(tooLarge), `${where}: a package over 500 MB is explained inline ("${tooLarge}")`)
    check(await choose.evaluate((el) => el === document.activeElement), `${where}: focus is back on Choose deck package… after the error`)
    check(typeof before === 'number' && (await cardCount()) === before, `${where}: nothing is imported from the refused files (${before} cards)`)
    check(!(await namesOtherApp(page)), `${where}: no shown text names another app with an error shown`)
    await shot(page, theme, 'library-package-error')

    await choose.click()
    await page.getByRole('heading', { name: 'Deck package: e2e-deck.apkg' }).waitFor()
    await packagePreviewChecks(page, where)
    await page.getByLabel('Bring review history').uncheck()
    await page.getByRole('button', { name: 'Import as self-marked' }).click()
    const flash = page.getByRole('status').filter({ hasText: /^Imported 2 cards/ })
    await flash.waitFor()
    const summary = await flash.textContent()
    check(/started new, without review history/.test(summary), `${where}: the summary says the cards started new ("${summary}")`)
    const got = await importedCells(page)
    check(
      got.questions?.length === 2 && got.sources.every((l) => Array.isArray(l) && l.length === 0),
      `${where}: with history off two cards arrive with no review log (${JSON.stringify(got)})`
    )
    const picks = await app.evaluate(() => globalThis.__vivaRecallE2e.packagePicks())
    check(picks === 3, `${where}: three file picks (${picks})`)
    const blocked = await app.evaluate(() => globalThis.__vivaRecallE2e.blocked.length)
    check(blocked === 0, `${where}: no outbound request (${blocked})`)
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
}

/**
 * The Exam screen between exams: its setup form, then (scrolled to) the Past exams list holding the exams just taken.
 */
async function examSetupShots(page, theme) {
  // From the last exam's results, Back returns to the setup.
  await page.getByRole('button', { name: /^Back/ }).first().click()
  await page.getByRole('button', { name: /^Start exam/ }).waitFor()
  await shot(page, theme, 'exam-setup')
  const past = page.getByRole('heading', { name: 'Past exams' })
  await past.scrollIntoViewIfNeeded()
  const rows = await page.locator('table tbody tr').count()
  check(rows >= 2, `${theme}/exam-past-exams: the exams just taken are listed (${rows})`)
  await shot(page, theme, 'exam-past-exams')
}

/** Chooses only the deck named `name` in the Study lobby's deck picker. */
async function chooseStudyDeck(page, name) {
  const chips = page.locator('.picker-button .chip')
  for (let n = await chips.count(); n > 0; n--) await page.locator('.picker-button .chip-x').first().click()
  await page.locator('.picker-button').click()
  await page.getByRole('option', { name }).click()
  await page.keyboard.press('Escape')
}

/**
 * Screens the main run never reaches, on a fresh app per theme: a self-marked card's result with its rating
 * buttons, the setup wizard (setup marked unfinished, the window reloaded) and Calibration (the Laya marker, whose
 * status request the e2e switch blocks).
 */
async function extraScreensRun(theme) {
  console.log(`\n${theme} extra screens`)
  const { app, page, userData } = await launch()
  const where = `${theme}/extra screens`
  try {
    await nav(page, 'Settings')
    await page.getByRole('radio', { name: theme === 'light' ? 'Light' : 'Dark' }).check()
    await page.waitForFunction((t) => document.documentElement.getAttribute('data-theme') === t, theme)

    // A self-marked card in a deck of its own, due now: its result asks the learner to rate themselves.
    await page.evaluate(async () => {
      const deck = await window.api.invoke('decks:create', ['Self-marked', null])
      await window.api.invoke('cards:create', [deck.id, 'Name the powerhouse of the cell.', 'The mitochondrion.', [], { manual: true }])
      await window.api.invoke('cards:create', [deck.id, 'Name the cell part that holds its DNA.', 'The nucleus.', [], { manual: true }])
    })
    await nav(page, 'Study')
    await page.waitForSelector('.cal')
    await chooseStudyDeck(page, 'Self-marked')
    await page.getByRole('button', { name: /^Start session/ }).click()
    await page.locator('.panel textarea').fill('The mitochondrion.')
    await page.getByRole('button', { name: /^Submit/ }).click()
    // The session's first card (its order is not fixed): answer it whichever it is.
    const good = page.getByRole('button', { name: /^Good/ })
    await good.waitFor()
    const grades = await page.locator('.action-row button').allTextContents()
    check(['Again', 'Hard', 'Good', 'Easy'].every((g) => grades.some((t) => t.startsWith(g))), `${where}: a self-marked card offers the four ratings (${grades.join(', ')})`)
    await shot(page, theme, 'study-manual-rating')
    await good.click()
    await page.getByRole('button', { name: /^Next/ }).click()
    // Card 2, unanswered, its empty answer box focused: Esc ends the session with the one rated card in the summary.
    await page.locator('.panel textarea').waitFor()
    await page.waitForFunction(() => document.activeElement?.matches('.panel textarea'))
    await page.keyboard.press('Escape')
    await page.waitForSelector('text=Session complete')
    const summary = await page.locator('.panel h3').first().textContent()
    check(/^Session complete · 1 card ·/.test(summary ?? ''), `${where}: Esc on an unanswered card ends the session with the 1 rated card ("${summary}")`)
    await shot(page, theme, 'study-ended-early')

    // The setup wizard: setup marked unfinished and the window reloaded.
    const cfg = await page.evaluate(() => window.api.invoke('config:get', []))
    await page.evaluate((c) => window.api.invoke('config:save', [{ ...c, setupComplete: false }]), cfg)
    await page.reload()
    await page.locator('.setup-step').waitFor()
    await page.waitForFunction((t) => document.documentElement.getAttribute('data-theme') === t, theme)
    await shot(page, theme, 'setup-wizard')

    // Calibration: only offered for Laya.
    await page.evaluate((c) => window.api.invoke('config:save', [{ ...c, setupComplete: true, marker: { ...c.marker, kind: 'laya' } }]), cfg)
    await page.reload()
    await page.waitForSelector('nav.nav')
    await nav(page, 'Calibration')
    await page.getByRole('heading', { name: 'Marker calibration' }).waitFor()
    await page.waitForTimeout(300)
    await shot(page, theme, 'calibration')
    const llm = await app.evaluate(() => globalThis.__vivaRecallE2e.llmCalls())
    check(llm === 0, `${where}: no model call on these screens (${llm})`)
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
}

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
try {
  for (const theme of THEMES) {
    await run(theme)
    await keyboardRun(theme)
    await packageImportRun(theme)
    await extraScreensRun(theme)
  }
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
