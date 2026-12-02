import { describe, expect, test } from 'claude-code/testing'

import {
  DEFAULTS,
  HALF_LIFE_MS,
  LANGUAGES,
  bandLanguages,
  baseLanguage,
  bump,
  filterLanguages,
  isCode,
  labelOf,
  localeLanguage,
  localeOf,
  ranked,
  scoreOf,
  usesFrom,
} from '../hooks/languages'

const DAY = 24 * 60 * 60 * 1000
const NOW = 1_800_000_000_000
const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-9

describe('the list', () => {
  test('about forty languages, two upper-case letters each, sorted, no repeats', () => {
    expect(LANGUAGES.length).toBeGreaterThanOrEqual(40)
    for (const l of LANGUAGES) expect(l.code).toMatch(/^[A-Z]{2}$/)
    const codes = LANGUAGES.map(l => l.code)
    expect([...codes].sort()).toEqual(codes)
    expect(new Set(codes).size).toBe(codes.length)
    for (const code of DEFAULTS) expect(isCode(code)).toBe(true)
  })

  test('only a listed code passes the gate', () => {
    for (const code of ['PL', 'UK', 'ZH']) expect(isCode(code)).toBe(true)
    for (const code of ['pl', 'XX', 'PL ', '__proto__', 'constructor', '', 1, undefined, null]) expect(isCode(code)).toBe(false)
  })

  test('a label is the code and the native name', () => {
    expect(labelOf('PL')).toBe('PL Polski')
    expect(labelOf('UK')).toBe('UK Українська')
  })
})

describe('the locale', () => {
  const cases: [string | undefined, string | undefined][] = [
    ['pl_PL.UTF-8', 'PL'],
    ['de_DE', 'DE'],
    ['uk_UA.utf8', 'UK'],
    ['en_US.UTF-8', 'EN'],
    ['nb_NO.UTF-8', 'NO'],
    ['fr', 'FR'],
    ['C', undefined],
    ['C.UTF-8', undefined],
    ['POSIX', undefined],
    ['', undefined],
    [undefined, undefined],
    ['xx_XX', undefined],
  ]
  for (const [value, code] of cases) {
    test(`${JSON.stringify(value)} reads ${code ?? 'nothing'}`, () => expect(localeLanguage(value)).toBe(code))
  }

  test('LC_ALL wins over LANG', () => {
    expect(localeOf('pl_PL.UTF-8', 'de_DE.UTF-8')).toBe('PL')
    expect(localeOf(undefined, 'de_DE.UTF-8')).toBe('DE')
    expect(localeOf('C', 'de_DE.UTF-8')).toBe('DE')
  })
})

describe('counting with decay', () => {
  test('a use is worth half after one half-life, a quarter after two', () => {
    const use = { n: 4, t: NOW }
    expect(scoreOf(use, NOW)).toBe(4)
    expect(near(scoreOf(use, NOW + HALF_LIFE_MS), 2)).toBe(true)
    expect(near(scoreOf(use, NOW + 2 * HALF_LIFE_MS), 1)).toBe(true)
    expect(HALF_LIFE_MS).toBe(30 * DAY)
  })

  test('a bump adds one to the decayed score and moves the time on', () => {
    let uses = bump({}, 'PL', NOW)
    expect(uses).toEqual({ PL: { n: 1, t: NOW } })
    uses = bump(uses, 'PL', NOW + HALF_LIFE_MS)
    expect(near(uses.PL?.n, 1.5)).toBe(true)
    expect(uses.PL?.t).toBe(NOW + HALF_LIFE_MS)
  })

  test('an unknown code is never counted, and a faded one is dropped', () => {
    expect(bump({}, 'XX', NOW)).toEqual({})
    const uses = bump({ DE: { n: 1, t: NOW - 300 * DAY } }, 'PL', NOW)
    expect(Object.keys(uses)).toEqual(['PL'])
  })

  test('ranking: the higher score first, a recent pick over an old heavy one', () => {
    const uses = { DE: { n: 10, t: NOW - 150 * DAY }, PL: { n: 1, t: NOW }, FR: { n: 1, t: NOW } }
    expect(ranked(uses, NOW)).toEqual(['FR', 'PL', 'DE'])
  })

  test('the store is read defensively', () => {
    expect(usesFrom(undefined)).toEqual({})
    expect(usesFrom('PL')).toEqual({})
    expect(usesFrom([1, 2])).toEqual({})
    expect(
      usesFrom({ PL: { n: 2, t: NOW }, XX: { n: 1, t: NOW }, DE: { n: 'a', t: NOW }, FR: { n: -1, t: NOW }, ES: null, IT: { n: 1, t: Infinity } }),
    ).toEqual({ PL: { n: 2, t: NOW } })
  })
})

