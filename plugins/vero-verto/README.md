<p align="center">
  <img src="https://raw.githubusercontent.com/GomelHawk/VeroVerto/main/assets/horizontal-logo.png"
       alt="VeroVerto - The shift is swift."
       width="600">
</p>

<p align="center">
  <a href="https://github.com/GomelHawk/VeroVerto/actions/workflows/ci.yml"><img src="https://github.com/GomelHawk/VeroVerto/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/GomelHawk/VeroVerto/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT licence"></a>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-8a63d2.svg" alt="Claude Code plugin">
</p>

Copy text in Claude Code and read it in your language in one click.

Claude's answers, error messages and the files you look at are not always in the language
you read best. With VeroVerto you select the text with the mouse, as you would to copy it,
and a small row of language buttons appears above the prompt for a few seconds. Press
one, and the translation opens in a pane beside the conversation.

<p align="center">
  <img src="https://raw.githubusercontent.com/GomelHawk/VeroVerto/main/assets/promo.png"
       alt="VeroVerto at work in Claude Code"
       width="840">
</p>

## What you get

- One click from copied text to a translation:

  ```
  Translate:  [ → PL ]  [ EN ]  [ DE ]  [ FR ]  [ … ]
  ```

- It learns your languages by itself: your own language first, then the ones you pick
  most. There is nothing to set up.
- The pane says which way it translated (`EN → PL`), has a **Copy** button, and offers
  other languages for the same text; going back to one you already saw is instant.
- It stays out of the way: no row for file paths, links, code or command output, and the
  row goes away on its own.
- Nothing is sent anywhere until you press a language.

## Install

Two commands, typed inside Claude Code. Type the first, press Enter and wait for
`✔ Successfully added marketplace: vero-plugins`, then type the second:

```
/plugin marketplace add GomelHawk/VeroPlugins
```

```
/plugin install vero-verto@vero-plugins
```

Then restart Claude Code. If you already added VeroPlugins for another Vero plugin, only
the second command is needed. There is nothing to configure and no API key involved.

> Type each line on its own. If a panel appears asking for a `marketplace source`, it
> wants only `GomelHawk/VeroPlugins` and nothing else on the line.

Prefer a terminal? The same two commands work there, back to back:

