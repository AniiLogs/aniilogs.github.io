const loginLinks = [...document.querySelectorAll("[data-login]")];
const accountButton = document.querySelector("[data-account]");
const profileLink = document.querySelector("[data-profile-link]");
const accountMenu = document.querySelector("[data-account-menu]");
const logoutButton = document.querySelector("[data-logout]");
const deleteAccountButton = document.querySelector("[data-delete-account]");
const settingsShortcut = document.querySelector("[data-settings-shortcut]");
const status = document.querySelector("[data-auth-status]");
const PROFILE_VIEW = new URLSearchParams(window.location.search).get("view") === "profile"
  || /^(?:[A-Za-z0-9]{8,24}|\d{1,24})$/u.test(new URLSearchParams(window.location.search).get("profile") || "");
// /?view=profile is the profile page: your own profile (or a sign-in prompt), with a search for anyone else's.
// /?profile=<id> shows someone's public profile (read-only) in the same view; <id> can be a character's game UID
// (the profile of the account that linked it, or "This profile is private").
const PUBLIC_PROFILE_ID = /^(?:[A-Za-z0-9]{8,24}|\d{1,24})$/u.test(new URLSearchParams(window.location.search).get("profile") || "")
  ? new URLSearchParams(window.location.search).get("profile")
  : "";
// ?profile=<id>&as=visitor: the owner's "View public profile": the page asks for it signed out, so it's exactly what
// anyone else sees (the account stays signed in for everything else)
const VISITOR_PREVIEW = Boolean(PUBLIC_PROFILE_ID) && new URLSearchParams(window.location.search).get("as") === "visitor";
const siteConfig = window.ANIILOGS_CONFIG || {};
const API_URL = String(siteConfig.apiUrl || siteConfig.shareApiUrl || "").replace(/\/+$/u, "");
const AUTH_SESSION_STORAGE_KEY = "aniilogs:auth:session:v1";

function authSessionToken() {
  try {
    return String(window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY) || "");
  } catch {
    return "";
  }
}

// Signing out also forgets the AniiLogs choices no account has taken yet (explorer/app.js): the next one to sign in on
// this computer may be someone else.
function signedOutByHand() {
  clearAuthSession();
  try {
    window.localStorage.removeItem("aniilogs:aniilog:unsent:v1");
  } catch {
    // Nothing was kept then.
  }
}

function clearAuthSession() {
  try {
    window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  } catch {
    // Storage denial already leaves this page signed out.
  }
}

async function apiFetch(path, options = {}) {
  if (!API_URL) throw new Error("AniiLogs account API is not configured.");
  const headers = new Headers(options.headers || {});
  const token = authSessionToken();
  const asVisitor = VISITOR_PREVIEW && path.startsWith("/profiles/");
  if (token && !asVisitor) headers.set("authorization", `Bearer ${token}`);
  return fetch(`${API_URL}${path}`, { ...options, credentials: "omit", headers });
}

function signInUrl() {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "";
  return `${API_URL}/auth/discord/start?return_to=${encodeURIComponent(returnUrl.toString())}`;
}

function configureLoginLinks() {
  for (const link of loginLinks) {
    link.href = signInUrl();
    link.classList.remove("is-disabled");
    link.removeAttribute("aria-disabled");
    if (link.classList.contains("secondary-button")) {
      link.textContent = "Continue with Discord";
      continue;
    }
    const label = link.querySelector("span");
    if (label) label.textContent = "Sign in";
    link.setAttribute("aria-label", "Sign in with Discord");
  }
}

async function consumeAuthHandoff() {
  const fragment = new URLSearchParams(window.location.hash.replace(/^#/u, ""));
  const handoff = fragment.get("aniilogs_auth") || "";
  if (!handoff) return;
  fragment.delete("aniilogs_auth");
  const cleanUrl = new URL(window.location.href);
  cleanUrl.hash = fragment.toString();
  window.history.replaceState(null, "", cleanUrl);
  const response = await apiFetch("/auth/exchange", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ handoff }),
  });
  if (!response.ok) throw new Error(`Discord sign-in handoff returned ${response.status}`);
  const result = await response.json();
  if (!/^[A-Za-z0-9_-]{32,256}$/u.test(String(result.token || ""))) {
    throw new Error("Discord sign-in handoff did not return a valid session.");
  }
  window.localStorage.setItem(AUTH_SESSION_STORAGE_KEY, result.token);
}

// what the signed-in account may do (/auth/me): the owner's switch on a profile (menuTrustSwitch)
let viewerPermissions = [];
function showSignedOut(message = "") {
  viewerPermissions = [];
  for (const link of loginLinks) link.hidden = false;
  accountMenu.hidden = true;
  accountButton.hidden = true;
  profileLink.hidden = true;
  logoutButton.hidden = true;
  deleteAccountButton.hidden = true;
  settingsShortcut.hidden = false;
  profileEditor.hidden = true;
  profileEditor.reset();
  profileStatus.textContent = "";
  profileOverview.hidden = !PUBLIC_PROFILE_ID && !PROFILE_VIEW;
  if (PROFILE_VIEW) {
    document.querySelector("[data-profile-signin]").hidden = Boolean(PUBLIC_PROFILE_ID);
    if (!PUBLIC_PROFILE_ID) {
      profileOverview.querySelector(".profile-overview-header").hidden = true;
      profileOverview.querySelector(".profile-overview-grid").hidden = true;
    }
  }
  status.textContent = message;
}

