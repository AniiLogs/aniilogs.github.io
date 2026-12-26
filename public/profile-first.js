// Before the first paint, on the home page's file only: at a profile's address (/?view=profile, /?profile=<id>) the
// home page's own sections stay out (profile-page.css), however long the other scripts take. profile.js draws the page.
{
  const query = new URLSearchParams(window.location.search);
  if (query.get("view") === "profile" || /^(?:[A-Za-z0-9]{8,24}|\d{1,24})$/u.test(query.get("profile") || "")) {
    document.documentElement.classList.add("profile-first");
  }
}
