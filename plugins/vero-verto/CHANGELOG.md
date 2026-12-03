# Changelog

## 1.0.2 - 2026-12-03

### Fixed

- In the desktop app `/vero-verto` describes what works there: the command followed by
  the text, and the languages the pane offers first. It no longer mentions a row that the
  app cannot show.
- VeroVerto does not ask the desktop app for a selection: the app gives a plugin none.

## 1.0.1 - 2026-12-03

### New

- **`/vero-verto` followed by text translates that text.** No selection is needed, so it
  works in the desktop app and in a terminal outside the fullscreen layout.

### Fixed

- **The desktop app.** VeroVerto looks for a selection there too, and `/vero-verto` says
  how to use it in the app instead of pointing at `/tui fullscreen`, a terminal command.

## 1.0.0 - 2026-12-02

### New

- Select text with the mouse and a row of language buttons appears above the prompt for
  a few seconds: `Translate: [ → PL ] [ EN ] [ DE ] [ FR ] [ … ]`. It goes away when you
  type, send a message or copy something else.
- A press opens a pane with the translation, which way it went (`EN → PL`), a **Copy**
  button and buttons to translate the same text into other languages; one already opened
  shows at once.
- `[ … ]` lists about forty languages, with a box to type into to narrow the list.
- Learns your languages by itself, with nothing to set: your own language first (the one
  you translate into most, else your computer's language, else the one you write to
  Claude in), then the ones you pick most, recent picks counting more.
- No row for file paths, links, IDs, code, terminal output, text selected inside one tool
  call, or text that looks like a password or a key, and no button for the language the
  text is already in.
- `/vero-verto` with text selected opens the full list, ready for typing; with nothing
  selected it says what VeroVerto does and which languages it offers.
- Each translation is one request to Claude's small model, sent only when you press a
  language, at most 8,000 characters; the pane shows how the text begins. Nothing is
  written to disk but counts of the languages you pick and write in, which Claude Code
  keeps for VeroVerto in its configuration folder and which stay after an uninstall.
- Installs from [VeroPlugins](https://github.com/GomelHawk/VeroPlugins), the one
  marketplace for every Vero plugin. A copy installed from anywhere else pauses and shows,
  above the prompt, the buttons that move it there.
