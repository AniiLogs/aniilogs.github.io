// Reporting a player's page to staff, and what staff see of it: the reported pages, on their own Profile page, and
// "Remove this photo" under each photo of a player's page. The server
// decides who is staff (src/profile-reports.js). Loaded after profile-page.js and shares its names (element, pagePart,
// playerText, pickerDialog, pageText, accountMenu, apiFetch, profileHref, viewerPermissions, ownPage).
const reportAnswer = async (response, failed) => {
  const payload = await response?.json().catch(() => ({}));
  return window.AniipediaI18n?.serverMessage(payload || {}, failed) || payload?.error || failed;
};

function drawReporting(publicId) {
  const button = pagePart("report");
  button.hidden = !publicId || VISITOR_PREVIEW;
  if (publicId) { button.onclick = () => reportPage(publicId); drawPhotoRemoval(); }
  else void drawReportedPages();
}

function reportPage(publicId) {
  const dialog = pickerDialog("Report this page");
  if (accountMenu.hidden) {                        // signed out: say so before they write anything
    const error = "Sign in to report a page.";
    dialog.append(element("p", "", window.AniipediaI18n?.serverMessage({ code: "sign_in_to_report_a_page", error }, error) || error));
    return;
  }
  const form = element("form", "pp-report-form");
  const reason = element("textarea", "pp-write");
  reason.rows = 3;
  reason.maxLength = 200;
  reason.placeholder = pageText("What is wrong with it? (optional)");     // the translator leaves a textarea alone
  reason.setAttribute("aria-label", reason.placeholder);
  const send = element("button", "profile-tool-button is-primary", "Send report");
  const note = element("p", "pp-dialog-note");
  note.setAttribute("role", "status");
  form.append(element("p", "", "Staff look at the texts, links and photos on this page. The player isn't told who reported it."), reason, send, note);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    send.disabled = true;
    const response = await apiFetch(`/profiles/${encodeURIComponent(publicId)}/report`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: reason.value }),
    }).catch(() => null);
    note.textContent = response?.ok ? "Thank you. Staff will look at it." : await reportAnswer(response, "Could not send the report.");
    if (response?.ok) reason.disabled = true; else send.disabled = false;
  });
  dialog.append(form);
  reason.focus();
}

// Also called once the visitor is signed in (app.js): the page and the account come in either order.
function drawPhotoRemoval() {
  if (VISITOR_PREVIEW || !viewerPermissions.includes("accounts.transfer")) return;
  for (const figure of document.querySelectorAll('[data-overview-panel="photos"] [data-photo]')) {
    if (figure.querySelector(".pp-photo-remove")) continue;
    const button = element("button", "profile-tool-button pp-photo-remove", "Remove this photo");
    button.type = "button";
    const note = element("small");
    note.setAttribute("role", "status");
    button.addEventListener("click", async () => {
      if (!window.confirm(pageText("Remove this photo from the player's profile? The aLogs app can't send it again. This can't be undone."))) return;
      button.disabled = true;
      const { photo } = figure.dataset;
      const sent = await apiFetch(`/admin/profile-photos/${encodeURIComponent(photo)}/remove`, { method: "POST" }).catch(() => null);
      if (!sent?.ok) {
        note.textContent = await reportAnswer(sent, "Could not save. Try again.");
        button.disabled = false;
      } else if (ownPage.page.look.background === `photo:${photo}`) window.location.reload();
      else {
        const panel = figure.closest("[data-overview-panel]");
        figure.remove();
        panel.hidden = !panel.querySelector("[data-photo]");
      }
    });
    figure.append(button, note);
  }
}

async function drawReportedPages() {
  const box = pagePart("reports");
  if (!viewerPermissions.includes("accounts.transfer")) return;      // administrators and the owner
  const response = await apiFetch("/admin/profile-reports").catch(() => null);
  const pages = response?.ok ? (await response.json()).pages : [];
  const list = element("ul");
  list.append(...pages.map((page) => {
    const item = element("li");
    const name = playerText("a", "", page.name);
    name.href = profileHref({ profile: page.id });
    const head = element("p");
    head.append(name, " ", element("small", "", `Reported ${page.reports}×`));
    item.append(head, ...page.reasons.map((reason) => playerText("p", "pp-reason", `“${reason}”`)), ...page.words.map((words) => playerText("p", "pp-words", words)));
    const note = element("small");
    note.setAttribute("role", "status");
    const settle = (label, remove) => {
      const button = element("button", "profile-tool-button", label);
      button.type = "button";
      button.addEventListener("click", async () => {
        if (remove && !window.confirm(pageText("Remove every text and link this player wrote on their page? This can't be undone."))) return;
        const sent = await apiFetch(`/admin/profile-reports/${encodeURIComponent(page.id)}`, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ remove }),
        }).catch(() => null);
        if (sent?.ok) void drawReportedPages(); else note.textContent = await reportAnswer(sent, "Could not save. Try again.");
      });
      return button;
    };
    item.append(settle("Remove the texts", true), settle("Nothing wrong", false), note);
    return item;
  }));
  box.replaceChildren(element("h3", "", "Reported pages"), element("p", "", "Only staff see this box. To remove a photo, open the player's page."), list);
  box.hidden = !pages.length;
}
