// What the plugin decides about a copied text by itself, with no model call: whether it
// is worth offering a translation for, and which language it is already in. Pure rules,
// no `$`. Both are guesses that lean towards the person: a text that might be prose gets
// the band, and a language guess that is not clear-cut hides nothing.

// Han, kana, Hangul and Thai write sentences without spaces between words.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/gu
// The characters code is made of and prose mostly is not.
const SYMBOLS = /[{}[\]()<>;=_/\\|&*#$%^~`@+]/g
// A shell or REPL prompt opening a line: `$ ls`, `> run`, `❯ npm test`.
const PROMPT_LINE = /^\s*[$>❯]\s/
// One word that reads as an identifier: camelCase, snake_case, a.member, a call().
const IDENTIFIER = /[a-z][A-Z]|[\p{L}\d]_[\p{L}\d]|[a-z]\.[a-z]|\(\)/u

export const MIN_WORDS = 3
// Above this share of symbols among the visible characters, a text reads as code.
export const MAX_SYMBOL_SHARE = 0.12

// Whether a copied text is worth a band: not a single token (a path, an id, a hash, a
// URL), at least three words, and not clearly code or tool output. Kept light on
// purpose: what people copy from a conversation is mostly prose.
export function isProse(text: string): boolean {
  const t = text.trim()
  if (t === '') return false
  const unspaced = (t.match(UNSPACED) ?? []).length
  if (unspaced >= 4) return true
  if (!/\s/.test(t)) return false
  const words = t.split(/\s+/).filter(w => /\p{L}/u.test(w))
  if (words.length < MIN_WORDS) return false
  const lines = t.split('\n').filter(l => l.trim() !== '')
  if (lines.filter(l => PROMPT_LINE.test(l)).length * 2 > lines.length) return false
  const visible = t.replace(/\s/g, '')
  if ((visible.match(SYMBOLS) ?? []).length / visible.length > MAX_SYMBOL_SHARE) return false
  if (words.filter(w => IDENTIFIER.test(w)).length * 2 > words.length) return false
  return true
}

// --- what is never offered -------------------------------------------------------------

// Text that holds a secret: a private key (its BEGIN line, or a line of its body), a
// password, token or key with its value, a password said in words, an Authorization
// header, a URL with a password or a Slack webhook in it, or a token in a known key format.
// A key name may run on (`aws_secret_access_key`, `DB_PASS`, `_authToken`). Written as
// `KEY=value`, any value of four characters counts, and so does a quoted one; with a space
// around `=` or after `:` - common in prose ("the token: a history", "the secret = love")
// - only a value of six or more with a digit or a symbol in it. Every pattern is a fixed
// start with flat or bounded quantifiers, and a key format must begin a token, so the look
// stays linear on a selection of any size.
const KEY_NAME = String.raw`(?:password|passwd|passphrase|pwd|[_.-]pass|secret|token|api[_-]?key|access[_-]?key)(?:[_.-][\w.-]{0,30})?["']?`
const STRONG = String.raw`["']?(?=[^\s"']{0,64}[\d_+/=!@#$%^&*])[^\s"']{6}`
const SECRETS: readonly RegExp[] = [
  /-----BEGIN /,
  /^(?=[^\n]{0,80}[A-Z])(?=[^\n]{0,80}[a-z])(?=[^\n]{0,80}\d)[A-Za-z0-9+/]{60,76}={0,2}\r?$/m,
  new RegExp(`${KEY_NAME}=["']?[^\\s"']{4}`, 'i'),
  new RegExp(`${KEY_NAME}[ \\t]*[=:][ \\t]*["'][^\\s"']{4,64}["']`, 'i'),
  new RegExp(`${KEY_NAME}[ \\t]*[=:][ \\t]*${STRONG}`, 'i'),
  new RegExp(`\\b(?:password|passwd|passphrase|passcode|pwd|pw)[ \\t]+(?:is|was)[ \\t]+${STRONG}`, 'i'),
  /\b(?:bearer|basic)[ \t]+(?=[\w\-.~+/]{0,64}\d)[\w\-.~+/]{16}/i,
  /:\/\/[^\s/@:]+:[^\s/@]+@/,
  /hooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9]/,
  /(?<![\w-])(?:sk-|[sr]k_(?:live|test)_|AKIA|gh[pousr]_|github_pat_|xox[baprs]-|AIza)[\w-]{16}/,
  /(?<![\w-])eyJ[\w-]{10,}\.[\w-]{10}/,
]

