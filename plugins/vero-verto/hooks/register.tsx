import { atom, read, update } from 'claude-code'
import type { EngineInterface, PromptSubmitInput, Register } from 'claude-code'

import type { Pane, Translation, View } from '../types'
import { guessLanguage, isProse, looksSecret } from './detect'
import { bandLanguages, baseLanguage, bump, filterLanguages, isCode, labelOf, languageOf, localeOf, ranked, usesFrom } from './languages'
import type { Uses } from './languages'
import {
  MOVE_LABELS,
  REMOVE_LABELS,
  REPLACE_NO,
  REPLACE_QUESTION,
  REPLACE_YES,
  RESTART_NOTE,
  cacheDirOf,
  fillRefusedToast,
  legacyBand,
  legacyCopies,
  legacyMarkdown,
  legacyToast,
  moveSteps,
  removeSteps,
  sourceOf,
  stoppedBand,
  stoppedMarkdown,
  stoppedToast,
} from './source-check'
import type { LegacyCopy, ScopeSettings, Source } from './source-check'
import { FAILED, MAX_CHARS, MAX_TOKENS, MODEL, SYSTEM, TIMEOUT_MS, buildPrompt, capText, excerpt, parseReply } from './translate'

// VeroVerto - The shift is swift.
// Copy text in Claude Code and read it in your language in one click.
//
// Claude Code copies what the person selects with the mouse (fullscreen layout). VeroVerto
// notices the new selection, offers a band of languages above the prompt for a few
// seconds, and a press opens a pane with the translation: one call to the small model.
// It never copies the selection itself, never puts anything into the prompt or the
// conversation, and keeps only counts of the languages picked, in its `$.store`.

const PLUGIN = 'vero-verto'
const DISPLAY = 'VeroVerto'
// What the move leaves in place, for the stopped message: a phrase such as
// "VeroVerto's cache lives in ~/.cache/vero-verto". `undefined` when the plugin keeps nothing.
const KEEPS: string | undefined = undefined

const TOAST = {
  error: 'VeroVerto could not do that.',
  unreadable: 'VeroVerto could not draw the translation.',
  paused: 'VeroVerto is paused: see the band above the prompt.',
  notCopied: 'VeroVerto could not copy: this surface has no clipboard it can reach.',
}

const PANE = 'vero-verto'
// How often the selection is looked at, and how long the band stays after a copy.
const POLL_MS = 300
const BAND_MS = 8000
const COPIED_MS = 2000
// The store's keys: language codes and decayed counts, never any text.
const PICKS_KEY = 'picks'
const PROMPTS_KEY = 'prompts'
// A prompt shorter than this says too little about the language it is written in.
const MIN_PROMPT_CHARS = 20
const RTL = new Set(['AR', 'FA', 'HE'])

const FULLSCREEN_NOTE =
  'VeroVerto works in the fullscreen layout, where selecting text copies it. Type `/tui fullscreen` to switch: Claude Code restarts and resumes this conversation. Or type `/vero-verto` followed by the text to translate.'
const APP_NOTE =
  'Type `/vero-verto` followed by the text, and pick a language in the pane. Where the app shows a plugin what you select, selecting text also offers a band above the prompt for a few seconds.'

const INITIAL: View = { source: { kind: 'dev' } }
const view = atom({ plugin: 'vero-verto', key: 'view' } as const, INITIAL)

// A conversation ends (a /clear included): the band goes, while where this copy came
// from and an open pane's content stay - the pane is still on screen.
const reset = ($: EngineInterface) => update($, view, cur => ({ ...INITIAL, source: cur.source, legacy: cur.legacy, pane: cur.pane }))

// --- the source check -------------------------------------------------------------------
// VeroVerto works only when installed from VeroPlugins (the `vero-plugins` marketplace) or
// loaded as a development copy. A copy from any other marketplace is stopped: every hook
// passes through, and the band above the prompt holds the commands that move it. A home
// copy beside an older copy of itself (enabled in the settings under another marketplace)
// stops too, so two copies never act together.