```bash
claude plugin marketplace add GomelHawk/VeroPlugins
claude plugin install vero-verto@vero-plugins
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then
**Plugins**, **Add marketplace** with `GomelHawk/VeroPlugins`, then **Add plugin**.

To check it took, type `/vero-verto`: it describes the plugin.

**Only from VeroPlugins.** VeroVerto works only when installed from VeroPlugins. A copy
installed from anywhere else pauses and shows, above the prompt, the buttons that move
it here: press them one after another, pressing Enter after each, then restart Claude
Code. VeroVerto keeps nothing but counts of the languages you use, and the new copy learns them again.

<details>
<summary>Installing from a copy of this repository</summary>

```bash
git clone https://github.com/GomelHawk/VeroVerto
cd VeroVerto
./install.sh                                    # for you, in every project
./install.sh --scope project ~/work/our-app     # for everyone who works in our-app
```

`install.sh` checks the plugin and installs it from VeroPlugins. `--scope project DIR`
writes VeroVerto into `DIR/.claude/settings.json` - VeroPlugins and the plugin, never the
path of your copy - so once that file is committed, everyone who trusts the folder gets
VeroVerto without installing anything themselves. `--scope local DIR` does the same in
`DIR/.claude/settings.local.json`, for you alone. Without a copy of the repository, the
same team install is two commands run inside that project:

```bash
claude plugin marketplace add GomelHawk/VeroPlugins --scope project
claude plugin install vero-verto@vero-plugins --scope project
```
</details>

## Using it

### Turn on the fullscreen layout

VeroVerto works with what you select on screen, and Claude Code lets a plugin see that
only in its fullscreen layout. If selecting text in Claude Code does not show a "copied"
note at the bottom, type `/tui fullscreen` once: Claude Code restarts and picks up your
conversation where it was. `/vero-verto` also tells you when the layout is off.

In the desktop app there is no such layout, and the app does not show a plugin what you
select, so no row appears there. Type `/vero-verto` followed by the text you want
translated (paste it after the command), and pick a language in the pane. The same
command works in a terminal that is not in the fullscreen layout.

### Translate something

1. Select some text with the mouse. Claude Code copies it, as it always does.
2. A row appears above the prompt:

   ```
   Translate:  [ → PL ]  [ EN ]  [ DE ]  [ FR ]  [ … ]
   ```

3. Press a language. The pane opens with the translation:

   ```
   EN → PL  Polski

   Kompilacja nie powiodła się, ponieważ pamięć podręczna była nieaktualna.

   [ Copy ]  [ PL ]  [ DE ]  [ FR ]  [ ES ]  [ … ]  [ Close ]
   ```

The row goes away after about eight seconds, as soon as you start typing or send a
message, or when you copy something else (then the new text gets its own row).

| Button | What it does |
| :-- | :-- |
| `→ PL` | Translates into your own language. It shows once VeroVerto knows it (see below). |
| `EN`, `DE`, … | The languages you pick most. Before you have picked any: English, German, French, Spanish. The language the text is already in is left out when VeroVerto can tell. |
| `…` | Every language VeroVerto knows, about forty, with a box to type into: `pol` finds Polski, `ukr` finds Українська. Enter takes the first one in the list. |
| **Copy** | Puts the translation on the clipboard. |
| a language in the pane | Translates the same text into that language. One you already opened shows at once. |
| **Retry** | Shown when a translation did not come through, under one line that says why. It asks again from two seconds after the failure on. |
| **Close** | Closes the pane. In the desktop app, use the pane's own close mark. Esc closes it too. |

### Which text gets a row

VeroVerto offers a translation for text that reads like sentences. It stays quiet for a
single word, a file path, a link or an ID, for fewer than three words, for code and
terminal output, for text that looks like a password or a key, and for text you select
inside one tool call (the boxes that show what Claude ran). A selection that runs on past
such a box is judged only by how it reads. For any of those, keep the text selected and
type `/vero-verto`.

### How it learns your languages

- **Your own language** (the `→` button) is the one you translate into most: picking it
  twice within a couple of weeks is enough. Until then it is the language your computer is
  set to, unless that is English, or else the language you write your messages to Claude
  in.
- **The other buttons** are the languages you pick most. Recent picks count more: a pick
  counts half as much after a month.
- VeroVerto keeps only language codes and counts - which languages you picked, and which
  you write in - never the text.

### The command

| You type | What happens |
| :-- | :-- |
| `/vero-verto` with text selected | The pane opens on the full list of languages, ready for typing: the way to translate with the keyboard, or to translate text that got no row. |
| `/vero-verto` followed by text | The pane opens on the full list of languages for that text: no selection needed, so it works in the desktop app and outside the fullscreen layout. |
| `/vero-verto` with nothing selected | It says what VeroVerto does, which languages the row offers now, and whether the fullscreen layout is on. |

### What is sent, and where

Nothing is sent until you press a language. Then the text you copied goes to Claude's
small, fast model (Haiku) through your own Claude Code session, with the instruction to
translate it and do nothing else. It counts towards your usage like any other request.
At most 8,000 characters are sent; the pane shows how the text begins and says when it
was longer. Text that looks like a password or a key never gets a row; if you open the
list for it with `/vero-verto`, the pane does not show it, and it is sent only if you
pick a language. The translation appears only in the pane: it never goes into your prompt
or the conversation.

VeroVerto writes no files in your projects. What it learns - the languages you pick and
the languages you write your messages in, as language codes and counts, never text - is
kept by Claude Code in a small file of VeroVerto's own in your Claude Code configuration
folder.

## Updating

Nothing updates by itself, and Claude Code will not tell you a new version exists. New
versions are announced at
[github.com/GomelHawk/VeroVerto/releases](https://github.com/GomelHawk/VeroVerto/releases);
watch the repository if you want an email.

Inside Claude Code, one command at a time, same as installing:

```
/plugin marketplace update vero-plugins
```

```
/plugin update vero-verto@vero-plugins
```

Then restart Claude Code. From a terminal, where you can run them back to back:

```bash
claude plugin marketplace update vero-plugins
claude plugin update vero-verto@vero-plugins
```

`claude plugin list` shows which version you have.

## Uninstalling

Inside Claude Code:

```
/plugin uninstall vero-verto@vero-plugins
```

or, from a clone, `./uninstall.sh` (`./uninstall.sh --scope project ~/work/our-app` for a
project install). The VeroPlugins marketplace stays registered for your other Vero
plugins.

VeroVerto's only data is its counts of the languages you use, in the small file Claude
Code keeps for it in your Claude Code configuration folder. Uninstalling leaves that file
in place; delete it there if you want VeroVerto to forget your languages.

## Requirements

Claude Code with plugin support, with the fullscreen layout on (`/tui fullscreen`).
Nothing else to install.

## Contributing

How to test changes, what CI checks and how releases reach users are in
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
