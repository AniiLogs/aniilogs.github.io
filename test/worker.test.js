import assert from "node:assert/strict";
import test from "node:test";

import {
  administratorAccountAllowed,
  browserWriteAllowed,
  developerAccountAllowed,
  parseCookies,
  progressPayload,
  safeClientReturnTo,
  safeReturnTo,
  sameOriginWrite,
  validShareSelection,
} from "../src/index.js";
import worker from "../src/index.js";

async function tokenHash(token) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return Buffer.from(digest).toString("base64url");
}

async function authenticatedTestDatabase() {
  const tokens = { owner: "o".repeat(48), other: "x".repeat(48), admin: "a".repeat(48) };
  const discordIds = { owner: "111111111111111111", other: "222222222222222222", admin: "555555555555555555" };
  const sessions = new Map([
    [await tokenHash(tokens.owner), discordIds.owner],
    [await tokenHash(tokens.other), discordIds.other],
    [await tokenHash(tokens.admin), discordIds.admin],
  ]);
  const profiles = new Map([
    [discordIds.owner, { displayName: "Owner", bio: null, isPublic: 1, updatedAt: 1 }],
    [discordIds.other, { displayName: "Other", bio: null, isPublic: 0, updatedAt: 1 }],
  ]);
  const progress = new Map();
  const shares = new Map();
  const handoffs = new Set([discordIds.owner, discordIds.other]);
  const previewHandoffs = new Map();
  const developers = new Set();
  const developerRoles = new Map();
  const accounts = new Map([
    [discordIds.owner, { discordId: discordIds.owner, discordUsername: "owner", discordGlobalName: "Owner", discordAvatarHash: null }],
    [discordIds.other, { discordId: discordIds.other, discordUsername: "other", discordGlobalName: "Other", discordAvatarHash: null }],
    [discordIds.admin, { discordId: discordIds.admin, discordUsername: "admin", discordGlobalName: "Admin", discordAvatarHash: null }],
  ]);
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              if (sql.includes("FROM sessions")) {
                const discordId = sessions.get(values[0]);
                if (!discordId) return null;
                const account = accounts.get(discordId);
                const profile = profiles.get(discordId);
                return { ...account, displayName: profile?.displayName, isPublic: profile?.isPublic, expiresAt: Math.floor(Date.now() / 1000) + 3600 };
              }
              if (sql.startsWith("SELECT revision, data_json")) {
                const row = progress.get(values[0]);
                return row ? { revision: row.revision, dataJson: row.dataJson, updatedAt: row.updatedAt } : null;
              }
              if (sql.startsWith("SELECT revision, updated_at")) {
                const row = progress.get(values[0]);
                return row ? { revision: row.revision, updatedAt: row.updatedAt } : null;
              }
              if (sql.startsWith("SELECT display_name")) return profiles.get(values[0]) || null;
              if (sql.includes("FROM developer_roles")) return developers.has(values[0]) ? { discordId: values[0], role: developerRoles.get(values[0]) || "developer" } : null;
              if (sql.includes("FROM auth_handoffs") && sql.includes("WHERE handoff_hash = ?")) {
                return previewHandoffs.get(values[0]) || null;
              }
              if (sql.startsWith("SELECT selection_json")) {
                const row = shares.get(values[0]);
                return row ? { selectionJson: row.selectionJson, expiresAt: row.expiresAt } : null;
              }
              throw new Error(`Unexpected first: ${sql}`);
            },
            async run() {
              if (sql.startsWith("INSERT INTO progress_snapshots")) {
                const prior = progress.get(values[0]);
                progress.set(values[0], { revision: (prior?.revision || 0) + 1, dataJson: values[1], updatedAt: values[3] });
                return { meta: { changes: 1 } };
              }
              if (sql.startsWith("INSERT INTO developer_roles")) {
                developers.add(values[0]);
                if (sql.includes("role,")) developerRoles.set(values[0], values[1]);
                return { meta: { changes: 1 } };
              }
              if (sql.startsWith("INSERT INTO auth_handoffs")) {
                previewHandoffs.set(values[0], { discordId: values[1], expiresAt: values[3] });
                return { meta: { changes: 1 } };
              }
              if (sql.startsWith("DELETE FROM auth_handoffs WHERE handoff_hash = ? AND expires_at > ?")) {
                const row = previewHandoffs.get(values[0]);
                if (!row || row.expiresAt <= values[1]) return { meta: { changes: 0 } };
                previewHandoffs.delete(values[0]);
                return { meta: { changes: 1 } };
              }
              if (sql === "DELETE FROM developer_roles WHERE discord_id = ?") {
                const changed = developers.delete(values[0]);
                developerRoles.delete(values[0]);
                return { meta: { changes: changed ? 1 : 0 } };
              }
              if (sql.startsWith("UPDATE profiles SET")) {
                profiles.set(values[3], { displayName: values[0], bio: values[1], isPublic: 0, updatedAt: values[2] });
                return { meta: { changes: 1 } };
              }
              if (sql === "DELETE FROM map_shares WHERE expires_at <= ?") {
                for (const [id, row] of shares) if (row.expiresAt <= values[0]) shares.delete(id);
                return { meta: { changes: 0 } };
              }
              if (sql.startsWith("INSERT OR IGNORE INTO map_shares")) {
                if (shares.has(values[0])) return { meta: { changes: 0 } };
                shares.set(values[0], { creatorDiscordId: values[1], selectionJson: values[2], expiresAt: values[4] });
                return { meta: { changes: 1 } };
              }
              if (sql === "DELETE FROM map_shares WHERE share_id = ?") {
                const changed = shares.delete(values[0]);
                return { meta: { changes: changed ? 1 : 0 } };
              }
              if (sql === "DELETE FROM auth_handoffs WHERE discord_id = ?") {
                const changed = handoffs.delete(values[0]);
                return { meta: { changes: changed ? 1 : 0 } };
              }
              if (sql === "DELETE FROM map_shares WHERE creator_discord_id = ?") {
                let changes = 0;
                for (const [id, row] of shares) {
                  if (row.creatorDiscordId === values[0]) {
                    shares.delete(id);
                    changes += 1;
                  }
                }
                return { meta: { changes } };
              }
              if (sql === "DELETE FROM progress_snapshots WHERE discord_id = ?") {
                const changed = progress.delete(values[0]);
                return { meta: { changes: changed ? 1 : 0 } };
              }
              if (sql === "DELETE FROM profiles WHERE discord_id = ?") {
                const changed = profiles.delete(values[0]);
                return { meta: { changes: changed ? 1 : 0 } };
              }
              if (sql === "DELETE FROM sessions WHERE discord_id = ?") {
                let changes = 0;
                for (const [hash, discordId] of sessions) {
                  if (discordId === values[0]) {
                    sessions.delete(hash);
                    changes += 1;
                  }
                }
                return { meta: { changes } };
              }
              if (sql === "DELETE FROM users WHERE discord_id = ?") {
                const changed = accounts.delete(values[0]);
                return { meta: { changes: changed ? 1 : 0 } };
              }
              if (sql === "DELETE FROM leaderboard_tokens WHERE discord_id = ?"
                || sql === "DELETE FROM leaderboard_submissions WHERE discord_id = ?"
                || sql === "UPDATE leaderboard_submissions SET sent_by = NULL WHERE sent_by = ?"
                || sql === "DELETE FROM game_characters WHERE discord_id = ?"
                || sql === "DELETE FROM interlink_presence WHERE discord_id = ?"
                || sql === "DELETE FROM player_sightings WHERE seen_by = ?"
                || sql === "DELETE FROM sim_teams WHERE discord_id = ?"
                || sql === "DELETE FROM battle_parties WHERE discord_id = ?"
                || sql === "DELETE FROM own_aniimo WHERE discord_id = ?"
                || sql === "DELETE FROM profile_photos WHERE discord_id = ?") {
                return { meta: { changes: 0 } };
              }
              throw new Error(`Unexpected run: ${sql}`);
            },
          };
        },
        async all() {
          if (sql.includes("FROM users") && sql.includes("LEFT JOIN developer_roles")) {
            return { results: [...accounts.values()].map((account) => ({
              discordId: account.discordId,
              discordUsername: account.discordUsername,
              discordGlobalName: account.discordGlobalName,
              grantedDeveloperId: developers.has(account.discordId) ? account.discordId : null,
              grantedRole: developers.has(account.discordId) ? developerRoles.get(account.discordId) || "developer" : null,
            })) };
          }
          throw new Error(`Unexpected all: ${sql}`);
        },
      };
    },
    async batch(statements) {
      return Promise.all(statements.map((statement) => statement.run()));
    },
  };
  return { DB, tokens, discordIds, accounts, sessions, profiles, progress, shares, handoffs, previewHandoffs, developers, developerRoles };
}

