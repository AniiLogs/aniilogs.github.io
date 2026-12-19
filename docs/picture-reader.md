# The picture reader

The site reads some of a run's pictures itself, on the server, with the game's own art. What the app sent is replaced by
what the picture shows, so one fix here puts every run right, old and new, whatever version of aLogs sent it.

| Read | From | Stored | Used for |
|---|---|---|---|
| Each player's main | the whole Battle Data screen | `extra.mains` `{ v, at, cards: [{ card, name }] }` | Per Aniimo, the run's player list, and which copy of a run has its names on the right cards (`settledRun`) |
| The alpha, so the style | a Holo-Battle Sim Victory screen | `extra.alphaRead`, `setup.transform`, `setup.style` | Sim boards |
| Every gizmo, and each style's count | the pictures of the Gizmo list | `setup.gizmos`, `extra.gizmosRead`; what the app sent: `extra.gizmosSent` | the run's gizmos |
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

## Changing the matching

```
cd reader
RUSTFLAGS="--remap-path-prefix=$HOME=home" cargo build --release
cp ../node_modules/.cache/reader/wasm32-unknown-unknown/release/aniilogs_reader.wasm ../src/picture-reader.wasm
```

Keep the remap: without it the file carries your folder names. Then `npm test` (made-up pictures), and raise `PICTURE_READER_VERSION`. Never commit a player's picture or the game's art.
