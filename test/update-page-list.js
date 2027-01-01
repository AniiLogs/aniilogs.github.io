import { readdirSync } from "node:fs";

// The pages of the game updates (public/updates/<build>/index.html), oldest first, found by their folders.
export const UPDATE_PAGES = readdirSync(new URL("../public/updates/", import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^\d+$/u.test(entry.name))
  .map((entry) => `updates/${entry.name}/index.html`).sort();
