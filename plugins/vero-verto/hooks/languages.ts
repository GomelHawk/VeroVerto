// The languages VeroVerto offers, and how it ranks them for the person: pure rules, no `$`.
//
// Every code is a two-letter ISO 639-1 code in upper case. Nothing outside this list ever
// reaches a key, a label, the model's request or the store: `isCode` is the gate.

export type Language = { code: string; native: string; english: string }

// Sorted by code; the full list `[ … ]` shows them in this order.
export const LANGUAGES: readonly Language[] = [
  { code: 'AR', native: 'العربية', english: 'Arabic' },
  { code: 'BE', native: 'Беларуская', english: 'Belarusian' },
  { code: 'BG', native: 'Български', english: 'Bulgarian' },
  { code: 'BN', native: 'বাংলা', english: 'Bengali' },
  { code: 'CS', native: 'Čeština', english: 'Czech' },
  { code: 'DA', native: 'Dansk', english: 'Danish' },
  { code: 'DE', native: 'Deutsch', english: 'German' },
  { code: 'EL', native: 'Ελληνικά', english: 'Greek' },
  { code: 'EN', native: 'English', english: 'English' },
  { code: 'ES', native: 'Español', english: 'Spanish' },
  { code: 'ET', native: 'Eesti', english: 'Estonian' },
  { code: 'FA', native: 'فارسی', english: 'Persian' },
  { code: 'FI', native: 'Suomi', english: 'Finnish' },
  { code: 'FR', native: 'Français', english: 'French' },
  { code: 'HE', native: 'עברית', english: 'Hebrew' },
  { code: 'HI', native: 'हिन्दी', english: 'Hindi' },
  { code: 'HR', native: 'Hrvatski', english: 'Croatian' },
  { code: 'HU', native: 'Magyar', english: 'Hungarian' },
  { code: 'ID', native: 'Bahasa Indonesia', english: 'Indonesian' },
  { code: 'IT', native: 'Italiano', english: 'Italian' },
  { code: 'JA', native: '日本語', english: 'Japanese' },
  { code: 'KA', native: 'ქართული', english: 'Georgian' },
  { code: 'KK', native: 'Қазақ тілі', english: 'Kazakh' },
  { code: 'KO', native: '한국어', english: 'Korean' },
  { code: 'LT', native: 'Lietuvių', english: 'Lithuanian' },
  { code: 'LV', native: 'Latviešu', english: 'Latvian' },
  { code: 'MS', native: 'Bahasa Melayu', english: 'Malay' },
  { code: 'NL', native: 'Nederlands', english: 'Dutch' },
  { code: 'NO', native: 'Norsk', english: 'Norwegian' },
  { code: 'PL', native: 'Polski', english: 'Polish' },
  { code: 'PT', native: 'Português', english: 'Portuguese' },
  { code: 'RO', native: 'Română', english: 'Romanian' },
  { code: 'RU', native: 'Русский', english: 'Russian' },
  { code: 'SK', native: 'Slovenčina', english: 'Slovak' },
  { code: 'SL', native: 'Slovenščina', english: 'Slovenian' },
  { code: 'SR', native: 'Српски', english: 'Serbian' },
  { code: 'SV', native: 'Svenska', english: 'Swedish' },
  { code: 'TH', native: 'ไทย', english: 'Thai' },
  { code: 'TR', native: 'Türkçe', english: 'Turkish' },
  { code: 'UK', native: 'Українська', english: 'Ukrainian' },
  { code: 'VI', native: 'Tiếng Việt', english: 'Vietnamese' },
  { code: 'ZH', native: '中文', english: 'Chinese' },
]

const BY_CODE = new Map(LANGUAGES.map(l => [l.code, l]))

export const isCode = (code: unknown): code is string => typeof code === 'string' && BY_CODE.has(code)

export const languageOf = (code: string): Language | undefined => BY_CODE.get(code)

// `PL Polski`, as the full list and the pane's title line show a language.
export const labelOf = (code: string): string => `${code} ${BY_CODE.get(code)?.native ?? ''}`.trim()

// What fills the popular slots before the person has picked anything.
export const DEFAULTS: readonly string[] = ['EN', 'DE', 'FR', 'ES']

// How many popular languages the band shows beside the base language.
export const POPULAR_SLOTS = 3

// A pick counts half as much after 30 days, a quarter after 60.
export const HALF_LIFE_MS = 30 * 24 * 60 * 60 * 1000

// One language's use: `n` is its score at time `t` (ms since the epoch); the score now
// is `n` decayed from `t`.
export type Use = { n: number; t: number }
export type Uses = Record<string, Use>

