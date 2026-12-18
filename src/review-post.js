// A Holo-Battle Sim run its checks hold off the boards is posted to a Discord channel for the community to look at (the
// owner, 18 Dec: open to everyone). Off until the REVIEW_DISCORD_WEBHOOK secret (the channel's webhook address) is set.
// The run's page opens only for its sender and staff while it is held, so the post carries its pictures itself: the
// result screen and the first Gizmo views, as the boards show them for any run. Never the clips, a UID, a Discord name
// or the checks' limits; and it says the run is waiting for a look, not that anyone cheated.
const WEBHOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d{5,25}\/[\w-]{20,200}$/u;
const MOST_PICTURES = 4;
const MOST_BYTES = 8 * 1024 * 1024;
const REASONS = Object.freeze({
  "clear time possible for the difficulty": "a very fast clear time",
  "coins of a full run": "few coins for a full run",
  "gizmos of a full run": "few gizmos for a full run",
});

const plain = (value) => String(value ?? "").replace(/[\\*_~`|>#[\]()<@:]/gu, "\\$&").replace(/\s+/gu, " ").trim().slice(0, 80);
// stored as its element ("Ice"), shown as the boards show it ("Ice Training")
const trialName = (trial) => (trial ? plain(/\s/u.test(String(trial).trim()) ? trial : `${trial} Training`) : "");
export function clock(seconds) {
  const whole = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export function reviewMessage({ player, trial, difficulty, clearTimeS, playedAt, rules }) {
  const why = [...new Set((rules || []).map((rule) => REASONS[rule]).filter(Boolean))].join(", ");
  return {
    allowed_mentions: { parse: [] },
    embeds: [{
      title: "Holo-Battle Sim run waiting for review",
      description: "This run is off the leaderboards until staff have checked it. Being here doesn't mean anyone cheated.",
      fields: [
        { name: "Player", value: plain(player) || "Unknown", inline: true },
        { name: "Trial", value: [trialName(trial), plain(difficulty)].filter(Boolean).join(" · ") || "Unknown", inline: true },
        { name: "Time", value: clock(clearTimeS), inline: true },
        ...(Number(playedAt) > 0 ? [{ name: "Played", value: `<t:${Math.floor(Number(playedAt))}:f>`, inline: true }] : []),
        ...(why ? [{ name: "Why it's here", value: why }] : []),
      ],
    }],
  };
}

// Posts the run; true when Discord took it. Throws nothing a send could fail on: the caller logs what it rejects with.
export async function postRunForReview(env, run, keys = []) {
  const webhook = String(env?.REVIEW_DISCORD_WEBHOOK || "").trim();
  if (!WEBHOOK.test(webhook)) return false;
  const form = new FormData();
  let bytes = 0;
  let count = 0;
  for (const key of keys.filter(Boolean).slice(0, MOST_PICTURES)) {
    const object = env.EVIDENCE ? await env.EVIDENCE.get(key).catch(() => null) : null;
    if (!object) continue;
    const picture = await new Response(object.body).arrayBuffer();
    if (bytes + picture.byteLength > MOST_BYTES) break;
    bytes += picture.byteLength;
    // a name of its own: the stored one holds the sender's Discord ID
    const ending = /\.(png|jpg|jpeg|webp)$/u.exec(key)?.[1] || "jpg";
    form.append(`files[${count}]`, new Blob([picture], { type: ending === "png" ? "image/png" : ending === "webp" ? "image/webp" : "image/jpeg" }), `picture-${count + 1}.${ending}`);
    count += 1;
  }
  form.append("payload_json", JSON.stringify(reviewMessage(run)));
  const response = await fetch(webhook, { method: "POST", body: form });
  // (never the address in a log: whoever has it can post)
  if (!response.ok) throw new Error(`Discord answered ${response.status}`);
  return true;
}
