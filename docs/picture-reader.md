# The picture reader

The site reads some of a run's pictures itself, on the server, with the game's own art. What the app sent is replaced by
what the picture shows, so one fix here puts every run right, old and new, whatever version of aLogs sent it.

| Read | From | Stored | Used for |
|---|---|---|---|
| Each player's main | the whole Battle Data screen | `extra.mains` `{ v, at, cards: [{ card, name }] }` | Per Aniimo, the run's player list, and which copy of a run has its names on the right cards (`settledRun`) |
| The alpha, so the style | a Holo-Battle Sim Victory screen | `extra.alphaRead`, `setup.transform`, `setup.style` | Sim boards |
| How it ended, won or lost | a Holo-Battle Sim run's end screen (the whole screen, else the result picture) | `extra.endingRead` `{ v, at, result, gold, sent }`; a loss: `cleared` 0 and `outcome` "invalid" | whether the run counts, see below |
| Every gizmo, and each style's count | the pictures of the Gizmo list | `setup.gizmos`, `extra.gizmosRead`; what the app sent: `extra.gizmosSent` | the run's gizmos |
| The UID the game writes at the bottom right during play | the fight pictures | `uid_check` | whether a run sent with another sign-in counts, see below |
| The row of styles and counts | the Victory screen, for a run without those | the same, only what the app left out | the same |

- **The matching** is `reader/` (Rust), compiled to `src/picture-reader.wasm`. `src/picture-reader.js` runs it, and
  `readRunPictures` in `src/index.js` stores the answers.
- **When:** after each run is sent, that run; and one stored run a minute while the site is used, some seconds after a page,
  so they catch up after a deploy without slowing pages (reading keeps its worker busy). Staff can read more at once:
  `POST /api/admin/pictures/read { "max": 10 }`.
- **Again:** raise `PICTURE_READER_VERSION` when the matching changes, or something new is read; every stored run whose
  picture is still there is then read again.
- **Gizmos** are a known few hundred names, so a line isn't read letter by letter: every name, in the nine languages the
  game's main font covers, is drawn in that font and compared. A Core counts 1, 2 or 3 by its level, which its name shows
  ("Fervor Mask", "Fervor Mask α", "Fervor Mask - Final"), so a style's gizmos must add up to its count. Where they don't (the
  pictures end early, a language with another font, a gizmo newer than the names) the app's reading fills in, and
  `gizmosRead.missing` says how many are still unnamed.
- **The names, the font and the style icons** are one file in storage, `picture-reader/gizmos.bin`, made by the maintainer's
  tool from the game's files. **After a game update** make and upload it again, then raise `PICTURE_READER_VERSION`.
- **The art** is the Sim boards' (`sim-art/` in storage), named by the Aniilog's data. Upload a new Aniimo's head there
  (`tools/upload-sim-art.mjs`) and the reader has it. None of it is in this repository.
- **Not sure:** no answer, and what the app sent for a main stands. A Victory screen without an alpha has no style.

Measured 19 Dec 2026 on real runs: 418 Battle Data cards, every one the main (right answers 0.945 or more, 0.187 or more
ahead of the next), about 0.4 s a run; 67 Victory screens, every alpha (0.83 or more, 0.45 ahead), about 0.3 s;
the Gizmo lists of 15 whole runs (164 pictures), no wrong name, every count right, about 1.2 s a run.

## How a Holo-Battle Sim run ended

aLogs can take a lost run for a clear, so the site looks at the end screen itself (`reader/src/ending.rs`). The game draws one
screen with two looks: after a win the bar behind "MVP" and the title are golden, after a loss blue-grey and white. That is the same
in every language; no text is read. Places are shares of the window's 16:9 part, which hangs in the middle of the window:

- the panel's white stripe (x 0.1240 to 0.1290, y 0.30 to 0.78): at least 90% of it with every channel over 225, else it is no end
  screen (or not all there yet), and nothing is said;
