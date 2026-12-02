// What the plugin draws from, for this session only; the engine checks every `$.state`
// write against this. The copied text lives here, in memory, and nowhere else.

// The band above the prompt after a copy: the text it offers and its buttons, fixed when
// it appears so they never move while it is on screen. `id` tells a band from the one
// that replaced it, so an old timer never takes down a newer band.
export type Band = {
  id: number
  // the copied text, cut to 8,000 characters
  text: string
  isCut: boolean
  // the `→` button, absent when there is no base language or the text is already in it
  base?: string
  popular: string[]
}

// One finished translation: the language the model found the text in (absent when it
// named none it knows) and the translation.
export type Translation = { from?: string; text: string }

// The translation pane: one copied text, every language it was translated into, and
// what the pane shows now. `id` tells a pane's text from the next one, so an answer that
// arrives late lands only on its own text.
export type Pane = {
  id: number
  text: string
  isCut: boolean
  // the language shown; absent while the full list is the first thing shown
  target?: string
  // the re-translate row: the band's languages and every one picked since
  chips: string[]
  // finished translations by language: switching back to one is instant
  results: Record<string, Translation>
  // languages whose translation is on its way
  pending: string[]
  // the one-line reason a language has no translation, by language
  failed: Record<string, string>
  // whether the full list is shown instead of the translation
  isPicking: boolean
  // what was typed into the full list's filter
  filter: string
  // the Copy button reads "Copied" for a moment
  isCopied: boolean
}

export type View = {
  // where this copy was installed from: `home` is VeroPlugins, `dev` a --plugin-dir or
  // test copy, `foreign` any other marketplace - that copy is stopped
  source: { kind: 'home' } | { kind: 'dev' } | { kind: 'foreign'; marketplace: string }
  // an older copy of this plugin still enabled under another marketplace; a home copy
  // beside one is stopped until it is removed
  legacy?: { marketplace: string; scope: 'user' | 'project' | 'local' }
  // the move command waiting for "Replace your draft?" to be answered
  confirmingFill?: string
  // the band offered after the last copy; absent when none is on screen
  band?: Band
  // the translation pane's content; absent while it is closed
  pane?: Pane
}

declare module 'claude-code' {
  interface PluginState {
    'vero-verto': { view: View }
  }
}