async function checkSource($: EngineInterface): Promise<{ source: Source; legacy?: LegacyCopy }> {
  try {
    let root = $.plugin.root
    let source = sourceOf(root)
    if (source.kind === 'dev') {
      // the test seam: only a development copy consults it, so no installed copy can opt out
      const testRoot = await $.env.get('VERO_TEST_ROOT')
      if (testRoot) source = sourceOf((root = testRoot))
    }
    if (source.kind !== 'home') return { source }
    const sources: ScopeSettings[] = []
    for (const scope of ['user', 'project', 'local'] as const) {
      sources.push({ scope, settings: await $.settings.read({ source: scope }).catch(() => undefined) })
    }
    // an old copy counts only when its install folder exists: a settings line alone never pauses
    for (const legacy of legacyCopies(PLUGIN, sources)) {
      const dir = cacheDirOf(root, legacy.marketplace, PLUGIN)
      if (dir !== undefined && (await $.fs.exists(dir).catch(() => false))) return { source, legacy }
    }
    return { source }
  } catch {
    return { source: { kind: 'dev' } }
  }
}

const isStopped = (v: View) => v.source.kind === 'foreign' || v.legacy !== undefined

// While a copy works, its source is re-read at most this often: another copy appearing
// beside it mid-session is rare, and the band tells the person to restart anyway. A
// stopped copy re-reads on every turn, so the old copy's removal is seen at the next Enter.
const RECHECK_MS = 10_000
let checkedAt = -Infinity

async function refreshSource($: EngineInterface, isForced: boolean): Promise<{ source: Source; legacy?: LegacyCopy }> {
  const v = await read($, view)
  const now = await $.clock.now()
  if (!isForced && !isStopped(v) && now - checkedAt < RECHECK_MS) return { source: v.source, legacy: v.legacy }
  checkedAt = now
  return checkSource($)
}

// The stopped message: the command's answer.
function stoppedMessage(v: View): string {
  if (v.legacy !== undefined) return legacyMarkdown(DISPLAY, PLUGIN, v.legacy)
  return stoppedMarkdown(DISPLAY, PLUGIN, v.source.kind === 'foreign' ? v.source.marketplace : '', KEEPS)
}

// Puts one move command into the prompt box, for the person to press Enter on. A draft
// already there is never overwritten without asking.
async function fillCommand($: EngineInterface, command: string, isConfirmed = false) {
  if (!isConfirmed) {
    const { text } = await $.prompt.read()
    if (text.trim() !== '' && text !== command) {
      await update($, view, cur => ({ ...cur, confirmingFill: command }))
      return
    }
  }
  await update($, view, cur => ({ ...cur, confirmingFill: undefined }))
  const filled = await $.prompt.fill({ text: command, mode: 'replace' })
  if (!filled.isFilled) $.ui.toast(fillRefusedToast(DISPLAY))
}

// The beginning of the text the pane works on, so the person sees what a pick sends; a
// text that looks like it holds a secret (only `/vero-verto` takes one) is not shown.
const SECRET_NOTE = 'The text looks like it holds a password or a key. It is sent only if you pick a language.'
const shownExcerpt = (text: string) => (looksSecret(text) ? SECRET_NOTE : excerpt(text))

// Every press runs through here, so a failure is a toast rather than an unhandled
// rejection.
const pressed = ($: EngineInterface, work: () => Promise<unknown>) => () => {
  void work().catch(() => $.ui.toast(TOAST.error))
}

// --- what the person uses -----------------------------------------------------------------
// Counted in `$.store` with a 30-day half-life: the languages picked (the band, the pane's
// row, the full list) and the languages the person's own prompts are written in.

// undefined when the store could not be read.
async function usesOf($: EngineInterface, key: string): Promise<Uses | undefined> {
  try {
    return usesFrom(await $.store.get(key))
  } catch {
    return undefined
  }
}

// A failed read is never followed by a write: it would put one count over all the others.
// Counts run one after another, so two close together never read the same value.
let counting: Promise<unknown> = Promise.resolve()

function count($: EngineInterface, key: string, code: string): Promise<void> {
  const run = counting.then(async () => {
    if (!isCode(code)) return
    const uses = await usesOf($, key)
    if (uses === undefined) return
    const now = await $.clock.now()
    await $.store.set(key, bump(uses, code, now))
  })
  counting = run.catch(() => undefined)
  return run
}