export function scoreOf(use: Use | undefined, now: number): number {
  if (use === undefined) return 0
  const age = Math.max(0, now - use.t)
  return use.n * Math.pow(0.5, age / HALF_LIFE_MS)
}

// Reads what the store holds, keeping only well-formed entries for known codes: the store
// is a file on disk, and nothing in it is trusted blindly.
export function usesFrom(raw: unknown): Uses {
  const out: Uses = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  for (const [code, use] of Object.entries(raw as Record<string, unknown>)) {
    if (!isCode(code) || typeof use !== 'object' || use === null) continue
    const { n, t } = use as { n?: unknown; t?: unknown }
    if (typeof n === 'number' && Number.isFinite(n) && n > 0 && typeof t === 'number' && Number.isFinite(t)) out[code] = { n, t }
  }
  return out
}

// One more use of `code` now. Entries that decayed to almost nothing are dropped, so the
// store never grows past the list.
export function bump(uses: Uses, code: string, now: number): Uses {
  if (!isCode(code)) return uses
  const out: Uses = {}
  for (const [c, use] of Object.entries(uses)) {
    if (c !== code && scoreOf(use, now) >= 0.01) out[c] = use
  }
  out[code] = { n: scoreOf(uses[code], now) + 1, t: now }
  return out
}

// The codes with a score, highest first; a tie goes to the code that sorts first.
export function ranked(uses: Uses, now: number): string[] {
  return Object.keys(uses)
    .filter(isCode)
    .map(code => ({ code, score: scoreOf(uses[code], now) }))
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score || a.code.localeCompare(b.code))
    .map(r => r.code)
}

// `pl_PL.UTF-8` → `PL`; `C`, `POSIX`, an unknown or empty value → undefined.
export function localeLanguage(value: string | undefined): string | undefined {
  const m = /^([a-zA-Z]{2})(?:[_.@-]|$)/.exec((value ?? '').trim())
  if (!m) return undefined
  let code = (m[1] ?? '').toUpperCase()
  // Norwegian Bokmål and Nynorsk locales are `nb_NO` and `nn_NO`
  if (code === 'NB' || code === 'NN') code = 'NO'
  return isCode(code) ? code : undefined
}

export function localeOf(lcAll: string | undefined, lang: string | undefined): string | undefined {
  return localeLanguage(lcAll) ?? localeLanguage(lang)
}

// How many picks (decayed) make the most-picked language the base - two within about two
// weeks - and how many prompts written in one language: three within about the same.
export const BASE_PICKS = 1.75
export const BASE_PROMPTS = 2.6

// The person's base language: the one they translate into most, once they have done it
// twice lately; else a non-English locale; else the language they write their prompts
// in, when it is not English; else none.
export function baseLanguage(picks: Uses, prompts: Uses, locale: string | undefined, now: number): string | undefined {
  const top = ranked(picks, now)[0]
  if (top !== undefined && scoreOf(picks[top], now) >= BASE_PICKS) return top
  if (locale !== undefined && locale !== 'EN' && isCode(locale)) return locale
  const written = ranked(prompts, now).find(code => code !== 'EN')
  if (written !== undefined && scoreOf(prompts[written], now) >= BASE_PROMPTS) return written
  return undefined
}

// The band's buttons: the base language (unless the text is already in it), then the
// popular slots - the most-picked languages, then the defaults - never repeating the base
// or the language the text is in.
export function bandLanguages(base: string | undefined, picks: Uses, source: string | undefined, now: number): { base?: string; popular: string[] } {
  const shownBase = base !== undefined && base !== source ? base : undefined
  const popular: string[] = []
  for (const code of [...ranked(picks, now), ...DEFAULTS]) {
    if (popular.length >= POPULAR_SLOTS) break
    if (code === base || code === source || popular.includes(code)) continue
    popular.push(code)
  }
  return shownBase === undefined ? { popular } : { base: shownBase, popular }
}

// For type-to-filter: lower case, accents off.
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

// The full list narrowed to what was typed: a code first, then names that start with it,
// then names that contain it. Empty or blank shows every language.
export function filterLanguages(query: string): Language[] {
  const q = fold(query.trim())
  if (q === '') return [...LANGUAGES]
  const score = (l: Language): number => {
    const code = l.code.toLowerCase()
    const names = [fold(l.native), fold(l.english)]
    if (code === q) return 0
    if (names.some(n => n.startsWith(q))) return 1
    if (code.startsWith(q)) return 2
    if (names.some(n => n.includes(q))) return 3
    return -1
  }
  return LANGUAGES.map(l => ({ l, s: score(l) }))
    .filter(r => r.s >= 0)
    .sort((a, b) => a.s - b.s || a.l.code.localeCompare(b.l.code))
    .map(r => r.l)
}
