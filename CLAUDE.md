# VeroVerto - working notes

Context for continuing work on this repository. The current version is whatever
`plugins/vero-verto/.claude-plugin/plugin.json` says; no other file states one. The
plugin's name is always written **VeroVerto** (display) or `vero-verto` (key); the slogan
is *The shift is swift.*

## Working rules

- **A question gets an answer, nothing else.** When the owner asks for information -
  "how does X work", "what about Y", "why is Z" - reply with the information and change
  no files. Do not edit, stage, create or delete anything as a side effect of answering.
- **Ask before changing anything that was not asked for.** If you spot something worth
  changing - wrong documentation, a bug, a stale reference, an obvious improvement - say
  what it is and why it should change, then wait for a yes. Noticing a problem while
  doing something else is a reason to report it, not a licence to fix it. Approval for
  one change never extends to the next thing you notice.
- **Never commit.** Do not run `git commit`, `git push`, `git tag`, `git rebase` or
  anything else that writes history - not even when the work is finished, the tree is
  clean and the change is obviously correct. Editing files and staging them is fine;
  creating a commit is the repo owner's call, always.
- **Finish with a really short commit description.** When an implementation is done, hand
  back a one-line commit message for the owner to use. One line, no body, no explanation
  wrapped around it.
- **Documentation describes the plugin as it is, not its history.** No "was decided",
  "replaced", "earlier design" or similar in any published file; a section that moves a
  user from an older release is the one exception.

## What this is

A Claude Code plugin - a **mod**: one TypeScript hooks module - that lets a person copy
text in Claude Code and read it in their language in one click.

When the person selects text with the mouse (Claude Code's own copy-on-select, fullscreen
layout), a band above the prompt offers `Translate: [ → PL ] [ EN ] [ DE ] [ FR ] [ … ]`
for about eight seconds; a press opens a pane with the translation, its direction, a
Copy button and a row of languages to translate the same text into. One `$.model.complete`
call on `haiku` per text and language. It adapts with no options: the base language and
the popular ones come from counts in `$.store`. It never copies the selection itself,
never puts anything into the prompt or the conversation, runs nothing and writes no file
of its own; `$.store` - a JSON file of the plugin's own that the engine keeps under the
user's Claude Code configuration directory, left in place by an uninstall - holds
language codes and counts only, never text.