- the bar (x 0.34 to 0.41, y 0.27 to 0.30): the mean of (red + green) / 2 - blue. 45 or more is a win;
- -5 or less is a loss, but only with two more signs, because a win looks grey there too until its bar has faded in (about half a second
  after the panel): the letters "MVP" stand on the bar (x 0.3335 to 0.3985, y 0.2563 to 0.2919: 12% or more with every channel over 215),
  and the title has no gold (x 0.47 to 0.535, y 0.14 to 0.20: under 10 by the same measure);
- anything else is not sure: something over the bar, a picture between two screens, one without colors (a filter).

It needs no art, so `pictureReader(module, [])` reads it. `simEnding` in `src/index.js` decides:

- **A loss** isn't cleared and its `outcome` is "invalid", which every board, count, trophy and link skips. Its player sees it
  in their history as a Defeat. What the app sent is kept in `endingRead.sent`.
- **A win, or not sure:** the run stays as it was sent. A loss stays one until a picture shows a win.
- **Whatever staff or the votes said of the run**, a loss is a loss. A run staff hid stays hidden.
- **When:** a run being sent is read before it is stored, so no standing is told for a loss. Stored runs follow after a deploy, the newest
  first, ten a turn and at most one turn a minute an instance. `POST /api/admin/pictures/read` reads some at once too.
- **Again:** raise `ENDING_READER_VERSION`.

Measured 30 Dec 2026 on all 280 stored end screen pictures (1280x720, 1920x1080, 1920x810): 277 won, the bar at 80.8 to 94.0, the
title at 30 to 63 (0 on one with a notice over it); 2 lost, both with the bar at -16.7 and the title at -5.3; the letters 22 to 32% and
the stripe whole on all of these. The last one shows another screen and is not sure: 1% of the stripe.
About 10 ms a picture at 720p, 21 ms at 1080p. Not measured: a real 4:3 or 16:10 window, a real picture taken while the screen fades in.

## The UID on the fight pictures

A run belongs to the account that holds its UID, whoever is signed in to aLogs. Sent with the holder's own sign-in it counts at
once. Sent with another, it is stored for the holder but hidden (`uid_check` "waiting") until a fight picture shows exactly
that UID. The fight pictures come in a request of their own, and are read as they arrive.

| `uid_check` | Means | Shown |
|---|---|---|
| empty | sent by the holder | yes |
| `differs` | sent by the holder, its pictures show another UID | yes, listed for staff |
| `waiting` | the pictures aren't in, or not read yet | no |
| `seen` | a picture shows the UID | yes |
| `other` | its pictures show another UID | no, listed for staff |
| `unread` | no picture's UID could be read | no, listed for staff |
| `accepted` | staff showed the run | yes |

Two triggers (migration 0052) keep an unseen run hidden whatever else would show it. Kinds without fight pictures (Egg Heist,
menu scores, "I was in this run" notes) are taken from the holder's own sign-in only.

The text's size and place follow the window's height, so nothing is searched for: `reader/src/uid.rs` draws each digit where it
would stand and compares. A digit that isn't sure leaves the whole UID unread.

Measured 22 Dec 2026 on 126 real fight pictures (keyboard layout, 1080p): 114 right, none wrong, 12 unread, and each of the 10
whole fights settled; 9 real 1440p pictures, halved as aLogs sends them: 9 right; about 50 ms a picture. Not measured: other
accounts' stored pictures, a real ultrawide picture.

## Changing the matching

```
cd reader
RUSTFLAGS="--remap-path-prefix=$HOME=home" cargo build --release
cp ../node_modules/.cache/reader/wasm32-unknown-unknown/release/aniilogs_reader.wasm ../src/picture-reader.wasm
```

Keep the remap: without it the file carries your folder names. Then `npm test` (made-up pictures), and raise `PICTURE_READER_VERSION`. Never commit a player's picture or the game's art.