// The base language and the picks it was worked out from.
async function preferences($: EngineInterface, now: number): Promise<{ base?: string; picks: Uses }> {
  const picks = (await usesOf($, PICKS_KEY)) ?? {}
  const prompts = (await usesOf($, PROMPTS_KEY)) ?? {}
  const locale = localeOf(await $.env.get('LC_ALL').catch(() => undefined), await $.env.get('LANG').catch(() => undefined))
  return { base: baseLanguage(picks, prompts, locale, now), picks }
}

// --- the trigger: a new selection is a copy -----------------------------------------------
// Claude Code's own copy-on-select writes the clipboard directly and raises no `ui.copy`,
// so the selection is looked at every POLL_MS. A text seen twice in a row has settled (the
// drag is over); one already offered is not offered again until the person selects
// something else. The interval runs in an interactive session only, and the selection is
// first read once a surface has drawn in the fullscreen layout; it stops for good once the
// terminal reports the main-screen layout, where there is no selection to read. A render
// only notes the layout in the module: it starts nothing and writes no state. An interval
// the engine ended (a refused period) shows as ticks that stopped; the next session.start
// or turn.start starts a new one.

let poll: { cancel: () => void } | undefined
let isPolling = false
let lastText = ''
let candidate = ''
let isMainScreen = false
let isFullscreenSeen = false
// a surface other than the terminal has drawn: the desktop app, which has no layouts
let isAppSeen = false
let isInteractive = true
let lastTick = -Infinity
let nextId = 1
// Ticks missing this long mean the interval ended.
const STALE_MS = 10 * POLL_MS

async function watchCopies($: EngineInterface) {
  if (!isInteractive || isMainScreen) return
  const now = await $.clock.now()
  if (!isInteractive || isMainScreen) return
  if (poll !== undefined && now - lastTick < STALE_MS) return
  stopWatching()
  lastTick = now
  poll = $.clock.every(POLL_MS, () => {
    void pollSelection($).catch(() => undefined)
  })
}

function stopWatching() {
  try {
    poll?.cancel()
  } catch {
    // a timer of an environment that is gone: nothing left to stop
  }
  poll = undefined
}

async function pollSelection($: EngineInterface) {
  lastTick = await $.clock.now()
  if (isMainScreen) return stopWatching()
  // nothing is read before a surface has drawn in the fullscreen layout
  if (isPolling || !isFullscreenSeen) return
  isPolling = true
  try {
    if (isStopped(await read($, view))) return
    const selected = await $.ui.selection()
    const text = selected?.text ?? ''
    if (text.trim() === '') {
      lastText = ''
      candidate = ''
      return
    }
    if (text === lastText) return
    if (text !== candidate) {
      candidate = text
      return
    }
    candidate = ''
    lastText = text
    await offer($, text, selected?.requestId)
  } finally {
    isPolling = false
  }
}

// A copy happened: the band, unless the text is not worth one. All local, no model call.
async function offer($: EngineInterface, copied: string, requestId?: string) {
  // a tool call's row: its input or output, not something to read in another language
  if (requestId?.startsWith('toolu_')) return
  const text = copied.trim()
  if (!isProse(text) || looksSecret(text)) return
  const v = await read($, view)
  // a selection in the pane's own translation, or in the person's own draft
  const shown = v.pane?.target !== undefined ? v.pane.results[v.pane.target]?.text : undefined
  if (shown?.includes(text)) return
  const draft = (await $.prompt.read().catch(() => undefined))?.text ?? ''
  if (draft !== '' && draft.includes(text)) return

  const capped = capText(text)
  const now = await $.clock.now()
  const { base, picks } = await preferences($, now)
  const id = nextId++
  const langs = bandLanguages(base, picks, guessLanguage(capped.text), now)
  await update($, view, cur => ({ ...cur, band: { id, text: capped.text, isCut: capped.isCut, ...langs } }))
  $.clock.after(BAND_MS, () => {
    void dropBand($, id).catch(() => undefined)
  })
}

// Takes the band down: that one band, or whichever is up.
async function dropBand($: EngineInterface, id?: number) {
  const v = await read($, view)
  if (v.band === undefined || (id !== undefined && v.band.id !== id)) return
  await update($, view, cur => ({ ...cur, band: undefined }))
}

