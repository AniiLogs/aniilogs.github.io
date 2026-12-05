// game-audit: n/a uploads the Sim art a developer exported from the game on their own PC; no game rules of its own
// Uploads the Holo-Battle Sim board's art (made from the game's files by a developer's local export script) to the API:
//   node tools/upload-sim-art.mjs <folder> [--only boss,backdrop,card,head,index] [--dry-run]
// The folder holds boss/boss-<n>.webp, backdrop/bg-<n>.webp, card/<key>.webp, head/<key>.webp (each form's head icon),
// index/cards.json and trial-art.json (sent
// as index/trial-art). Needs an administrator's (or the owner's) AniiLogs desktop token (alb_...): the ALOGS_DEV_TOKEN
// environment variable, or the first line of ~/.aniilogs/dev-token. The token is never printed. ALOGS_API picks another
// API (default: live). The API keeps them under the content release it serves: upload again after a content release.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const API = (process.env.ALOGS_API || "https://aniilogs-api.pages.dev/api").replace(/\/+$/u, "");
const TOKEN_FILE = join(process.env.USERPROFILE || homedir(), ".aniilogs", "dev-token");
const token = (process.env.ALOGS_DEV_TOKEN || (existsSync(TOKEN_FILE) ? readFileSync(TOKEN_FILE, "utf8") : "")).split(/\r?\n/u)[0].trim();
const [folder, ...rest] = process.argv.slice(2);
const dryRun = rest.includes("--dry-run");
const onlyAt = rest.indexOf("--only");
const only = onlyAt >= 0 ? new Set(String(rest[onlyAt + 1] || "").split(",")) : null;

if (!folder || !existsSync(folder)) {
  console.error("usage: node tools/upload-sim-art.mjs <folder> [--only boss,backdrop,card,index] [--dry-run]");
  process.exit(1);
}
if (!token && !dryRun) {
  console.error(`No developer token: set ALOGS_DEV_TOKEN or put it in ${TOKEN_FILE}.`);
  process.exit(1);
}
const files = [];
for (const kind of ["boss", "backdrop", "card", "head", "index"]) {
  if (only && !only.has(kind) || !existsSync(join(folder, kind))) continue;
  for (const file of readdirSync(join(folder, kind)).sort()) {
    const match = file.match(/^([A-Za-z0-9_-]{1,40})\.(webp|json)$/u);
    if (match && (kind === "index") === (match[2] === "json")) files.push({ kind, name: match[1], path: join(folder, kind, file) });
  }
}
if ((!only || only.has("index")) && existsSync(join(folder, "trial-art.json"))) {
  files.push({ kind: "index", name: "trial-art", path: join(folder, "trial-art.json") });
}
let sent = 0; let failed = 0; let bytes = 0;
for (const { kind, name, path } of files) {
  const body = readFileSync(path);
  bytes += body.length;
  if (dryRun) { console.log(`${kind}/${name} ${body.length} bytes (not sent)`); continue; }
  const response = await fetch(`${API}/admin/sim-art/${kind}/${name}`, {
    method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": kind === "index" ? "application/json" : "image/webp" }, body,
  });
  const answer = await response.json().catch(() => ({}));
  if (response.ok) sent += 1; else { failed += 1; console.error(`${kind}/${name} ${response.status}: ${answer.error || "failed"}`); }
}
console.log(`${dryRun ? "would send" : "sent"} ${dryRun ? files.length : sent} of ${files.length} files, ${(bytes / 1024 / 1024).toFixed(1)} MB${failed ? `, ${failed} failed` : ""}`);
process.exitCode = failed ? 1 : 0;
