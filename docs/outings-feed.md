# Outings feed: what Aniimo bring back, for anyone's charts

Every Trip Rewards screen the aLogs plug-in **Aniimo Outings** (github.com/AniiLogs/AniimoOutings) sends is kept by
AniiLogs and given out here, read-only, with no sign-in. Code: `feed` in `src/outings.js`.

- JSON: `https://aniilogs.app/api/outings.json`
- CSV: `https://aniilogs.app/api/outings.csv` (one line per reward card)

Both answer any site (`Access-Control-Allow-Origin: *`), so a browser app or a GitHub Pages site can fetch them.

## Paging and how fresh it is

- Oldest first. Each outing has a number, `n`, that only goes up.
- `?limit=` how many outings (default 500, at most 2000).
- `?after=<n>` only outings after that one. The JSON answer's `next` (also the `X-Next-After` header) is the `n` to ask
  after next; `null` means you have them all.
- `?since=<unix seconds>` only outings sent from then on.
- Answers are kept at the edge for 5 minutes: polling more often than that gives the same answer. New outings come
  whenever players finish a trip (a trip takes 6, 12 or 20 hours).

To keep a copy up to date: remember the last `n` you have and ask `?after=<it>` every so often, following `next`
until it is `null`.

```js
let after = 0, all = [];
for (;;) {
  const page = await (await fetch(`https://aniilogs.app/api/outings.json?after=${after}&limit=2000`)).json();
  all.push(...page.outings);
  if (page.next === null) break;
  after = page.next;
}
```

## JSON fields (per outing)

| Field | Meaning |
| --- | --- |
| `n` | The outing's number here (for paging). |
| `time` | When it was sent (unix seconds, UTC). |
| `plugin` | The plug-in's version that read it. |
| `reference` | The game build whose item and Aniimo pictures named it. |
| `place` | `{id, name}` of the RV Park (`home_camp_data`), or `null` if the name wasn't recognised. |
| `trip` | `{id, name, seconds}`: 1 Hiking (6 h), 2 Adventure (12 h), 3 Camping (20 h), or `null`. |
| `read` | The place and trip text as read from the screen, before naming. |
| `rows` | One per Aniimo on the trip, top to bottom. |
| `rows[].aniimo` | `{key, name, score}`: the Aniimo, named by its portrait (`score` 0-1, how close the picture matched), or `null`. |
| `rows[].badges` | How many skill badges it showed. |
| `rows[].cards` | The rewards it brought, left to right. |
| `cards[].item` | `{id, name}` of the item (`item_data`), or `null` if the picture wasn't recognised. |
| `cards[].alike` | Other item ids with the same picture and quality (the picture can't tell them apart). |
| `cards[].count` | How many, or `null` if the number couldn't be read. |
| `cards[].colour`, `quality` | The card's colour and the item quality it stands for: blue 3, purple 4, orange 5. |
| `cards[].score` | How close the item's picture matched (0-1). |
| `check` | The game's own numbers against the read (plug-ins 0.1.2 to 0.1.4 only): `agree` (every named reward's total matched), `mismatch` (one differed, or the game had a reward the read missed), `partial` (some couldn't be compared) or `unchecked` (no numbers came). See below. |

## What `check` can and can't say

When a trip is collected, the game saves each reward's total for the whole trip (all Aniimo together) on the player's PC,
over the total of the last trip that brought that item. Plug-ins 0.1.2 to 0.1.4 sent those totals along. From 0.1.5 on
they stay on the player's PC, so newer outings are `unchecked`. That says nothing about their counts, which always came
from the screen alone. The site throws away the totals an older plug-in still sends, so its new outings are
`unchecked` too.

As far as the game's code shows, it saves them one after another over a moment. Those plug-ins sent at the
first change, so some of the totals that came with a trip could still be an earlier trip's. A different total
therefore only makes a `mismatch` when it changed with this trip; otherwise the outing is `partial`. `partial` is no sign that the counts are wrong.

`check` is worked out when you ask, so an outing's word can change when this rule does. An item's name can change too,
when the outings are named again with a newer reference.

## CSV columns

`outing` (= `n`), `time_utc`, `place_id`, `place`, `trip_id`, `trip`, `aniimo_row` (1 = top), `aniimo`, `badges`, `card`
(1 = left), `item_id`, `item`, `count`, `colour`, `quality`, `score`, `check`. Same paging words as the JSON; the CSV has
no `next`, so use the `X-Next-After` header or the last `outing` of a full page.

## What isn't in it

No player name, UID, account or network, no screen pictures, and no id that leads to them. The drops are the game
server's: nothing here says what *can* drop, only what players brought back.