describe('the base language', () => {
  const picks = (n: number) => ({ PL: { n, t: NOW } })
  test('the most-picked language, once picked twice', () => {
    expect(baseLanguage(picks(2), {}, undefined, NOW)).toBe('PL')
    expect(baseLanguage(picks(1), {}, undefined, NOW)).toBe(undefined)
    // two picks a week apart still make it
    expect(baseLanguage(bump(bump({}, 'PL', NOW - 7 * DAY), 'PL', NOW), {}, undefined, NOW)).toBe('PL')
  })
  test('picks fade: two picks two months ago no longer make a base', () => {
    expect(baseLanguage({ PL: { n: 2, t: NOW - 60 * DAY } }, {}, undefined, NOW)).toBe(undefined)
  })
  test('else a non-English locale', () => {
    expect(baseLanguage(picks(1), {}, 'UK', NOW)).toBe('UK')
    expect(baseLanguage({}, {}, 'EN', NOW)).toBe(undefined)
    expect(baseLanguage(picks(2), {}, 'UK', NOW)).toBe('PL')
  })
  test('else the language of the person’s prompts, when not English and seen three times', () => {
    expect(baseLanguage({}, { DE: { n: 3, t: NOW } }, undefined, NOW)).toBe('DE')
    expect(baseLanguage({}, { DE: { n: 2, t: NOW } }, undefined, NOW)).toBe(undefined)
    expect(baseLanguage({}, { DE: { n: 3, t: NOW - 30 * DAY } }, undefined, NOW)).toBe(undefined)
    expect(baseLanguage({}, { EN: { n: 9, t: NOW }, DE: { n: 3, t: NOW } }, undefined, NOW)).toBe('DE')
    expect(baseLanguage({}, { EN: { n: 9, t: NOW } }, undefined, NOW)).toBe(undefined)
  })
})

describe('the band’s buttons', () => {
  test('first run, no base: the defaults', () => {
    expect(bandLanguages(undefined, {}, undefined, NOW)).toEqual({ popular: ['EN', 'DE', 'FR'] })
  })
  test('a base first, then the popular slots without it', () => {
    expect(bandLanguages('DE', {}, undefined, NOW)).toEqual({ base: 'DE', popular: ['EN', 'FR', 'ES'] })
  })
  test('the most-picked languages take the slots before the defaults', () => {
    const picks = { PL: { n: 5, t: NOW }, IT: { n: 2, t: NOW } }
    expect(bandLanguages('PL', picks, undefined, NOW)).toEqual({ base: 'PL', popular: ['IT', 'EN', 'DE'] })
  })
  test('the language the text is in is left out, and the next one moves up', () => {
    expect(bandLanguages(undefined, {}, 'EN', NOW)).toEqual({ popular: ['DE', 'FR', 'ES'] })
    expect(bandLanguages('PL', {}, 'PL', NOW)).toEqual({ popular: ['EN', 'DE', 'FR'] })
  })
})

describe('type-to-filter', () => {
  test('empty shows every language', () => expect(filterLanguages('  ')).toHaveLength(LANGUAGES.length))
  test('a code comes first', () => expect(filterLanguages('pl')[0]?.code).toBe('PL'))
  test('a native or English name, accents ignored', () => {
    expect(filterLanguages('polsk').map(l => l.code)).toEqual(['PL'])
    expect(filterLanguages('ukr')[0]?.code).toBe('UK')
    expect(filterLanguages('Укр')[0]?.code).toBe('UK')
    expect(filterLanguages('francais')[0]?.code).toBe('FR')
    expect(filterLanguages('germ')[0]?.code).toBe('DE')
  })
  test('nothing matches', () => expect(filterLanguages('klingon')).toEqual([]))
})