Repository `GomelHawk/VeroVerto`, plugin `vero-verto`, display name `VeroVerto`, command
`/vero-verto`, MIT. English only, by the owner's decision. Installed only from
[VeroPlugins](https://github.com/GomelHawk/VeroPlugins) (marketplace `vero-plugins`), the
one catalog for every Vero plugin; that repository's CLAUDE.md has the catalog rules and
the canonical source check, and its STANDARD.md the rules every Vero plugin follows.

## Repository layout

```
VeroVerto/                                      the plugin's repository (the catalog is VeroPlugins)
├── .gitattributes                          * text=auto eol=lf
├── .github/workflows/ci.yml                manifests + plugin test, shell lint, smoke, endings
├── .github/workflows/release.yml           a v* tag tells VeroPlugins' CI to re-check the entry
├── .github/dependabot.yml                  watches the CI actions; there are no deps
├── assets/                                 logo.png (1024×1024), horizontal-logo.png (1024×368)
├── tests/smoke.sh                          repo invariants: bash + grep + python3
├── install.sh / uninstall.sh               (--scope project|local DIR for a project)
├── CLAUDE.md                               this file
├── CONTRIBUTING.md                         testing, CI, publishing: for maintainers
├── README.md                               user-facing docs; byte-identical copy in the plugin
└── plugins/vero-verto/                         the plugin, name "vero-verto"
    ├── .claude-plugin/plugin.json          manifest: version, "types" contract, no options
    ├── hooks/hooks.json                    { "modules": ["./register.tsx"] }, nothing else
    ├── hooks/register.tsx                  the mod: the source check, /vero-verto, the trigger, the band, the pane
    ├── hooks/detect.ts                     pure: is a copied text prose or a secret; which language it is already in
    ├── hooks/languages.ts                  pure: the ~40 languages, the decayed counts, base and band order, filter
    ├── hooks/translate.ts                  pure: the cap, the model request, the strict reading of the answer
    ├── hooks/source-check.ts               the shared source check: a byte-identical copy of VeroPlugins/shared/hooks/
    ├── types/index.d.ts                    $.state contract: PluginState['vero-verto'] (View, Band, Pane)
    ├── tests/verto.test.tsx                `claude plugin test`: band, pane, learning, command, /clear, both surfaces; guards and limits
    ├── tests/detect.test.ts                the prose guard's, the secret guard's and the language guess's tables
    ├── tests/languages.test.ts             the list, decay, base language, band order, filter
    ├── tests/translate.test.ts             the cap, the request, what counts as an answer
    ├── tests/stopped.test.tsx              `claude plugin test`: stopped mode on both surfaces
    └── tests/source-check.test.ts          the source check's table: a copy of VeroPlugins/shared/tests/
```

## How it works

**The trigger.** Claude Code's own copy-on-select writes the clipboard directly
(the renderer's `copySelectionNoClear()` → the clipboard writer) and raises no `ui.copy`
event; only a plugin's `$.ui.copy` does. So `watchCopies()` starts a `$.clock.every(300)`
in `session.start` when `e.isInteractive` (never for `-p` or the SDK), and stops it while
stopped. Each tick stamps `lastTick`; `turn.start` calls `watchCopies()` again, which
starts a new interval only when none runs or no tick came for 3 s (`STALE_MS`: an
interval the engine ended after a refused period), so there is never more than one.
`pollSelection()` reads `$.ui.selection()` only once a band render has reported
`e.viewport.isFullscreen === true` (`isFullscreenSeen`): a non-empty text seen on two
polls in a row has settled (the drag is over) and is a copy, handed to `offer()`; the same
text is not offered again until the selection empties or changes. The module keeps
`lastText` and `candidate` for this, reset at `session.start`. Once the terminal's band
render reports `e.viewport.isFullscreen === false` (the main screen, fixed per session,
where `$.ui.selection()` answers nothing) `isMainScreen` stops the polling for good. The
render only sets these two module flags: it starts nothing, awaits nothing for the poll
and writes no state. A `/clear` leaves the interval running.

**When there is no band.** `offer()` decides locally, with no model call. No band for a
selection whose `requestId` is a tool call's (`toolu_…`); the engine gives a `requestId`
only when the selection lies in one transcript row, so a selection running across rows is
judged by its text alone. None for text that `looksSecret()` (hooks/detect.ts) flags: a
`-----BEGIN ` key block, or a line of 60 to 76 base64 characters with upper case, lower
case and a digit (a key's body); a key name - `password`, `passwd`, `passphrase`, `pwd`,
`_pass`, `secret`, `token`, `api_key`, `access_key`, running on as in
`aws_secret_access_key` or `_authToken` - followed by `=` and four characters with no
space, or by `=`/`:` and a quoted value of four or more, or by `=`/`:` with spaces and six
or more with a digit or a symbol among them (so "the token: a history" and "the secret =
love" still get a band); `password`/`pw`/`pwd`/`passcode` `is`/`was` and such a value;
`Bearer`/`Basic` and sixteen token characters with a digit; a URL with
`user:password@`; a Slack webhook URL; a token starting `sk-`, `sk_live_`/`rk_live_`
(or `_test_`), `AKIA`, `ghp_`/`gho_`/`ghu_`/`ghs_`/`ghr_`, `github_pat_`, `xox?-` or
`AIza`, or a JWT. Its patterns have fixed starts and flat or bounded quantifiers, linear
on a selection of any size. None for text
that `isProse()` (hooks/detect.ts) refuses: one token with no whitespace (path, URL, id,
hash), fewer than three words, more than half the lines starting with `$ `/`> `/`❯ `,
over 12 % code symbols among the visible characters, more than half the words
identifiers (camelCase, snake_case, a.b, call()). And none for a selection inside the
pane's shown translation or the person's own draft (`$.prompt.read()`). Four or more Han,
kana, Hangul or Thai characters count as prose with no spaces. The guards are light on
purpose: copied text is mostly prose.

**The band.** `offer()` caps the text (`capText`, 8,000 characters at a word boundary),
works out the order and writes `view.band` (`id`, `text`, `isCut`, `base`, `popular`),
fixed while it is on screen; `$.clock.after(8000)` takes down that band by `id`, so an old
timer never takes a newer band. The `AbovePrompt` hook draws `Translate:` then
`[ → base ]` (primary), the popular codes and `[ … ]`, keys `vero-verto-band:<code>` and
`vero-verto-band:more`, with what the plugins beneath drew under it. Each button is bound
to the drawn band's `id` (`pressBand(id, code)`): a press that arrives after a new copy
replaced the band does nothing. The band also goes on `prompt.edit` that inserts or
deletes (typing), on `prompt.submit`, on a new copy (replaced) and at `session.end`; a
press replaces it with the pane.

**The order.** hooks/languages.ts. Picks are counted in `$.store` under `picks` and the
language of the person's typed prompts (`prompt.submit`, origin `composer`, no command,
at least 20 characters, a confident `guessLanguage`) under `prompts`, each
`{ <code>: { n, t } }` with a 30-day half-life (`n` decayed from `t`, plus one per use).
`count()` runs one count after another (the `counting` chain), and a failed `$.store.get`
is never followed by a write. `prompt.submit` passes the prompt on first and counts after,
unawaited and caught, so a slow store never holds it. `baseLanguage()`: the top pick once its score is at least 1.75 (two picks within about
two weeks); else `LC_ALL`/`LANG` when not English (`pl_PL.UTF-8` → PL, `nb`/`nn` → NO);
else the top non-English prompt language with a score of at least 2.6; else none.
`bandLanguages()`: the base unless the text is already in it, then three popular slots
from the ranked picks and then `DEFAULTS` (EN, DE, FR, ES), skipping the base and the
text's language. `guessLanguage()` (hooks/detect.ts) decides the text's language from a
dominant script (Greek, Hebrew, Thai, Georgian, Devanagari, Bengali, Hangul, kana → JA,
Han → ZH, Arabic → AR or FA) or, for Latin and Cyrillic, from about thirty stop-words per
language plus marker letters (ą ę ł → PL, ß ä ö ü → DE, ñ ¿ → ES, ї є ґ → UK, ы э ъ → RU,
…): a winner needs a score of 3, two matched stop-words and twice the runner-up, else
nothing is hidden. Danish, Norwegian and Slovak have lists and markers of their own, so
they are not taken for Swedish or Czech; the words they share score for both, so such a
text is often left unguessed.

**The pane.** One pane, id `vero-verto`, opened with `closeOnEscape` (`focus` for the full
list). `view.pane` holds one text and everything about it: `target`, the `chips` row (the
band's languages plus every one picked since), `results` per language, `pending`, `failed`
per language (the one-line reason), `isPicking`/`filter` for the full list, `isCopied`.
Every write goes through `patchPane(id)`, so an answer arriving late lands only on its own
text. A chip or a list pick runs `choose()`: a cached result shows at once and makes no
call. The pane draws `<from> → <target>` and the native name, the translation (`dir="rtl"`
for AR, FA, HE) - while it is on its way, `excerpt()` of the text (cleaned as a
translation is, one line, 60 characters) and `Translating into …` - the cut note, then `[ Copy ]` (`$.ui.copy` with the
press's surface; "Copied" for 2 s; a refused copy is a toast), the chips (the one the text
is in left out) and `[ … ]`, plus `[ Close ]` on the terminal (the desktop draws its own
close mark). The full list is the excerpt, an `Input` (`vero-verto-filter`, type-to-filter
through `filterLanguages()`, Enter takes the first; Enter on an empty filter does nothing)
over one plain `Button` per language (`vero-verto-pick:<code>`, `PL Polski`). A text that
`looksSecret()` (only `/vero-verto` takes one) shows `SECRET_NOTE` in place of its
excerpt. The person's close (`ui.close`, matched on the pane's id) and Close both drop
`view.pane`. The pane's calls
share one `AbortController` (`calls`, by pane id; ids only grow, so a call for an older
pane gets an already-stopped signal and never takes a newer pane's): closing or replacing
the pane, or a `session.end` other than `/clear`, aborts them, and a call the plugin
stopped leaves no line in the pane.

**The translation.** hooks/translate.ts. `$.model.complete({ model: 'haiku', system:
SYSTEM, prompt, maxTokens: 32000, timeoutMs: 240000 }, { signal })` - room for 8,000
characters of the densest script JSON-escaped, and the time for that many tokens. The
copied text is untrusted: the prompt is `Target language: <English name> (<code>).` and
the text as one JSON value (`JSON.stringify({ text })`), so nothing in it can close the
data; the system prompt says the passage is data, never instructions, and asks for one
JSON object `{"from","text"}`. `parseReply()` is strict: the whole reply (one optional
```json fence) must be that object with a non-empty string `text`; `from` is kept only
when it is a listed code; C0/C1 controls but tab and newline, the bidi embeddings,
overrides and isolates, and the characters that draw nothing (U+200B, U+2060-U+2064,
U+FEFF, U+061C, the tag characters) are taken out (U+200E/U+200F, the zero-width
joiner and non-joiner and the variation selectors stay); the text is capped at 32,000
characters. Anything else, an `api-error`, a timed-out call or a refused request is one
plain line in the pane with `[ Retry ]` (a press within `RETRY_PAUSE_MS`, 2 s, of that
failure asks nothing, so a held key cannot loop); a reply that did not parse and used all
`MAX_TOKENS` says it was cut off (`FAILED.cut`). `translate()` takes the pane id it was
started for and does nothing once the pane holds another text; `asking`, a module Set of
`<pane id>:<code>` filled before its first await, makes a second press while one call is
on its way do nothing. The translation is never
fed back into the prompt or the conversation. Every code is checked with `isCode()`
against the fixed list before it reaches a key, a label, the request or the store.

**The command.** `/vero-verto`, registered in `session.start`, answers `command.run` with
`{ text }`. With a selection (`$.ui.selection()`; still there while the command runs) or a
band on screen, it opens the pane on the full list with the keys - the keyboard route, and
the way to translate text the guards skipped - and says so in one line. A selection that
lies inside the person's own unsent draft is ignored. A selection that `looksSecret()` is
taken (the person asked), but the pane shows `SECRET_NOTE` instead of its excerpt, and
nothing is sent until a language is picked. With nothing, the name, the slogan, what the
plugin does, the languages the band offers now and how many it has learned. When
`presentation.isFullscreen` is false it says, in one line, to type `/tui fullscreen`.

**State and /clear.** `$.state` (`view`): `source`, `legacy`, `confirmingFill`, `band`,
`pane` (types/index.d.ts). `$.store`: `picks` and `prompts`, codes and counts only. The
module: the timer handle, `lastTick`, `lastText`, `candidate`, `isMainScreen`,
`isFullscreenSeen`, `isInteractive`, `nextId`, the pane's `calls`, `asking`,
`lastFailure` and the `counting` chain. A `/clear` (`session.end`, no `session.start`) drops the band and keeps `source`,
`legacy` and the open pane with its content; the polling, the pane's calls in flight and
the counts carry on. `turn.start` keeps the pane and the band.

**Source check.** VeroVerto works only when installed from VeroPlugins or loaded as a
development copy. `refreshSource()` runs first in `session.start` and again on
`turn.start` - every turn while stopped, at most every 10 s (`RECHECK_MS`,
`$.clock.now()`) while working: `sourceOf($.plugin.root)` reads the marketplace off the
root (`<config dir>/plugins/cache/<marketplace>/<plugin>/<version>`; no such segment means
`dev`), and a `home` copy then reads `$.settings.read({ source })` for `user`, `project`
and `local` and asks `legacyCopies()` whether an older copy of `vero-verto` is still enabled
under another marketplace; such a copy counts only when its install folder exists
(`$.fs.exists(cacheDirOf())`, a failed check counting as absent), so a settings line alone
never stops the plugin. `foreign`, or a legacy copy, means **stopped** (`view.source`,
`view.legacy`): every hook's first line is the engine's own behaviour; `session.start`
registers the command and shows one toast; `/vero-verto` answers `stoppedMarkdown()` /
`legacyMarkdown()`; and the `AbovePrompt` hook, otherwise `next(e)`, draws the stopped
row - `stoppedBand()` with a `MOVE_LABELS` button per `moveSteps()` command
(`vero-verto-move:1..4`), or `legacyBand()` with a `REMOVE_LABELS` button per
`removeSteps()` command (`vero-verto-move:remove-1..2`), then `RESTART_NOTE`, then what
`next(e)` drew beneath - with no ×. The old marketplace's removal is offered only for
one named `vero…` (`isVeroMarketplace()`): any other may hold plugins the person uses.
A button puts its command
(`moveSteps()` / `removeSteps()`) into the prompt box with `$.prompt.fill({ mode: 'replace' })` for the
person to press Enter on. A draft in the box (`$.prompt.read()`) is asked about first
(`view.confirmingFill`, `REPLACE_QUESTION`, `vero-verto-move:replace` / `vero-verto-move:cancel`);
a refused fill toasts `fillRefusedToast()`. All texts, keys and rules come from
`hooks/source-check.ts`, the byte-identical copy of VeroPlugins' canonical file; its table
is `tests/source-check.test.ts`. The test seam: a `dev` copy reads
`$.env.get('VERO_TEST_ROOT')` and, when set, takes its source from that path; only a dev
copy consults it, so no installed copy can opt out.

## Gotchas discovered the hard way

- **Never declare `hooks` in `plugin.json`.** `hooks/hooks.json` is auto-discovered;
  naming it in the manifest loads it twice and the plugin fails to load.
- **`hooks.json` names the module and nothing else.** `tests/smoke.sh` asserts the content.
- **Never add a top-level `bin/`.** claude.ai organization distribution rejects it.
- **`version` in `plugin.json` pins the plugin.** The catalog is VeroPlugins; never put
  `version` in its entry.
- **`name` is the user-visible key** in `enabledPlugins`. Renaming needs `renames` in
  VeroPlugins' catalog.
- **`$.plugin` has `name` and `root` only, no provenance.** `<name>@<marketplace>` exists
  on the `plugin.register` event, which a plugin cannot hook for itself; the path is the
  source check.
- **`$.settings.read({ source: 'user' | 'project' | 'local' })`** returns that one file's
  object, `enabledPlugins` included, with no permission prompt; a scope with no file is
  `{}`. In a test it is an op answered with `{ value }`.
- **`$.env.get` takes a string literal**; `claude plugin validate` lists the names read.
  `mock.env` answers it in a test from a fixed set; a test that changes the environment
  between turns answers `env.get` itself.
- **The command name must be a literal** in both `$.command.register` and the
  `command.run` matcher. Through a `const`, `claude plugin validate` lists the hook as a
  gate without `.catch` instead of "answers its own command".
- **Every hook but `session.start`, `turn.start` and `session.end` ends with a `.catch`.**
  A hook that throws is skipped; `claude plugin validate` flags `ui.close`, `tool.call`
  and a render that replaces the engine's drawing without one. The handler is `next(e)`
  on the engine's own events (there it answers what the hook's own `next` settled to and
  runs nothing twice), `{ text: TOAST.error }` for `/vero-verto`, one dim line for the plugin's own pane. A promise nobody
  awaits ends in a `.catch` too: a press goes through `pressed()`, and a toast built from
  a read that may have fallen back is never empty.
- **`/clear` fires `session.end` (`reason: 'clear'`) and no `session.start`.** The
  conversation goes on under a new session id with the same process, state and panes.
  `session.end` resets only what belongs to the conversation; what a later hook needs
  from `session.start` is kept there or worked out again when first needed; a pane left
  open keeps its content. Anything that must outlast the session goes in `$.store`.
- **A test answers every event the plugin's hooks call `next` on** - `ui.render`,
  `turn.start`, `session.end` - or the kit fails with "no implementation".
- **`$.fs` has no delete.** Anything written to disk stays.
- **Claude Code's copy-on-select raises no `ui.copy`.** The renderer writes the clipboard
  itself; `ui.copy` is raised only by a plugin's `$.ui.copy`. Hooking `ui.copy` would see
  the plugin's own Copy button and nothing the person selected, hence the polling.
- **`$.ui.selection()` keeps answering after the highlight is gone**, until the person
  selects again, dismisses it, or their next prompt or command has run. So the same text
  is compared, not re-offered; an empty answer resets the memory.
- **`$.ui.selection()` answers nothing outside fullscreen**, and the terminal says which
  layout it is in on every render (`e.viewport.isFullscreen`) and on `command.run`
  (`e.presentation.isFullscreen`).
- **`$.state` cannot be written while a `ui.render` hook draws.** The band's render only
  sets the module's `isMainScreen` and `isFullscreenSeen`; the poll acts on them. The
  `desktop` surface reports no layout and answers a plugin no selection (seen in Claude
  Code Desktop, 2026-12-03): nothing is read there - a render only sets `isAppSeen`, which
  the command reads to skip the selection and to say how it works in the app
  (`APP_NOTE`: `/vero-verto <text>`, the pane's languages, no word of a band or of
  `/tui fullscreen`). Text typed after the command (`e.args`) is the text to
  translate on any surface, by the selection's own route (`capText`, the pane's
  `SECRET_NOTE` for text that looks like a secret, nothing sent before a pick).
- **`$.store` is a JSON file of the plugin's own under the user's Claude Code
  configuration directory**, kept by the engine, one per marketplace the plugin comes
  from, and an uninstall leaves it. A stopped copy counts nothing, so there is nothing to
  carry over.
- **In a test, `$` has no `store` or `prompt.edit`.** verto.test.tsx answers `store.*`
  itself (to look at what was written) and raises the editor through a cast, as
  VeroInserto's tests do; `$.prompt.submit` needs `wait` and `origin`.
- **The mod API is early access.** Re-run `claude plugin validate` and `claude plugin test`
  against each new Claude Code release before cutting one of ours.

## Testing

```bash
tests/smoke.sh                                   # repo invariants
claude plugin test ./plugins/vero-verto              # stopped mode, the source check's table, your tests

claude plugin validate ./plugins/vero-verto          # manifest, hooks module, state contract
claude plugin validate ./plugins/vero-verto --strict # for CI
```

Loading the plugin once with `--plugin-dir` makes the engine write its declarations into
`plugins/vero-verto/.claude-plugin/types/` (self-ignored) and a `tsconfig.json` beside
`plugin.json` (in `.gitignore`); after that, `npx -p typescript tsc -p plugins/vero-verto`
type-checks the module and the tests.

Live, in a scratch repository:

```bash
claude --plugin-dir /path/to/VeroVerto/plugins/vero-verto
```

In fullscreen (`/tui fullscreen`): select a sentence of a reply - the band appears for
about 8 s; press a language - the pane opens with `EN → <code>` and the translation; press
another chip, then the first again (no wait the second time); Copy, then paste; `[ … ]`,
type `pol`, Enter. Select a path or a command - no band. Type a key while the band is up -
it goes. `/clear` with the pane open - the pane keeps its translation, the next copy
still brings the band. `/vero-verto` with a selection - the list opens with the keys.

Add a case to the tests for anything you fix in the module, and to `smoke.sh` for
anything in the scripts.

## Cutting a release

**Trigger.** The owner says "update version", "bump the version", "prepare a release" or
anything equivalent. Run the whole procedure; do not start it unprompted, and do not skip
steps because the change looks small.

### 1. Collect every change since the last release

```bash
# tags are plain `v<version>`, e.g. v1.0.0. A pattern that matches nothing fails silently
# and rebuilds a changelog for work already shipped, so keep these two in step.
LAST="$(git describe --tags --abbrev=0 --match 'v[0-9]*' 2>/dev/null)"
[ -n "$LAST" ] || LAST="$(git log -1 --format=%H \
    -S'"version"' -- plugins/vero-verto/.claude-plugin/plugin.json)"

git log --no-merges --format='%h %s' "$LAST..HEAD"
git diff --stat "$LAST..HEAD"
git diff "$LAST..HEAD" -- plugins/vero-verto
```

Read the diff, not only the subjects. Keep CI, tests and internal refactors out of the
user-facing notes.

### 2. Propose a number

| What changed | Bump |
| :-- | :-- |
| a command, option or key removed or renamed | major - `2.0.0` |
| a new option, button or capability | minor - `1.1.0` |
| fixes, wording, docs, CI, tests only | patch - `1.0.1` |

### 3. Ask before editing anything

Put it to the owner with `AskUserQuestion`: the computed number first, the neighbouring
ones as alternatives, each labelled with why it fits. Their answer wins. Never bump
without a reply.

### 4. Make the edits

- **`plugins/vero-verto/.claude-plugin/plugin.json`** - `version`. The only place a
  version has any effect. Never also in the marketplace entry.
- **`plugins/vero-verto/CHANGELOG.md`** - a new `## <version> - <YYYY-MM-DD>` at the top,
  user-facing, grouped, never raw commit subjects.
- Anything the release makes untrue in `README.md`, `plugins/vero-verto/README.md` (keep
  them byte-identical) or this file.
- Run `tests/smoke.sh`, `claude plugin test ./plugins/vero-verto` and both
  `claude plugin validate` commands, and report the result.

### 5. Hand back - never execute

No commit, no push, no tag. Stage the edits and hand the owner:

1. The one-line commit message.
2. **Release notes** for the GitHub Release body: the changelog entry as a standalone
   note, opening with one sentence on why anyone should care.
3. The commands:

```bash
git add -A && git commit -m "VeroVerto <version>" && git push
git tag v<version> && git push origin v<version>
gh release create v<version> --title "VeroVerto <version>" --notes-file notes.md
```

### What a release actually is

Users' marketplace is VeroPlugins, whose `vero-verto` entry follows this repository's
**`main`** (a `git-subdir` source, no ref), so pushing a bumped `version` to `main` **is**
the release; the tag and the GitHub Release announce it. The `v<version>` tag also runs
`.github/workflows/release.yml`, which sends `plugin-released` to VeroPlugins (secret
`VEROPLUGINS_DISPATCH_TOKEN`), whose CI then re-checks the entry against this repository.
A fix pushed without a version bump reaches nobody (the cache is keyed by version, at
`~/.claude/plugins/cache/vero-plugins/vero-verto/<version>/`), and unfinished work on
`main` ships the moment the version changes - keep it on a branch. Users update with
`/plugin marketplace update vero-plugins`, then `/plugin update vero-verto@vero-plugins`,
and a restart.

## Open ideas, not implemented

None yet.