// --- the pane -------------------------------------------------------------------------------

async function openPane($: EngineInterface, pane: Pane, focus: boolean) {
  stopTranslations()
  await update($, view, cur => ({ ...cur, band: undefined, pane }))
  await $.ui.open({ id: PANE, title: DISPLAY, closeOnEscape: true, ...(focus ? { focus: true as const } : {}) })
}

const newPane = (text: string, isCut: boolean, chips: string[]): Pane => ({
  id: nextId++,
  text,
  isCut,
  chips: chips.filter(isCode),
  results: {},
  pending: [],
  failed: {},
  isPicking: false,
  filter: '',
  isCopied: false,
})

// A language pressed on the band that was drawn (`id`): the pane, with the band's
// languages as its row. A press for a band that is gone or replaced does nothing.
async function pressBand($: EngineInterface, id: number, code: string) {
  const band = (await read($, view)).band
  if (band === undefined || band.id !== id || !isCode(code)) return
  const chips = [...(band.base !== undefined ? [band.base] : []), ...band.popular]
  const pane: Pane = { ...newPane(band.text, band.isCut, chips), target: code }
  await openPane($, pane, false)
  await count($, PICKS_KEY, code)
  await translate($, code, pane.id)
}

// `[ … ]` on the band, or the command: the pane opens on the full list, with the keys.
async function openList($: EngineInterface, text: string, isCut: boolean, chips: string[]) {
  await openPane($, { ...newPane(text, isCut, chips), isPicking: true }, true)
}

// Patches the pane, but only while it still holds the text `id` names.
const patchPane = ($: EngineInterface, id: number, patch: (p: Pane) => Partial<Pane>) =>
  update($, view, cur => (cur.pane?.id === id ? { ...cur, pane: { ...cur.pane, ...patch(cur.pane) } } : cur))

// A language picked in the pane (its row or the full list): shown at once when it was
// translated before, else asked for.
async function choose($: EngineInterface, code: string) {
  const p = (await read($, view)).pane
  if (p === undefined || !isCode(code)) return
  await patchPane($, p.id, cur => ({
    target: code,
    isPicking: false,
    filter: '',
    isCopied: false,
    chips: cur.chips.includes(code) ? cur.chips : [...cur.chips, code],
  }))
  if (p.target !== code) await count($, PICKS_KEY, code)
  await translate($, code, p.id)
}

// The open pane's calls share one AbortController: a pane closed or replaced stops what
// it still waits for. Pane ids only grow, so a call for an older pane never takes the
// controller of a newer one: it gets a stopped signal and makes no request.
let calls: { id: number; stop: AbortController } | undefined

function signalFor(id: number): AbortSignal {
  if (calls !== undefined && calls.id > id) {
    const stopped = new AbortController()
    stopped.abort()
    return stopped.signal
  }
  if (calls?.id !== id) {
    stopTranslations()
    calls = { id, stop: new AbortController() }
  }
  return calls.stop.signal
}

function stopTranslations() {
  calls?.stop.abort()
  calls = undefined
}

// The calls on their way, by pane and language: marked before the first await, so two
// fast presses never start two calls. After a failed call the same language is not asked
// for again for RETRY_PAUSE_MS, so a held key cannot loop.
const asking = new Set<string>()
const RETRY_PAUSE_MS = 2000
let lastFailure: { key: string; at: number } | undefined

// One model call per language and text. A language translated already, or on its way,
// is never asked for again. Only while the pane still holds the text `paneId` names.
async function translate($: EngineInterface, code: string, paneId: number) {
  const key = `${paneId}:${code}`
  if (asking.has(key)) return
  asking.add(key)
  try {
    await ask($, code, paneId, key)
  } finally {
    asking.delete(key)
  }
}

