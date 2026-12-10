// aLogs' approved plug-ins (/api/plugins/...): only the list, its signature and versioned downloads, read-only.
import assert from "node:assert/strict";
import test from "node:test";

import worker from "../src/index.js";

function env(objects) {
  const reads = [];
  const entry = (key) => {
    reads.push(key);
    if (!objects.has(key)) return null;
    const text = objects.get(key);
    return { body: new Blob([text]).stream(), size: text.length, httpEtag: '"e1"', text: async () => text };
  };
  return {
    reads,
    PUBLIC_SITE_ORIGIN: "https://aniilogs.app",
    CONTENT: {
      async get(key) { return entry(key); },
      async head(key) { return entry(key); },
      async put() { throw new Error("no writes"); },
    },
  };
}

const objects = new Map([
  ["plugins/approved.json", '{"format":1,"issued":1,"plugins":[]}'],
  ["plugins/approved.json.sig", "c2ln"],
  ["plugins/sanctum/sanctum-1.0.0.zip", "PK-zip"],
]);

test("serves the list, its signature and a download", async () => {
  const e = env(objects);
  let res = await worker.fetch(new Request("https://aniilogs.app/api/plugins/approved.json"), e, {});
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(res.headers.get("cache-control"), "public, max-age=300");
  assert.equal(await res.text(), objects.get("plugins/approved.json"));
  res = await worker.fetch(new Request("https://aniilogs.app/api/plugins/approved.json.sig"), e, {});
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "c2ln");
  res = await worker.fetch(new Request("https://aniilogs.app/api/plugins/sanctum/sanctum-1.0.0.zip"), e, {});
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/zip");
  assert.match(res.headers.get("cache-control"), /immutable/u);
  res = await worker.fetch(new Request("https://aniilogs.app/api/plugins/sanctum/sanctum-1.0.0.zip", { method: "HEAD" }), e, {});
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-length"), "6");
});

test("nothing else under plugins/, nothing outside it, no writes", async () => {
  const e = env(objects);
  for (const path of ["/api/plugins/", "/api/plugins/other.json", "/api/plugins/sanctum/notes.txt",
    "/api/plugins/Sanctum/sanctum-1.0.0.zip", "/api/plugins/sanctum/sanctum-1.0.zip", "/api/plugins/a/b/c-1.0.0.zip"]) {
    const res = await worker.fetch(new Request(`https://aniilogs.app${path}`), e, {});
    assert.equal(res.status, 404, path);
  }
  assert.ok(e.reads.every((key) => key.startsWith("plugins/")), e.reads.join(", "));
  const res = await worker.fetch(new Request("https://aniilogs.app/api/plugins/approved.json", { method: "PUT", body: "x" }), e, {});
  assert.equal(res.status, 405);
  const missing = await worker.fetch(new Request("https://aniilogs.app/api/plugins/sanctum/sanctum-9.9.9.zip"), e, {});
  assert.equal(missing.status, 404);
});