function apiRequest(path, token, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("origin", "https://aniilogs.github.io");
  if (token) headers.set("authorization", `Bearer ${token}`);
  return new Request(`https://api.aniilogs.example${path}`, { ...options, headers });
}

test("safeReturnTo accepts same-origin paths", () => {
  assert.equal(safeReturnTo("/map?zone=idyll#markers"), "/map?zone=idyll#markers");
});
test("safeReturnTo rejects external and protocol-relative redirects", () => {
  assert.equal(safeReturnTo("https://example.com"), "/");
  assert.equal(safeReturnTo("//example.com/path"), "/");
  assert.equal(safeReturnTo("\\example.com"), "/");
});

test("safeClientReturnTo is pinned to the configured public site origin", () => {
  const request = new Request("https://api.aniilogs.example/api/auth/discord/start");
  const env = { PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io" };
  assert.equal(
    safeClientReturnTo("https://aniilogs.github.io/explorer/?map=idyll", request, env),
    "https://aniilogs.github.io/explorer/?map=idyll",
  );
  assert.equal(
    safeClientReturnTo("https://evil.example/steal", request, env),
    "https://aniilogs.github.io/",
  );
});

test("parseCookies preserves values containing equals signs", () => {
  assert.deepEqual(parseCookies("a=one; session=abc==; theme=dark"), {
    a: "one",
    session: "abc==",
    theme: "dark",
  });
});

test("developer and administrator bootstrap allowlists are exact Discord IDs", () => {
  const env = {
    DEVELOPER_DISCORD_IDS: "111111111111111111, 222222222222222222",
    ADMIN_DISCORD_IDS: "333333333333333333",
  };
  assert.equal(developerAccountAllowed("111111111111111111", env), true);
  assert.equal(developerAccountAllowed("333333333333333333", env), true);
  assert.equal(administratorAccountAllowed("333333333333333333", env), true);
  assert.equal(administratorAccountAllowed("111111111111111111", env), false);
  assert.equal(developerAccountAllowed("111", env), false);
});

test("state-changing requests require an explicit same-origin browser origin", () => {
  assert.equal(sameOriginWrite(new Request("https://aniilogs.example/api/progress", {
    method: "PUT",
    headers: { origin: "https://aniilogs.example", "sec-fetch-site": "same-origin" },
  })), true);
  assert.equal(sameOriginWrite(new Request("https://aniilogs.example/api/progress", {
    method: "PUT",
    headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
  })), false);
  assert.equal(sameOriginWrite(new Request("https://aniilogs.example/api/progress", {
    method: "PUT",
  })), false);
});

test("cross-origin writes allow only the configured GitHub Pages origin", () => {
  const env = { PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io" };
  assert.equal(browserWriteAllowed(new Request("https://api.aniilogs.example/api/progress", {
    method: "PUT",
    headers: { origin: "https://aniilogs.github.io", "sec-fetch-site": "cross-site" },
  }), env), true);
  assert.equal(browserWriteAllowed(new Request("https://api.aniilogs.example/api/progress", {
    method: "PUT",
    headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
  }), env), false);
});

test("only private administrators can grant and revoke developer access", async () => {
  const state = await authenticatedTestDatabase();
  const env = {
    DB: state.DB,
    PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io",
    ADMIN_DISCORD_IDS: state.discordIds.owner,
  };
  const grant = await worker.fetch(apiRequest(`/api/admin/developers/${state.discordIds.other}`, state.tokens.owner, {
    method: "PUT",
    body: "{}",
  }), env);
  assert.equal(grant.status, 200);
  assert.equal(state.developers.has(state.discordIds.other), true);

  const otherAccount = await worker.fetch(apiRequest("/api/auth/me", state.tokens.other), env);
  const otherPayload = await otherAccount.json();
  assert.equal(otherPayload.account.developerModeAvailable, true);
  assert.equal(otherPayload.account.developerAdminAvailable, false);

  const denied = await worker.fetch(apiRequest(`/api/admin/developers/${state.discordIds.owner}`, state.tokens.other, {
    method: "PUT",
    body: "{}",
  }), env);
  assert.equal(denied.status, 403);

  const ownerRevoke = await worker.fetch(apiRequest(`/api/admin/developers/${state.discordIds.owner}`, state.tokens.owner, {
    method: "DELETE",
    body: "{}",
  }), env);
  assert.equal(ownerRevoke.status, 403);
  const ownerAccount = await worker.fetch(apiRequest("/api/auth/me", state.tokens.owner), env);
  assert.equal((await ownerAccount.json()).account.developerAdminAvailable, true);

  const revoke = await worker.fetch(apiRequest(`/api/admin/developers/${state.discordIds.other}`, state.tokens.owner, {
    method: "DELETE",
    body: "{}",
  }), env);
  assert.equal(revoke.status, 200);
  assert.equal(state.developers.has(state.discordIds.other), false);
});

test("roles: testers cannot manage roles, administrators grant only the developer role, only the owner grants administrator", async () => {
  const state = await authenticatedTestDatabase();
  const env = { DB: state.DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io", ADMIN_DISCORD_IDS: state.discordIds.owner };
  const me = async (token) => (await (await worker.fetch(apiRequest("/api/auth/me", token), env)).json()).account;
  const call = (token, path, method, body = {}) => worker.fetch(apiRequest(path, token, method === "GET" ? {} : { method, body: JSON.stringify(body) }), env);
  const third = "444444444444444444";

  // A player has no access at all.
  assert.equal((await me(state.tokens.other)).role, "player");
  assert.equal((await call(state.tokens.other, "/api/admin/developers", "GET")).status, 403);

  // The owner grants the administrator role (only the owner can).
  assert.deepEqual((await me(state.tokens.owner)).permissions, ["roles.grant.developer", "roles.grant.administrator", "logs.read", "logs.clear", "beta.manage", "accounts.transfer", "runs.delete", "menu.trust", "runs.hold"]);
  assert.equal((await call(state.tokens.owner, `/api/admin/developers/${state.discordIds.admin}`, "PUT", { role: "administrator" })).status, 200);
  const admin = await me(state.tokens.admin);
  assert.equal(admin.role, "administrator");
  assert.equal(admin.developerModeAvailable, true);
  assert.deepEqual(admin.permissions, ["roles.grant.developer", "logs.read", "accounts.transfer"]);

  // An administrator grants and revokes the developer role...
  assert.equal((await call(state.tokens.admin, `/api/admin/developers/${state.discordIds.other}`, "PUT")).status, 200);
  const tester = await me(state.tokens.other);
  assert.equal(tester.role, "developer");
  assert.equal(tester.developerModeAvailable, true);
  assert.deepEqual(tester.permissions, []);
  assert.equal((await call(state.tokens.admin, "/api/admin/developers", "GET")).status, 200);
  // ...but can't grant administrator, demote or remove an administrator (itself included), or touch the owner.
  for (const [path, method, body] of [
    [`/api/admin/developers/${third}`, "PUT", { role: "administrator" }],
    [`/api/admin/developers/${state.discordIds.other}`, "PUT", { role: "administrator" }],
    [`/api/admin/developers/${state.discordIds.admin}`, "PUT", { role: "developer" }],
    [`/api/admin/developers/${state.discordIds.admin}`, "DELETE"],
    [`/api/admin/developers/${state.discordIds.owner}`, "DELETE"],
  ]) assert.equal((await call(state.tokens.admin, path, method, body)).status, 403, `${method} ${path} ${JSON.stringify(body)}`);
  assert.equal(state.developerRoles.get(state.discordIds.other), "developer");
  assert.equal(state.developerRoles.get(state.discordIds.admin), "administrator");
  assert.equal(state.developers.has(third), false);

  // A tester with Developer Mode can't see, list, grant or revoke anything.
  for (const [path, method, body] of [
    ["/api/admin/developers", "GET"], [`/api/admin/developers/${third}`, "PUT"],
    [`/api/admin/developers/${third}`, "PUT", { role: "administrator" }], [`/api/admin/developers/${state.discordIds.other}`, "DELETE"],
  ]) {
    const response = await call(state.tokens.other, path, method, body);
    assert.equal(response.status, 403, `${method} ${path}`);
    assert.equal((await response.json()).error, "Role management access required.");
  }
  assert.equal(state.developers.has(third), false);

  // Unknown roles are refused; the administrator revokes the tester; the owner removes the administrator.
  assert.equal((await call(state.tokens.owner, `/api/admin/developers/${third}`, "PUT", { role: "owner" })).status, 400);
  assert.equal((await call(state.tokens.admin, `/api/admin/developers/${state.discordIds.other}`, "DELETE")).status, 200);
  assert.equal((await me(state.tokens.other)).role, "player");
  assert.equal((await call(state.tokens.owner, `/api/admin/developers/${state.discordIds.admin}`, "DELETE")).status, 200);
  assert.equal((await me(state.tokens.admin)).role, "player");
});

test("before migration 0026 adds the role column, testers keep developer access and only the administrator grant waits", async () => {
  const state = await authenticatedTestDatabase();
  // A database without developer_roles.role: any query naming the column fails the way D1 does.
  const DB = {
    ...state.DB,
    prepare(sql) {
      if (/developer_roles/u.test(sql) && /\brole\b/u.test(sql.replace(/developer_roles/gu, ""))) {
        const fail = async () => { throw new Error("D1_ERROR: no such column: role: SQLITE_ERROR"); };
        return { bind: () => ({ first: fail, run: fail, all: fail }), all: fail };
      }
      return state.DB.prepare(sql);
    },
  };
  const env = { DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io", ADMIN_DISCORD_IDS: state.discordIds.owner };
  const me = async (token) => (await (await worker.fetch(apiRequest("/api/auth/me", token), env)).json()).account;
  state.developers.add(state.discordIds.other);
  assert.equal((await me(state.tokens.other)).role, "developer");
  assert.equal((await me(state.tokens.other)).developerModeAvailable, true);
  const list = await worker.fetch(apiRequest("/api/admin/developers", state.tokens.owner), env);
  assert.equal(list.status, 200);
  assert.equal((await list.json()).accounts.find((row) => row.discordId === state.discordIds.other).role, "developer");
  const grant = (body) => worker.fetch(apiRequest(`/api/admin/developers/${state.discordIds.admin}`, state.tokens.owner, { method: "PUT", body: JSON.stringify(body) }), env);
  assert.equal((await grant({ role: "administrator" })).status, 503);
  assert.equal((await grant({})).status, 200);
  assert.equal((await me(state.tokens.admin)).role, "developer");
});

test("role managers list bounded Discord logins with each account's role", async () => {
  const state = await authenticatedTestDatabase();
  const env = {
    DB: state.DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io",
    ADMIN_DISCORD_IDS: state.discordIds.owner,
  };
  const unauthenticated = await worker.fetch(apiRequest("/api/admin/developers", null), env);
  assert.equal(unauthenticated.status, 403);
  const ordinary = await worker.fetch(apiRequest("/api/admin/developers", state.tokens.other), env);
  assert.equal(ordinary.status, 403);
  state.developers.add(state.discordIds.other);
  const developer = await worker.fetch(apiRequest("/api/admin/developers", state.tokens.other), env);
  assert.equal(developer.status, 403);
  state.developers.add(state.discordIds.admin);
  state.developerRoles.set(state.discordIds.admin, "administrator");
  for (const token of [state.tokens.owner, state.tokens.admin]) {
    const response = await worker.fetch(apiRequest("/api/admin/developers", token), env);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.truncated, false);
    assert.deepEqual(payload.accounts, [
      {
        discordId: state.discordIds.owner, discordUsername: "owner", discordGlobalName: "Owner",
        developerModeAvailable: true, developerAdminAvailable: true, role: "owner",
      },
      {
        discordId: state.discordIds.other, discordUsername: "other", discordGlobalName: "Other",
        developerModeAvailable: true, developerAdminAvailable: false, role: "developer",
      },
      {
        discordId: state.discordIds.admin, discordUsername: "admin", discordGlobalName: "Admin",
        developerModeAvailable: true, developerAdminAvailable: false, role: "administrator",
      },
    ]);
    assert.equal("sessionHash" in payload.accounts[0], false);
    assert.equal("bio" in payload.accounts[0], false);
  }
});

test("developer preview ticket requires Discord developer role and service bridge secret", async () => {
  const state = await authenticatedTestDatabase();
  const base = { DB: state.DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io" };
  const request = (token) => apiRequest("/api/dev-preview/ticket", token, { method: "POST" });
  assert.equal((await worker.fetch(request(state.tokens.owner), base)).status, 503);
  const env = { ...base, QA_BRIDGE_SECRET: "s".repeat(48) };
  assert.equal((await worker.fetch(request(state.tokens.other), env)).status, 403);
  const adminEnv = { ...env, ADMIN_DISCORD_IDS: state.discordIds.owner };
  const issued = await worker.fetch(request(state.tokens.owner), adminEnv);
  assert.equal(issued.status, 200);
  const payload = await issued.json();
  assert.equal(payload.launchUrl, "https://aniilogs-renderer-qa-3634150.pages.dev/qa/current3634150/redeem");
  assert.equal(payload.expiresInSeconds, 60);
  assert.equal(payload.ticket.includes(state.tokens.owner), false);
  state.developers.add(state.discordIds.other);
  assert.equal((await worker.fetch(request(state.tokens.other), env)).status, 200);
  const evil = new Request("https://api.aniilogs.example/api/dev-preview/ticket", {
    method: "POST", headers: { origin: "https://evil.example", authorization: `Bearer ${state.tokens.owner}` },
  });
  assert.equal((await worker.fetch(evil, adminEnv)).status, 403);
});

test("isolated QA project redeems one-time ticket server-to-server without public asset route", async () => {
  const state = await authenticatedTestDatabase();
  const env = {
    DB: state.DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io",
    ADMIN_DISCORD_IDS: state.discordIds.owner, QA_BRIDGE_SECRET: "s".repeat(48),
  };
  const issue = await worker.fetch(apiRequest("/api/dev-preview/ticket", state.tokens.owner, { method: "POST" }), env);
  const { ticket } = await issue.json();
  assert.match(ticket, /^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/u);
  const wrongExchange = await worker.fetch(apiRequest("/api/auth/exchange", null, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ handoff: ticket }),
  }), env);
  assert.equal(wrongExchange.status, 400);
  const redeem = (secret = env.QA_BRIDGE_SECRET) => {
    const headers = { authorization: `Bearer ${secret}`, "content-type": "application/json" };
    return new Request("https://api.aniilogs.example/api/dev-preview/redeem", {
      method: "POST", headers, body: JSON.stringify({ ticket }),
    });
  };
  assert.equal((await worker.fetch(redeem("incorrect"), env)).status, 403);
  const accepted = await worker.fetch(redeem(), env);
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).discordId, state.discordIds.owner);
  assert.equal((await worker.fetch(redeem(), env)).status, 403);
  assert.equal((await worker.fetch(apiRequest("/api/content/releases/3535596/qa/pawney/prismana/review.html", null), env)).status, 404);

  const grant = await worker.fetch(apiRequest("/api/dev-preview/ticket", state.tokens.owner, { method: "POST" }), env);
  const secondTicket = (await grant.json()).ticket;
  env.ADMIN_DISCORD_IDS = "";
  const revoked = await worker.fetch(new Request("https://api.aniilogs.example/api/dev-preview/redeem", {
    method: "POST", headers: { authorization: `Bearer ${env.QA_BRIDGE_SECRET}`, "content-type": "application/json" },
    body: JSON.stringify({ ticket: secondTicket }),
  }), env);
  assert.equal(revoked.status, 403);
});
test("API preflights expose CORS only to the exact configured site", async () => {
  const env = { PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io" };
  const allowed = await worker.fetch(new Request("https://api.aniilogs.example/api/progress", {
    method: "OPTIONS",
    headers: { origin: "https://aniilogs.github.io" },
  }), env);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://aniilogs.github.io");
  assert.match(allowed.headers.get("access-control-allow-headers") || "", /authorization/u);

  const denied = await worker.fetch(new Request("https://api.aniilogs.example/api/progress", {
    method: "OPTIONS",
    headers: { origin: "https://evil.example" },
  }), env);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
});

test("release content is served from the private R2 binding without directory listing", async () => {
  const bytes = new TextEncoder().encode('{"release":3535596}');
  const requestedKeys = [];
  const storedObject = () => ({
    body: bytes,
    size: bytes.byteLength,
    httpEtag: '"test-etag"',
    writeHttpMetadata(headers) {
      headers.set("content-type", "application/json; charset=utf-8");
    },
  });
  const env = {
    PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io",
    CONTENT_RELEASE_ENABLED: "true",
    CONTENT: {
      async get(key) {
        requestedKeys.push(["get", key]);
        return key.endsWith("data/map_site_data.json") ? storedObject() : null;
      },
      async head(key) {
        requestedKeys.push(["head", key]);
        return key.endsWith("data/map_site_data.json") ? storedObject() : null;
      },
    },
  };

  const getResponse = await worker.fetch(new Request(
    "https://api.aniilogs.example/api/content/releases/3535596/data/map_site_data.json",
    { headers: { origin: "https://aniilogs.github.io" } },
  ), env);
  assert.equal(getResponse.status, 200);
  assert.equal(await getResponse.text(), '{"release":3535596}');
  assert.equal(getResponse.headers.get("cache-control"), "public, max-age=60, must-revalidate");
  assert.equal(getResponse.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(requestedKeys[0], ["get", "releases/3535596/data/map_site_data.json"]);

  const headResponse = await worker.fetch(new Request(
    "https://api.aniilogs.example/api/content/releases/3535596/data/map_site_data.json",
    { method: "HEAD" },
  ), env);
  assert.equal(headResponse.status, 200);
  assert.equal(await headResponse.text(), "");
  assert.deepEqual(requestedKeys[1], ["head", "releases/3535596/data/map_site_data.json"]);

  const listingResponse = await worker.fetch(new Request(
    "https://api.aniilogs.example/api/content/releases/3535596/",
  ), env);
  assert.equal(listingResponse.status, 404);
  const traversalResponse = await worker.fetch(new Request(
    "https://api.aniilogs.example/api/content/releases/3535596/data%5Csecret.json",
  ), env);
  assert.equal(traversalResponse.status, 404);
});

test("release content the browser still has is answered with 304, without the file", async () => {
  let cancelled = 0;
  const env = {
    PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io",
    CONTENT_RELEASE_ENABLED: "true",
    CONTENT: {
      async get() {
        const body = new ReadableStream({
          pull(controller) { controller.enqueue(new TextEncoder().encode('{"locale":"ko"}')); controller.close(); },
          cancel() { cancelled += 1; },
        }, { highWaterMark: 0 });
        return { body, size: 15, httpEtag: '"2f3ecf68"', writeHttpMetadata(headers) { headers.set("content-type", "application/json"); } };
      },
      async head() { return { size: 15, httpEtag: '"2f3ecf68"' }; },
    },
  };
  const ask = (tag, method = "GET") => worker.fetch(new Request(
    "https://api.aniilogs.example/api/content/releases/3535596/data/i18n/ko.json",
    { method, headers: { origin: "https://aniilogs.app", ...(tag ? { "if-none-match": tag } : {}) } },
  ), env);
  // the tag as stored, as Cloudflare's compression sends it on, and among others
  for (const tag of ['"2f3ecf68"', 'W/"2f3ecf68"', '"older", W/"2f3ecf68"']) {
    const kept = await ask(tag);
    assert.equal(kept.status, 304, tag);
    assert.equal(await kept.text(), "");
    assert.equal(kept.headers.get("etag"), '"2f3ecf68"');
    assert.equal(kept.headers.get("content-length"), null);
    assert.equal(kept.headers.get("cache-control"), "public, max-age=60, must-revalidate");
    assert.equal(kept.headers.get("access-control-allow-origin"), "*");
  }
  assert.equal(cancelled, 3);
  assert.equal((await ask('W/"2f3ecf68"', "HEAD")).status, 304);
  // another version, or no kept copy: the whole file
  for (const tag of ['W/"older"', '"2f3ecf6"', "*", null]) {
    const whole = await ask(tag);
    assert.equal(whole.status, 200, String(tag));
    assert.equal(await whole.text(), '{"locale":"ko"}');
  }
});

test("release relay rejects private renderer and QA files before reading R2", async () => {
  const requestedKeys = [];
  const env = {
    CONTENT_RELEASE_ENABLED: "true",
    CONTENT: {
      async get(key) {
        requestedKeys.push(["get", key]);
        return { body: new Uint8Array([1]), size: 1 };
      },
      async head(key) {
        requestedKeys.push(["head", key]);
        return { size: 1 };
      },
    },
  };
  const privatePaths = [
    "qa/pawney-geometry/index.html",
    "qa/pawney-game-color-3584014/private-extract/pawney-live-canvas.private.html",
    "qa/pawney-game-color-3584014/tools/source-gbuffer-multidraw-qa.mjs",
    "qa/pawney-game-color-3584014/private-extract/program.wgsl",
    "qa/pawney-game-color-3584014/private-extract/geometry.bin",
    "qa%2Faniimo-10173/private-extract/shader.bin",
    "source-gbuffer-qa.html",
    "media/aniimo/defaultlit-dye.mjs",
    "media/aniimo/pawney/prismana/pawney-prismana-idle-special.glb",
    "media/aniimo/pawney/prismana/authored-runtime/resources/textures/body.png",
    "media/aniimo/prismana/preview.glb",
    "assets/shaders/program.glsl",
    "assets/asset-packages/game.glb",
    "assets/models/private/source.glb",
    "data/release_patch.json.gz",
    "data/i18n/en.private.json",
    "data/aniilog_media.variants.json",
    "data/rarity-manifest.mask-runtime.json",
    "data/rarity-manifest.remote.full-backup.json",
  ];
  for (const method of ["GET", "HEAD"]) {
    for (const path of privatePaths) {
      const response = await worker.fetch(new Request(
        `https://api.aniilogs.example/api/content/releases/3535596/${path}`,
        { method },
      ), env);
      assert.equal(response.status, 404, `${method} ${path}`);
    }
  }
  assert.deepEqual(requestedKeys, []);
});

test("private Pawney game-color QA assets cannot be relayed publicly", async () => {
  const requestedKeys = [];
  const bytes = new Uint8Array([1, 2, 3]);
  const env = {
    CONTENT_RELEASE_ENABLED: "true",
    CONTENT: {
      async get(key) {
        requestedKeys.push(["get", key]);
        return {
          body: bytes,
          size: bytes.byteLength,
          writeHttpMetadata(headers) {
            headers.set("content-type", "application/octet-stream");
            headers.set("content-disposition", "attachment");
          },
        };
      },
      async head(key) {
        requestedKeys.push(["head", key]);
        return { size: bytes.byteLength };
      },
    },
  };
  const root = "https://api.aniilogs.example/api/content/releases/3535596/qa/pawney-game-color-3584014/";
  const contentTypes = new Map([
    ["private-extract/pawney-live-canvas.private.html", "text/html; charset=utf-8"],
    ["private-extract/pawney-live-canvas.private.css", "text/css; charset=utf-8"],
    ["tools/source-gbuffer-multidraw-qa.mjs", "text/javascript; charset=utf-8"],
    ["private-extract/runtime.private.json", "application/json; charset=utf-8"],
    ["private-extract/program.wgsl", "text/plain; charset=utf-8"],
    ["private-extract/texture.dds", "application/octet-stream"],
    ["private-extract/geometry.bin", "application/octet-stream"],
    ["private-extract/texture.dds.gz", "application/octet-stream"],
  ]);
  for (const [path] of contentTypes) {
    const response = await worker.fetch(new Request(`${root}${path}`), env);
    assert.equal(response.status, 404, path);
  }
  const headResponse = await worker.fetch(new Request(`${root}private-extract/geometry.bin`, { method: "HEAD" }), env);
  assert.equal(headResponse.status, 404);
  assert.deepEqual(requestedKeys, []);
});

test("Pawney pilot exception does not expose adjacent QA or private release paths", async () => {
  const requestedKeys = [];
  const env = {
    CONTENT_RELEASE_ENABLED: "true",
    CONTENT: {
      async get(key) {
        requestedKeys.push(key);
        return { body: new Uint8Array([1]), size: 1 };
      },
      async head(key) {
        requestedKeys.push(key);
        return { size: 1 };
      },
    },
  };
  const denied = [
    "qa/pawney-game-color-3584014/",
    "qa/pawney-game-color-3584014/README.md",
    "qa/pawney-game-color-3584014/private-extract/archive.zip",
    "qa/pawney-game-color-3584014/private-extract/%25encoded.bin",
    "qa/pawney-game-color-3584014/source/config.json",
    "qa/pawney-game-color-3584014-extra/private-extract/model.bin",
    "qa/pawney-geometry/private-extract/model.bin",
    "qa/other-preview/private-extract/model.bin",
    "assets/shaders/program.wgsl",
  ];
  for (const method of ["GET", "HEAD"]) {
    for (const path of denied) {
      const response = await worker.fetch(new Request(
        `https://api.aniilogs.example/api/content/releases/3535596/${path}`,
        { method },
      ), env);
      assert.equal(response.status, 404, `${method} ${path}`);
    }
  }
  assert.deepEqual(requestedKeys, []);
});

test("turntable frame URLs require a reviewed matching release manifest", async () => {
  const path = "assets/aniimo-turntables/1002603/sparkling-03/frame-003.webp";
  const manifestKey = "releases/3535596/data/petmanual-artwork-manifest.remote.json";
  const frameKey = `releases/3535596/${path}`;
  const requestedKeys = [];
  const manifest = {
    schema: "aniilogs.private.petmanual-artwork-manifest.v1",
    sourcePackage: 3535596,
    reviewStatus: "approved",
    forms: { "1002603": { formId: 1002603, variants: [{
      id: "sparkling-03",
      style: 3,
      renderVerified: true,
      representativeHash: "a".repeat(64),
      turntable: {
        renderVerified: true,
        transparentBackground: true,
        basePath: "./assets/aniimo-turntables/1002603/sparkling-03",
        frameCount: 36,
        format: "webp",
      },
    }] } },
  };
  const env = {
    CONTENT_RELEASE_ENABLED: "true",
    CONTENT: {
      async get(key) {
        requestedKeys.push(["get", key]);
        if (key === manifestKey) return { body: JSON.stringify(manifest) };
        if (key === frameKey) return { body: new Uint8Array([1]), size: 1 };
        return null;
      },
      async head(key) {
        requestedKeys.push(["head", key]);
        return key === frameKey ? { size: 1 } : null;
      },
    },
  };
  const url = `https://api.aniilogs.example/api/content/releases/3535596/${path}`;
  manifest.reviewStatus = "staged-unapproved";
  assert.equal((await worker.fetch(new Request(url), env)).status, 404);
  assert.deepEqual(requestedKeys, [["get", manifestKey]]);

  requestedKeys.length = 0;
  manifest.reviewStatus = "approved";
  assert.equal((await worker.fetch(new Request(url), env)).status, 200);
  assert.deepEqual(requestedKeys, [["get", manifestKey], ["get", frameKey]]);

  requestedKeys.length = 0;
  assert.equal((await worker.fetch(new Request(url, { method: "HEAD" }), env)).status, 200);
  assert.deepEqual(requestedKeys, [["get", manifestKey], ["head", frameKey]]);

  requestedKeys.length = 0;
  const outOfRange = url.replace("frame-003", "frame-036");
  assert.equal((await worker.fetch(new Request(outOfRange), env)).status, 404);
  assert.deepEqual(requestedKeys, [["get", manifestKey]]);
});

test("release relay preserves reviewed data, image, video, and model outputs", async () => {
  const requestedKeys = [];
  const env = {
    CONTENT_RELEASE_ENABLED: "true",
    CONTENT: {
      async get(key) {
        requestedKeys.push(["get", key]);
        return { body: new Uint8Array([1]), size: 1 };
      },
      async head(key) {
        requestedKeys.push(["head", key]);
        return { size: 1 };
      },
    },
  };
  const publicPaths = [
    "data/aniilog_data.json",
    "data/rarity-manifest.remote.json",
    "data/team_builder_data.json",
    "data/i18n/en.json",
    "data/maps/country-of-time.json",
    "assets/icons/aniimo.png",
    "assets/aniimo-videos/1001100.mp4",
    "assets/aniimo-moves/1001100.avif",
    "data/aniimo_moves.json",
    "assets/models/1005100/emberpup-body-common-rigged-full.glb",
    "media/aniimo/petmanual/1002603/common.mp4",
  ];
  for (const method of ["GET", "HEAD"]) {
    for (const path of publicPaths) {
      const response = await worker.fetch(new Request(
        `https://api.aniilogs.example/api/content/releases/3535596/${path}`,
        { method },
      ), env);
      assert.equal(response.status, 200, `${method} ${path}`);
    }
  }
  assert.deepEqual(requestedKeys, [
    ...publicPaths.map((path) => ["get", `releases/3535596/${path}`]),
    ...publicPaths.map((path) => ["head", `releases/3535596/${path}`]),
  ]);
});

test("release video content receives a safe MP4 type when R2 metadata is absent", async () => {
  const bytes = new Uint8Array([0, 0, 0, 24]);
  const env = {
    PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io",
    CONTENT_RELEASE_ENABLED: "true",
    CONTENT: {
      async get(key) {
        return key.endsWith("assets/aniimo-videos/1001100.mp4")
          ? { body: bytes, size: bytes.byteLength }
          : null;
      },
    },
  };
  const response = await worker.fetch(new Request(
    "https://api.aniilogs.example/api/content/releases/3535596/assets/aniimo-videos/1001100.mp4",
  ), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "video/mp4");
  assert.equal(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.match(response.headers.get("content-security-policy") || "", /media-src/u);
});

test("the AniiLogs cards' small films are handed out as pictures the browser may keep, their list as one it asks for again", async () => {
  const bytes = new Uint8Array([0, 0, 0, 32]);
  const env = { CONTENT_RELEASE_ENABLED: "true", CONTENT: { async get() { return { body: bytes, size: bytes.byteLength }; } } };
  const answer = (path) => worker.fetch(new Request(`https://api.aniilogs.example/api/content/releases/3535596/${path}`, { headers: { origin: "https://aniilogs.app" } }), env);
  const film = await answer("assets/aniimo-moves/1001100.avif");
  assert.deepEqual([film.status, film.headers.get("content-type"), film.headers.get("cache-control"), film.headers.get("access-control-allow-origin")],
    [200, "image/avif", "public, max-age=31536000, immutable", "*"]);
  const list = await answer("data/aniimo_moves.json");
  assert.deepEqual([list.status, list.headers.get("cache-control")], [200, "public, max-age=60, must-revalidate"]);
  for (const path of ["assets/dev/1001100.avif", "private/1001100.avif", "data/1001100.avif"]) assert.equal((await answer(path)).status, 404, path);
});

test("release map shards fall back to the reviewed asset release", async () => {
  const bytes = new TextEncoder().encode('{"items":[1],"spawns":[2]}');
  const requestedKeys = [];
  const env = {
    CONTENT_RELEASE_ENABLED: "true",
    CONTENT: {
      async get(key) {
        requestedKeys.push(key);
        return key === "releases/3509129/data/maps/country-of-time.json"
          ? { body: bytes, size: bytes.byteLength }
          : null;
      },
    },
  };
  const response = await worker.fetch(new Request(
    "https://api.aniilogs.example/api/content/releases/3535596/data/maps/country-of-time.json",
  ), env);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '{"items":[1],"spawns":[2]}');
  assert.deepEqual(requestedKeys, [
    "releases/3535596/data/maps/country-of-time.json",
    "releases/3509129/data/maps/country-of-time.json",
  ]);
});

test("release model output falls back to the reviewed asset release", async () => {
  const path = "assets/models/1005100/emberpup-body-common-rigged-full.glb";
  const requestedKeys = [];
  const env = {
    CONTENT_RELEASE_ENABLED: "true",
    CONTENT: {
      async get(key) {
        requestedKeys.push(key);
        return key === `releases/3509129/${path}`
          ? { body: new Uint8Array([1]), size: 1 }
          : null;
      },
    },
  };
  const response = await worker.fetch(new Request(
    `https://api.aniilogs.example/api/content/releases/3535596/${path}`,
  ), env);
  assert.equal(response.status, 200);
  assert.deepEqual(requestedKeys, [
    `releases/3535596/${path}`,
    `releases/3509129/${path}`,
  ]);
});

test("release content fails closed until an audited snapshot is explicitly enabled", async () => {
  let reads = 0;
  const response = await worker.fetch(new Request(
    "https://api.aniilogs.example/api/content/releases/3535596/data/map_site_data.json",
  ), {
    CONTENT: {
      async get() {
        reads += 1;
        return null;
      },
    },
  });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Release content is unavailable pending review.", code: "release_content_is_unavailable_pending_review" });
  assert.equal(reads, 0);
});

test("Discord handoffs are one-time and mint an owner session", async () => {
  const handoff = "h".repeat(48);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(handoff)));
  const handoffHash = Buffer.from(digest).toString("base64url");
  const state = {
    handoff: { handoffHash, discordId: "123456789012345678", expiresAt: Math.floor(Date.now() / 1000) + 120 },
    sessions: [],
  };
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              if (!sql.startsWith("SELECT discord_id AS discordId")) throw new Error(`Unexpected first: ${sql}`);
              if (!state.handoff || values[0] !== state.handoff.handoffHash) return null;
              return { discordId: state.handoff.discordId, expiresAt: state.handoff.expiresAt };
            },
            async run() {
              if (sql === "DELETE FROM auth_handoffs WHERE handoff_hash = ?") {
                if (!state.handoff || values[0] !== state.handoff.handoffHash) return { meta: { changes: 0 } };
                state.handoff = null;
                return { meta: { changes: 1 } };
              }
              if (sql.startsWith("INSERT INTO sessions")) {
                state.sessions.push(values);
                return { meta: { changes: 1 } };
              }
              if (sql === "DELETE FROM sessions WHERE expires_at <= ?") return { meta: { changes: 0 } };
              throw new Error(`Unexpected run: ${sql}`);
            },
          };
        },
      };
    },
  };
  const env = { DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io" };
  const makeRequest = () => new Request("https://api.aniilogs.example/api/auth/exchange", {
    method: "POST",
    headers: { origin: "https://aniilogs.github.io", "content-type": "application/json" },
    body: JSON.stringify({ handoff }),
  });
  const response = await worker.fetch(makeRequest(), env);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.match(payload.token, /^[A-Za-z0-9_-]{32,256}$/u);
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0][1], "123456789012345678");

  const replay = await worker.fetch(makeRequest(), env);
  assert.equal(replay.status, 401);
});