async function ask($: EngineInterface, code: string, paneId: number, key: string) {
  const p = (await read($, view)).pane
  if (p === undefined || p.id !== paneId) return
  if (!isCode(code) || p.results[code] !== undefined || p.pending.includes(code)) return
  if (lastFailure?.key === key && (await $.clock.now()) - lastFailure.at < RETRY_PAUSE_MS) return
  const id = p.id
  await patchPane($, id, cur => ({ pending: [...cur.pending, code], failed: without(cur.failed, code) }))
  const signal = signalFor(id)
  let done: { translation: Translation } | { failed?: string }
  try {
    const r = await $.model.complete(
      { model: MODEL, system: SYSTEM, prompt: buildPrompt(p.text, code), maxTokens: MAX_TOKENS, timeoutMs: TIMEOUT_MS },
      { signal },
    )
    const translation = r.isAnswered ? parseReply(r.text) : undefined
    if (translation !== undefined) done = { translation }
    else if (r.isAnswered && r.usage.output_tokens >= MAX_TOKENS) done = { failed: FAILED.cut }
    else if (!r.isAnswered && r.reason === 'api-error') done = { failed: FAILED.apiError(r.error) }
    // stopped by the plugin (the pane closed, replaced, the session over): no reason to show
    else if (!r.isAnswered && r.reason === 'aborted') done = signal.aborted ? {} : { failed: FAILED.aborted }
    else done = { failed: FAILED.unreadable }
  } catch {
    done = { failed: FAILED.refused }
  }
  if ('failed' in done && done.failed !== undefined) lastFailure = { key, at: await $.clock.now() }
  await patchPane($, id, cur => ({
    pending: cur.pending.filter(c => c !== code),
    ...('translation' in done
      ? { results: { ...cur.results, [code]: done.translation } }
      : done.failed !== undefined
        ? { failed: { ...cur.failed, [code]: done.failed } }
        : {}),
  }))
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _dropped, ...rest } = record
  return rest
}

async function copyTranslation($: EngineInterface, text: string, surface: Parameters<EngineInterface['ui']['copy']>[0]['surface']) {
  const p = (await read($, view)).pane
  if (p === undefined) return
  const copied = await $.ui.copy({ text, surface })
  if (!copied.isCopied) return $.ui.toast(TOAST.notCopied)
  await patchPane($, p.id, () => ({ isCopied: true }))
  $.clock.after(COPIED_MS, () => {
    void patchPane($, p.id, () => ({ isCopied: false })).catch(() => undefined)
  })
}

// The plugin's own $.ui.close does not pass through its own ui.close hook, so Close
// drops the content itself.
async function closePane($: EngineInterface) {
  stopTranslations()
  await update($, view, cur => ({ ...cur, pane: undefined }))
  await $.ui.close({ id: PANE })
}

// --- the command ----------------------------------------------------------------------------

// What `/vero-verto` answers while the plugin works and nothing is selected: the name, the
// slogan, what it does, and the languages it would offer now.
async function statusText($: EngineInterface, isMain: boolean, isInApp: boolean): Promise<string> {
  const now = await $.clock.now()
  const { base, picks } = await preferences($, now)
  const { popular } = bandLanguages(base, picks, undefined, now)
  const offered = [...(base !== undefined ? [`→ ${base} (your language)`] : []), ...popular].join(', ')
  const used = ranked(picks, now).length
  return [
    '**VeroVerto** - *The shift is swift.*',
    '',
    'Copy text in Claude Code and read it in your language in one click.',
    '',
    isInApp
      ? APP_NOTE
      : isMain
        ? FULLSCREEN_NOTE
        : 'Select text with the mouse: Claude Code copies it, and for a few seconds a band above the prompt offers to translate it. With text selected, `/vero-verto` opens the full list of languages; so does `/vero-verto` followed by the text.',
    '',
    `The band offers now: ${offered}, and \`…\` for every language.`,
    used === 0 ? 'It learns the languages you pick; nothing picked yet.' : `It learns the languages you pick: ${used} so far.`,
  ].join('\n')
}

async function afterSubmit($: EngineInterface, e: PromptSubmitInput) {
  const v = await read($, view)
  if (isStopped(v)) return
  if (v.band !== undefined) await update($, view, cur => ({ ...cur, band: undefined }))
  const isTyped = e.origin.kind === 'composer' && e.command === undefined && e.isMeta === undefined
  if (isTyped && e.text.trim().length >= MIN_PROMPT_CHARS) {
    const code = guessLanguage(e.text)
    if (code !== undefined) await count($, PROMPTS_KEY, code)
  }
}

