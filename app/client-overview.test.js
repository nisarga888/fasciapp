const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const cal = fs.readFileSync(path.join(__dirname, "cal.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migrations", "20261211140000_client_overview_session_comments.sql"), "utf8");

test("private overview and comment tables are owner-only", () => {
  for (const t of ["client_overviews", "session_comments"]) {
    assert.match(sql, new RegExp("alter table public\\." + t + " enable row level security"));
    assert.match(sql, new RegExp("create policy " + t + "_owner on public\\." + t + "\\s+for all to authenticated\\s+using \\(practitioner_id = \\(select auth\\.uid\\(\\)\\)\\)\\s+with check \\(practitioner_id = \\(select auth\\.uid\\(\\)\\)\\)"));
  }
  assert.match(sql, /revoke all on public\.client_overviews, public\.session_comments from public, anon/);
  assert.doesNotMatch(sql, /to anon|to public/);
});

test("client page has the overview card and tappable session rows", () => {
  assert.match(cal, /ovHtml\(c\)/);
  assert.match(cal, /data-sref=/);
  assert.match(cal, /from\("client_overviews"\)/);
  assert.match(cal, /from\("session_comments"\)/);
  assert.match(cal, /Saved ✓/);
  assert.match(css, /\.slTap\b/);
});

test("session comments keep the session log in sync and never touch the calendar note", () => {
  assert.match(cal, /from\("sessions"\)\.update\(\{comment:body\|\|null\}\)/);
  assert.doesNotMatch(cal, /from\("planned_sessions"\)\.update\(\{note/);
});