function showSignedIn(account) {
  viewerPermissions = Array.isArray(account.permissions) ? account.permissions : [];
  if (PUBLIC_PROFILE_ID) void menuTrustSwitch(PUBLIC_PROFILE_ID);
  if (PUBLIC_PROFILE_ID) void heldAccountSwitch(PUBLIC_PROFILE_ID);
  if (PUBLIC_PROFILE_ID) window.drawPhotoRemoval?.();
  for (const link of loginLinks) link.hidden = true;
  const name = account.displayName || account.globalName || account.username;
  accountMenu.hidden = false;
  accountButton.textContent = name;
  accountButton.title = `Signed in as @${account.username}`;
  accountButton.hidden = false;
  profileLink.hidden = false;
  logoutButton.hidden = false;
  deleteAccountButton.hidden = false;
  settingsShortcut.hidden = true;
  status.textContent = "";
  profilePublicRow.hidden = false;
  profileFindableRow.hidden = false;
  profilePresenceRow.hidden = false;
  profileSearchRow.hidden = false;
  profileNameShownRow.hidden = false;
  void loadPrivateProfile(name);
  if (PROFILE_VIEW) {
    document.querySelector("[data-profile-signin]").hidden = true;
    // on someone else's profile (your own link shows your own: showAsOwner)
    document.querySelector("[data-profile-back]").hidden = !PUBLIC_PROFILE_ID || ownAtLink;
    document.querySelector("[data-profile-edit]").hidden = Boolean(PUBLIC_PROFILE_ID) && !ownAtLink;
  }
  if (PROFILE_VIEW && !PUBLIC_PROFILE_ID) void loadProfileOverview();   // your profile: on the Profiles page only
}

// Home page pictures from the reviewed content release (a missing one leaves its card's text).
for (const picture of document.querySelectorAll("img[data-content-src]")) {
  const base = String(siteConfig.contentBaseUrl || "").replace(/\/+$/u, "");
  if (!base) { picture.remove(); continue; }
  picture.addEventListener("error", () => picture.remove(), { once: true });
  picture.src = `${base}/${picture.dataset.contentSrc}${siteConfig.contentRevision ? `?v=${siteConfig.contentRevision}` : ""}`;
}

async function refreshAccount() {
  try {
    await consumeAuthHandoff();
    const response = await apiFetch("/auth/me");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (payload.authenticated) showSignedIn(payload.account);
    else {
      clearAuthSession();
      showSignedOut();
    }
  } catch {
    showSignedOut("Account service is temporarily unavailable. The public tools remain accessible.");
  }
}

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  try {
    const response = await apiFetch("/auth/logout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    signedOutByHand();
    if (PROFILE_VIEW) { window.location.reload(); return; }   // nothing of the account stays on the profile page
    showSignedOut("You are signed out.");
    accountMenu.open = false;
  } catch {
    status.textContent = "Could not sign out. Please try again.";
  } finally {
    logoutButton.disabled = false;
  }
});

deleteAccountButton.addEventListener("click", async () => {
  const confirmation = window.prompt(
    "Delete your AniiLogs account, cloud progress, private profile, sessions, and active map shares? Local browser progress will remain. Type DELETE to confirm.",
  );
  if (confirmation !== "DELETE") {
    status.textContent = confirmation === null ? "Account deletion cancelled." : "Type DELETE exactly to delete your account.";
    return;
  }
  deleteAccountButton.disabled = true;
  try {
    const response = await apiFetch("/account", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirmation }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    signedOutByHand();
    const deleted = "Your cloud account and its saved data were deleted. Local browser progress was kept.";
    if (PROFILE_VIEW) { window.alert(deleted); window.location.assign("/"); return; }
    showSignedOut(deleted);
    accountMenu.open = false;
  } catch {
    status.textContent = "Could not delete your account. Nothing was changed; please try again.";
  } finally {
    deleteAccountButton.disabled = false;
  }
});

const authResult = new URLSearchParams(window.location.search).get("auth");
if (authResult) {
  const messages = {
    cancelled: "Discord sign-in was cancelled.",
    failed: "Discord sign-in could not be completed.",
    invalid: "Discord returned an invalid or expired sign-in request.",
    unavailable: "Discord sign-in is awaiting deployment credentials.",
  };
  status.textContent = messages[authResult] || "Discord sign-in was not completed.";
  history.replaceState({}, "", window.location.pathname);
}

// Once profile.js, which loads after this file, is there too: signing in and out fills the profile's parts.
document.addEventListener("DOMContentLoaded", () => {
  if (!API_URL) {
    for (const link of loginLinks) {
      link.href = "#profiles";
      link.classList.add("is-disabled");
      link.setAttribute("aria-disabled", "true");
      link.textContent = "Discord sign-in soon";
    }
    status.textContent = "Account sync is awaiting its branded API origin. The public tools remain available to everyone.";
  } else {
    configureLoginLinks();
    void refreshAccount();
    if (PUBLIC_PROFILE_ID) void loadProfileOverview(PUBLIC_PROFILE_ID);
  }
});
