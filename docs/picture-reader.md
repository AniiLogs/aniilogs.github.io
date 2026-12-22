# The picture reader

The site reads some of a run's pictures itself, on the server, with the game's own art. What the app sent is replaced by
what the picture shows, so one fix here puts every run right, old and new, whatever version of aLogs sent it.

| Read | From | Stored | Used for |
|---|---|---|---|
| Each player's main | the whole Battle Data screen | `extra.mains` `{ v, at, cards: [{ card, name }] }` | Per Aniimo, the run's player list, and which copy of a run has its names on the right cards (`settledRun`) |
| The alpha, so the style | a Holo-Battle Sim Victory screen | `extra.alphaRead`, `setup.transform`, `setup.style` | Sim boards |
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