export function looksSecret(text: string): boolean {
  return SECRETS.some(re => re.test(text))
}

// --- the language guess --------------------------------------------------------------

// About thirty of the commonest short words of each language the guess tells apart by
// its words. Several languages share a few (`a`, `e`, `de`); the margin below absorbs it.
const STOP_WORDS: Record<string, string> = {
  EN: 'the and of to is in that it for you was with on are as be this have not but they at from or by we an will can what which there if',
  DE: 'der die und das ist nicht ich sie es ein eine zu den mit sich auf für dem auch wird von des im wir aber wie oder noch nach bei kann sind wenn',
  FR: 'le la les et est des une un du que qui dans pour pas sur au avec il elle ce sont vous nous mais ou plus par cette ne être je',
  ES: 'el la los las y es de que en un una por con para no se del al lo como más pero su está son este esta muy ya también',
  IT: 'il la le e è di che un una per non sono con del della dei gli lo si ma anche come più questo questa nel alla ha essere ci',
  PT: 'o a os as e é de que um uma não em para com do da dos das por se mas no na mais como ao foi são está você',
  NL: 'de het een en is van dat niet ik je op te zijn met voor er maar ook aan als dit die wat nog bij kan wordt worden hij ze',
  PL: 'i w nie na się to jest że z do co jak ale o tak po czy za od jego tym już są by może tylko przez ten ta który będzie',
  CS: 'a je se na v že to s z do jsem není jak ale by o k pro tak které který jsou bude už po jako také aby této při',
  SK: 'a je sa na v že to s z do som nie ako ale by o k pre tak ktoré ktorý sú bude už po aj aby tejto pri',
  SV: 'och att det som en på är av för med till den har inte om ett var jag men från så kan de vi eller när du sig också efter',
  DA: 'og i at det er en til på som med for af den ikke har de et jeg var men om så kan fra vi eller når også efter hvad nu meget noget mig dig blev',
  NO: 'og i det er en til på som med for av den ikke har de et jeg var men om så kan fra vi eller når også etter hva nå mye noe meg deg ble å',
  TR: 've bir bu da de için ile değil çok daha ne gibi ama olarak var yok mi mı en kadar sonra şey ben sen o biz her olan veya ancak',
  RU: 'и в не на что с по это как но он она они к у из за от так же все был была бы для его мы вы только если уже',
  UK: 'і в не на що з це як але він вона вони до у від за так же все був була би для його ми ви тільки якщо вже та й',
  BG: 'и в не на че с по това как но той тя те към от за така е са да се ще беше който която още вече или',
  VI: 'và của là có không được cho này những các một với trong người để đã khi thì sẽ cũng như từ đến vì nếu',
}
const STOPS = new Map(Object.entries(STOP_WORDS).map(([code, words]) => [code, new Set(words.split(' '))]))

// Letters that belong to one language, or to very few; each occurrence counts one point.
const MARKERS: Record<string, string> = {
  PL: 'ąęłżźśćń',
  DE: 'ßäöü',
  ES: 'ñ¿¡',
  PT: 'ãõ',
  FR: 'œçèêàùû',
  CS: 'řěů',
  SK: 'ľĺŕô',
  TR: 'şğı',
  RO: 'ășțâî',
  HU: 'őű',
  SV: 'åäö',
  DA: 'æøå',
  NO: 'æøå',
  VI: 'ơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđ',
  UK: 'їєґі',
  BE: 'ўі',
  RU: 'ыэъё',
  BG: 'ъщ',
  SR: 'ђјљњћџ',
  KK: 'қғүұңөһә',
}

