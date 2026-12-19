# The picture reader

The site reads some of a run's pictures itself, on the server, with the game's own art. What the app sent is replaced by
what the picture shows, so one fix here puts every run right, old and new, whatever version of aLogs sent it.

| Read | From | Stored | Used for |
|---|---|---|---|
| Each player's main | the whole Battle Data screen | `extra.mains` `{ v, at, cards: [{ card, name }] }` | Per Aniimo, the run's player list, and which copy of a run has its names on the right cards (`settledRun`) |
| The alpha, so the style | a Holo-Battle Sim Victory screen | `extra.alphaRead`, `setup.transform`, `setup.style` | Sim boards |

- **The matching** is `reader/` (Rust), compiled to `src/picture-reader.wasm`. `src/picture-reader.js` runs it, and
  `readRunPictures` in `src/index.js` stores the answers.
- **When:** after each run is sent, that run and a few still waiting; and a few on each new worker
  instance, so stored runs catch up after a deploy. Staff can read more at once:
  `POST /api/admin/pictures/read { "max": 10 }`.
- **Again:** raise `PICTURE_READER_VERSION` when the matching changes, or something new is read; every stored run whose
  picture is still there is then read again.
- **The art** is the Sim boards' (`sim-art/` in storage), named by the Aniilog's data. Upload a new Aniimo's head there
  (`tools/upload-sim-art.mjs`) and the reader has it. None of it is in this repository.
- **Not sure:** no answer, and what the app sent for a main stands. A Victory screen without an alpha has no style.

Measured 19 Dec 2026 on real runs: 418 Battle Data cards, every one the main (right answers 0.945 or more, 0.187 or more
ahead of the next), about 0.4 s a run; 67 Victory screens, every alpha (0.83 or more, 0.45 ahead), about 0.3 s.

## Changing the matching

```
cd reader
RUSTFLAGS="--remap-path-prefix=$HOME=home" cargo build --release
cp ../node_modules/.cache/reader/wasm32-unknown-unknown/release/aniilogs_reader.wasm ../src/picture-reader.wasm
```

Keep the remap: without it the file carries your folder names. Then `npm test` (made-up pictures), and raise `PICTURE_READER_VERSION`. Never commit a player's picture or the game's art.