export const register: Register = on => {
  // Each step fails quiet: the session starts whatever happens here.
  on('session.start', async ($, e, next) => {
    const { source, legacy } = await refreshSource($, true).catch(() => ({ source: INITIAL.source, legacy: undefined }))
    await update($, view, () => ({ ...INITIAL, source, legacy })).catch(() => undefined)
    await $.command
      .register({
        name: 'vero-verto',
        description: 'VeroVerto: translate the selected text or the text typed after it, or see what it does',
      })
      .catch(() => undefined)
    stopWatching()
    lastText = ''
    candidate = ''
    isMainScreen = false
    isAppSeen = false
    isInteractive = e.isInteractive
    // stopped: the command answers, the band says how to move; nothing else happens
    if (legacy !== undefined) $.ui.toast(legacyToast(DISPLAY, legacy), { timeoutMs: 8000 })
    else if (source.kind === 'foreign') $.ui.toast(stoppedToast(DISPLAY, source.marketplace), { timeoutMs: 8000 })
    else await watchCopies($).catch(() => undefined)
    return next(e)
  })

  // A /clear ends the conversation with no session.start after it, and the plugin goes
  // on: the band goes, the pane keeps its content, the polling and the counts carry on.
  on('session.end', async ($, e, next) => {
    const done = await next(e)
    // the pane stays open across a /clear, so its translations still land
    if (e.reason !== 'clear') stopTranslations()
    await reset($).catch(() => undefined)
    return done
  })

  // The source is read again each turn: an install or uninstall mid-session is picked up
  // here (every turn while stopped, at most every 10 s while working).
  on('turn.start', async ($, e, next) => {
    try {
      const { source, legacy } = await refreshSource($, false)
      await update($, view, cur => ({ ...cur, source, legacy, confirmingFill: undefined }))
      if (isStopped({ source, legacy })) stopWatching()
      else await watchCopies($)
    } catch {
      // the turn starts whatever happens here
    }
    return next(e)
  })

  // With text selected, the keyboard route: the pane on the full list. Without, what the
  // plugin does and the languages it offers; outside fullscreen, how to turn it on.
  on('command.run', { command: 'vero-verto' }, async ($, e) => {
    const v = await read($, view)
    if (isStopped(v)) return { text: stoppedMessage(v) }
    // text typed after the command is the text to translate: the route that needs no
    // selection, on any surface
    const typed = e.args.trim()
    const isInApp = isAppSeen || (await $.session.surfaces().catch(() => [])).some(surface => surface !== 'terminal')
    const isMain = !isInApp && e.presentation?.isFullscreen === false
    let selected = typed !== '' || isMain ? undefined : await $.ui.selection().catch(() => undefined)
    // as for the band: a selection inside the person's own draft is not theirs to send
    const draft = selected === undefined ? '' : ((await $.prompt.read().catch(() => undefined))?.text ?? '')
    if (selected !== undefined && draft !== '' && draft.includes(selected.text.trim())) selected = undefined
    const text = typed || selected?.text.trim() || v.band?.text || ''
    if (text === '') return { text: await statusText($, isMain, isInApp) }
    if (selected !== undefined) lastText = selected.text
    const capped = capText(text)
    const now = await $.clock.now()
    const { base, picks } = await preferences($, now)
    const langs = bandLanguages(base, picks, guessLanguage(capped.text), now)
    await openList($, capped.text, capped.isCut, [...(langs.base !== undefined ? [langs.base] : []), ...langs.popular])
    return { text: 'VeroVerto: pick a language in the pane - type to narrow the list, Enter takes the first.' }
  }).catch(() => ({ text: TOAST.error }))

  // Typing in the prompt box means the person moved on: the band goes.
  on('prompt.edit', async ($, e, next) => {
    const v = await read($, view)
    if (isStopped(v) || v.band === undefined) return next(e)
    if (e.inputText !== '' || e.end > e.start) await update($, view, cur => ({ ...cur, band: undefined }))
    return next(e)
  }).catch(($, e, next) => next(e))

  // A prompt sent: the band goes, and the language of what the person typed is noted (the
  // language only, never the text). The prompt passes on unchanged.
  // The prompt goes on first; the band and the count follow without holding it.
  on('prompt.submit', async ($, e, next) => {
    const done = await next(e)
    void afterSubmit($, e).catch(() => undefined)
    return done
  }).catch(($, e, next) => next(e))

  // The pane closed by the person (the close mark, Esc) or unloaded: the content goes
  // with it.
  on('ui.close', { id: 'vero-verto' }, async ($, e, next) => {
    if (isStopped(await read($, view))) return next(e)
    stopTranslations()
    await update($, view, cur => ({ ...cur, pane: undefined }))
    return next(e)
  }).catch(($, e, next) => next(e))

  // The band above the prompt: while stopped, the reason and the buttons that put the
  // move commands into the prompt box (no ×: the row stays until the copy is moved).
  // While working, after a copy: `Translate: [ → PL ] [ EN ] [ DE ] [ FR ] [ … ]` for a
  // few seconds. What the plugins beneath drew stays under either row.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface === 'terminal' && e.viewport?.isFullscreen === false) isMainScreen = true
    // the desktop app has no layouts: whether it shows a plugin the selection is found by asking
    if (e.surface !== 'terminal') isAppSeen = true
    if (e.viewport?.isFullscreen === true || e.surface === 'desktop') isFullscreenSeen = true
    const v = await read($, view)
    if (e.props.hasSurvey) return next(e)
    if (!isStopped(v)) {
      const band = v.band
      if (band === undefined) return next(e)
      const { Box, Text, Button } = $.ui.resolve(e)
      const below = await next(e)
      const press = (code: string) => pressed($, () => pressBand($, band.id, code))
      const more = pressed($, async () => {
        if ((await read($, view)).band?.id !== band.id) return
        const chips = [...(band.base !== undefined ? [band.base] : []), ...band.popular]
        await openList($, band.text, band.isCut, chips)
      })
      return (
        <Box flexDirection="column">
          <Box flexDirection="row" gap={1}>
            <Text dimColor>Translate:</Text>
            {band.base !== undefined && (
              <Button key={`vero-verto-band:${band.base}`} variant="primary" onPress={press(band.base)}>
                {`→ ${band.base}`}
              </Button>
            )}
            {band.popular.map(code => (
              <Button key={`vero-verto-band:${code}`} onPress={press(code)}>
                {code}
              </Button>
            ))}
            <Button key="vero-verto-band:more" dimColor onPress={more}>
              …
            </Button>
          </Box>
          {below}
        </Box>
      )
    }
    const { Box, Text, Button } = $.ui.resolve(e)
    const below = await next(e)
    const legacy = v.legacy
    const marketplace = v.source.kind === 'foreign' ? v.source.marketplace : ''
    const fill = (command: string, isConfirmed = false) => pressed($, () => fillCommand($, command, isConfirmed))

    const buttons =
      v.confirmingFill !== undefined ? (
        <Box flexDirection="row" gap={1}>
          <Text>{REPLACE_QUESTION}</Text>
          <Button key="vero-verto-move:replace" variant="primary" onPress={fill(v.confirmingFill, true)}>
            {REPLACE_YES}
          </Button>
          <Button key="vero-verto-move:cancel" onPress={pressed($, () => update($, view, cur => ({ ...cur, confirmingFill: undefined })))}>
            {REPLACE_NO}
          </Button>
        </Box>
      ) : legacy !== undefined ? (
        <Box flexDirection="row" gap={2}>
          {removeSteps(PLUGIN, legacy).map((command, i) => (
            <Button key={`vero-verto-move:remove-${i + 1}`} onPress={fill(command)}>
              {REMOVE_LABELS[i]}
            </Button>
          ))}
          <Text dimColor>{RESTART_NOTE}</Text>
        </Box>
      ) : (
        <Box flexDirection="row" gap={2}>
          {moveSteps(PLUGIN, marketplace).map((command, i) => (
            <Button key={`vero-verto-move:${i + 1}`} onPress={fill(command)}>
              {MOVE_LABELS[i]}
            </Button>
          ))}
          <Text dimColor>{RESTART_NOTE}</Text>
        </Box>
      )

    return (
      <Box flexDirection="column">
        <Text>{legacy !== undefined ? legacyBand(DISPLAY, legacy) : stoppedBand(DISPLAY, marketplace)}</Text>
        {buttons}
        {below}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  // The pane: the translation with its direction, Copy, and a row of languages to
  // translate the same text into; or the full list with its filter.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const v = await read($, view)
    if (isStopped(v)) return <Text dimColor>{TOAST.paused}</Text>
    const p = v.pane
    const close = e.surface === 'terminal' && (
      <Button key="vero-verto-close" role="dismiss" dimColor onPress={pressed($, () => closePane($))}>
        Close
      </Button>
    )
    if (p === undefined) {
      return (
        <Box flexDirection="column">
          <Text dimColor>Select some text to translate it.</Text>
          {close}
        </Box>
      )
    }

    if (p.isPicking || p.target === undefined) {
      const matches = filterLanguages(p.filter)
      return (
        <Box flexDirection="column">
          <Text dimColor>{shownExcerpt(p.text)}</Text>
          <Input
            key="vero-verto-filter"
            label="Translate into:"
            placeholder="type to narrow the list"
            submitLabel="translate"
            value={p.filter}
            autoFocus
            onInput={value => {
              void patchPane($, p.id, () => ({ filter: value.slice(0, 40) })).catch(() => $.ui.toast(TOAST.error))
            }}
            onSubmit={value => {
              if (value.trim() === '') return
              const first = filterLanguages(value)[0]
              if (first !== undefined) pressed($, () => choose($, first.code))()
            }}
          />
          {matches.length === 0 && <Text dimColor>No language matches.</Text>}
          {matches.map(l => (
            <Button key={`vero-verto-pick:${l.code}`} plain onPress={pressed($, () => choose($, l.code))}>
              {labelOf(l.code)}
            </Button>
          ))}
          <Box flexDirection="row" gap={1}>
            {p.target !== undefined && (
              <Button key="vero-verto-back" dimColor onPress={pressed($, () => patchPane($, p.id, () => ({ isPicking: false, filter: '' })))}>
                Back
              </Button>
            )}
            {close}
          </Box>
        </Box>
      )
    }

    const target = p.target
    const result = p.results[target]
    const failed = p.failed[target]
    const from = result?.from
    const chips = p.chips.filter(code => code === target || code !== from)
    const body =
      result !== undefined ? (
        <Text dir={RTL.has(target) ? 'rtl' : 'ltr'}>{result.text}</Text>
      ) : p.pending.includes(target) ? (
        <Box flexDirection="column">
          <Text dimColor>{shownExcerpt(p.text)}</Text>
          <Text dimColor>{`Translating into ${languageOf(target)?.native ?? target}…`}</Text>
        </Box>
      ) : (
        <Box flexDirection="row" gap={1}>
          <Text color="yellow">{failed ?? 'No translation yet.'}</Text>
          <Button key="vero-verto-retry" variant="primary" onPress={pressed($, () => translate($, target, p.id))}>
            Retry
          </Button>
        </Box>
      )

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" gap={1}>
          <Text bold>{`${from ?? '…'} → ${target}`}</Text>
          <Text dimColor>{languageOf(target)?.native ?? ''}</Text>
        </Box>
        {body}
        {p.isCut && <Text dimColor>{`Only the first ${MAX_CHARS.toLocaleString('en-US')} characters were translated.`}</Text>}
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {result !== undefined && (
            <Button key="vero-verto-copy" variant="primary" onPress={press => pressed($, () => copyTranslation($, result.text, press.surface))()}>
              {p.isCopied ? 'Copied' : 'Copy'}
            </Button>
          )}
          {chips.map(code => (
            <Button key={`vero-verto-chip:${code}`} dimColor={code !== target} onPress={pressed($, () => choose($, code))}>
              {code}
            </Button>
          ))}
          <Button key="vero-verto-more" dimColor onPress={pressed($, () => patchPane($, p.id, () => ({ isPicking: true, filter: '' })))}>
            …
          </Button>
          {close}
        </Box>
      </Box>
    )
  }).catch(($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>{TOAST.unreadable}</Text>
  })
}