// A script that names its language outright, or nearly: the first match wins.
const SCRIPTS: readonly [RegExp, string][] = [
  [/\p{Script=Greek}/u, 'EL'],
  [/\p{Script=Hebrew}/u, 'HE'],
  [/\p{Script=Thai}/u, 'TH'],
  [/\p{Script=Georgian}/u, 'KA'],
  [/\p{Script=Devanagari}/u, 'HI'],
  [/\p{Script=Bengali}/u, 'BN'],
  [/\p{Script=Hangul}/u, 'KO'],
]

// The smallest winning score, how many of it must be stop-words (a name such as Łódź is
// letters, not Polish), and how far it must lead the runner-up.
export const MIN_SCORE = 3
export const MIN_WORDS_MATCHED = 2
export const LEAD = 2

// Scores languages by their stop-words and marker letters; the winner only when it is
// clear: at least MIN_SCORE, MIN_WORDS_MATCHED of it words, and LEAD times the next one.
function scoreLetters(text: string, letters: string[], candidates: readonly string[]): string | undefined {
  const scores = new Map<string, number>(candidates.map(c => [c, 0]))
  const words = new Map<string, number>()
  const add = (code: string, n: number) => scores.has(code) && scores.set(code, (scores.get(code) ?? 0) + n)
  for (const word of text.toLowerCase().match(/\p{L}+/gu) ?? []) {
    for (const [code, stops] of STOPS) {
      if (!stops.has(word)) continue
      add(code, 1)
      words.set(code, (words.get(code) ?? 0) + 1)
    }
  }
  for (const ch of letters) {
    for (const [code, marks] of Object.entries(MARKERS)) if (marks.includes(ch)) add(code, 1)
  }
  const [first, second] = [...scores.entries()].sort((a, b) => b[1] - a[1])
  if (first === undefined || first[1] < MIN_SCORE || (words.get(first[0]) ?? 0) < MIN_WORDS_MATCHED) return undefined
  if (second !== undefined && first[1] < LEAD * second[1]) return undefined
  return first[0]
}

const LATIN = ['EN', 'DE', 'FR', 'ES', 'IT', 'PT', 'NL', 'PL', 'CS', 'SK', 'SV', 'DA', 'NO', 'TR', 'RO', 'HU', 'VI']
const CYRILLIC = ['RU', 'UK', 'BE', 'BG', 'SR', 'KK']

// The language a text is already in, when a cheap look is sure of it; undefined when it
// is not. Only the first 2,000 characters are looked at.
export function guessLanguage(text: string): string | undefined {
  const t = text.slice(0, 2000)
  const letters = t.toLowerCase().match(/\p{L}/gu) ?? []
  if (letters.length < 8) return undefined
  const count = (re: RegExp) => letters.filter(ch => re.test(ch)).length
  const half = letters.length / 2

  const kana = count(/[\p{Script=Hiragana}\p{Script=Katakana}]/u)
  const han = count(/\p{Script=Han}/u)
  if (kana + han > half) return kana > 0 ? 'JA' : 'ZH'
  for (const [re, code] of SCRIPTS) if (count(re) > half) return code
  const arabic = letters.filter(ch => /\p{Script=Arabic}/u.test(ch))
  if (arabic.length > half) return arabic.some(ch => 'پچژگکی'.includes(ch)) ? 'FA' : 'AR'

  const cyrillic = letters.filter(ch => /\p{Script=Cyrillic}/u.test(ch))
  if (cyrillic.length > half) return scoreLetters(t, cyrillic, CYRILLIC)
  const latin = letters.filter(ch => /\p{Script=Latin}/u.test(ch))
  if (latin.length > half) return scoreLetters(t, latin, LATIN)
  return undefined
}