test("progressPayload accepts the bounded browser snapshot shape", () => {
  assert.deepEqual(progressPayload({
    tracking: [{ id: "timer-1" }],
    completed: ["aniimo:1001100:standard"],
    preferences: { theme: "idyll" },
  }), {
    schemaVersion: 1,
    tracking: [{ id: "timer-1" }],
    completed: ["aniimo:1001100:standard"],
    preferences: { theme: "idyll" },
  });
});

test("progressPayload rejects malformed completion data", () => {
  assert.equal(progressPayload({ tracking: [], completed: [42], preferences: {} }), null);
});

test("validShareSelection accepts the compact map payload and rejects object groups", () => {
  assert.equal(validShareSelection({ m: "country-of-time", g: [["item-1"], ["item-2", "s", ["spawn-1"]]] }), true);
  assert.equal(validShareSelection({ m: "country-of-time", g: [{ i: "item-1" }] }), false);
});

test("cloud progress writes and reads only the authenticated owner snapshot", async () => {
  const state = await authenticatedTestDatabase();
  const env = { DB: state.DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io" };
  const snapshot = { tracking: [{ id: "owner-timer" }], completed: ["aniimo:1001100:standard"], preferences: { theme: "idyll" } };
  const put = await worker.fetch(apiRequest("/api/progress", state.tokens.owner, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ progress: snapshot }),
  }), env);
  assert.equal(put.status, 200);
  assert.equal((await put.json()).revision, 1);

  const other = await worker.fetch(apiRequest("/api/progress", state.tokens.other), env);
  assert.deepEqual(await other.json(), { revision: 0, progress: null, updatedAt: null });
  const owner = await worker.fetch(apiRequest("/api/progress", state.tokens.owner), env);
  const ownerPayload = await owner.json();
  assert.equal(ownerPayload.revision, 1);
  assert.deepEqual(ownerPayload.progress, { schemaVersion: 1, ...snapshot });
});

test("map shares are anonymous on read and never expose creator identity", async () => {
  const state = await authenticatedTestDatabase();
  const env = { DB: state.DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io" };
  const selection = { m: "country-of-time", g: [["item-1", "s", ["spawn-1"]]] };
  const created = await worker.fetch(apiRequest("/api/v1/shares", state.tokens.owner, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ version: 1, selection }),
  }), env);
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const read = await worker.fetch(new Request(`https://api.aniilogs.example/api/v1/shares/${id}`), env);
  const payload = await read.json();
  assert.deepEqual(payload.selection, selection);
  assert.equal("creatorDiscordId" in payload, false);
  assert.equal("creator" in payload, false);
});

test("account deletion requires confirmation and removes only the authenticated owner's cloud data", async () => {
  const state = await authenticatedTestDatabase();
  const env = { DB: state.DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io" };
  state.progress.set(state.discordIds.owner, { revision: 1, dataJson: "{}", updatedAt: 1 });
  state.progress.set(state.discordIds.other, { revision: 1, dataJson: "{}", updatedAt: 1 });
  state.shares.set("OWNER123", { creatorDiscordId: state.discordIds.owner, selectionJson: "{}", expiresAt: 9999999999 });
  state.shares.set("OTHER123", { creatorDiscordId: state.discordIds.other, selectionJson: "{}", expiresAt: 9999999999 });

  const rejected = await worker.fetch(apiRequest("/api/account", state.tokens.owner, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ confirmation: "delete" }),
  }), env);
  assert.equal(rejected.status, 400);
  assert.equal(state.accounts.has(state.discordIds.owner), true);

  const deleted = await worker.fetch(apiRequest("/api/account", state.tokens.owner, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ confirmation: "DELETE" }),
  }), env);
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { ok: true });
  assert.equal(state.accounts.has(state.discordIds.owner), false);
  assert.equal(state.sessions.has(await tokenHash(state.tokens.owner)), false);
  assert.equal(state.profiles.has(state.discordIds.owner), false);
  assert.equal(state.progress.has(state.discordIds.owner), false);
  assert.equal(state.handoffs.has(state.discordIds.owner), false);
  assert.equal(state.shares.has("OWNER123"), false);
  assert.equal(state.accounts.has(state.discordIds.other), true);
  assert.equal(state.sessions.has(await tokenHash(state.tokens.other)), true);
  assert.equal(state.profiles.has(state.discordIds.other), true);
  assert.equal(state.progress.has(state.discordIds.other), true);
  assert.equal(state.handoffs.has(state.discordIds.other), true);
  assert.equal(state.shares.has("OTHER123"), true);
});

test("account deletion rejects a cross-origin request", async () => {
  const state = await authenticatedTestDatabase();
  const env = { DB: state.DB, PUBLIC_SITE_ORIGIN: "https://aniilogs.github.io" };
  const response = await worker.fetch(new Request("https://api.aniilogs.example/api/account", {
    method: "DELETE",
    headers: {
      authorization: `Bearer ${state.tokens.owner}`,
      origin: "https://evil.example",
      "content-type": "application/json",
    },
    body: JSON.stringify({ confirmation: "DELETE" }),
  }), env);
  assert.equal(response.status, 403);
  assert.equal(state.accounts.has(state.discordIds.owner), true);
});

