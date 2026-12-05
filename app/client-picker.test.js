const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const cal = fs.readFileSync(path.join(__dirname, "cal.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const journal = fs.readFileSync(path.join(__dirname, "journal.js"), "utf8");
const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migrations", "20261205100000_session_client_picker.sql"), "utf8");

test("Add session uses New client / Existing client tabs and keeps every existing field", () => {
  assert.match(html, /id="cpTabs"/);
  assert.match(html, /data-cp="new"[^>]*>New client</);
  assert.match(html, /data-cp="exist"[^>]*>Existing client</);
  assert.match(html, /id="cpFirst"/);
  assert.match(html, /id="cpLast"/);
  assert.match(html, />First name</);
  assert.match(html, />Last name</);
  assert.match(html, /id="cpSearch"/);
  assert.match(html, /placeholder="Search by name…"/);
  assert.doesNotMatch(html, /Choose existing client/);
  assert.doesNotMatch(cal, /\+ New client/);
  for (const n of ['name="cemail"', 'name="cphone"', 'name="rem"', 'name="mod"', 'name="asmt"', 'name="note"', 'id="calAddLinks"', 'id="calIcs"']) {
    assert.ok(html.includes(n), n);
  }
  assert.match(cal, /Linked to FasciApp client/);
  assert.match(cal, /FasciApp member/);
  assert.match(cal, /Contact details appear once they book or message you\./);
  assert.match(cal, /cpFull\(\)/);
  assert.match(cal, /client_name/);
});

test("member search is debounced and limited, and only opens on the Existing tab", () => {
  assert.match(cal, /setTimeout\(\(\)=>cpFetch\(search\.value\.trim\(\)\),250\)/);
  assert.match(cal, /p_limit:20/);
  assert.match(cal, /\.limit\(100\)/);
  assert.match(cal, /rpc\("fa_pick_clients"/);
  assert.match(cal, /email:x\.mine\?\(x\.email\|\|""\):""/);
  assert.match(cal, /cpTab\("exist"\)/);
  assert.match(cal, /cpTab\("new"\)/);
});

test("fa_pick_clients is a guarded security definer that never leaks contact details", () => {
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public/);
  assert.match(sql, /if me is null then\s+return;/);
  assert.match(sql, /kind = 'practitioner'/);
  assert.match(sql, /least\(greatest\(coalesce\(p_limit, 20\), 1\), 20\)/);
  assert.match(sql, /case when c\.is_mine then \(select nullif\(btrim\(u\.email\), ''\)/);
  assert.match(sql, /revoke all on function public\.fa_pick_clients\(text, integer\) from public, anon;/);
  assert.doesNotMatch(sql, /grant execute[^;]*\banon\b/);
});

test("the Gratitude Journal still has no Body weather link", () => {
  assert.equal(journal.includes("data-gj-old"), false);
  assert.equal(journal.includes("Body weather and earlier notes"), false);
});

test("Other modality shows a Session name field under the dropdown and saves the typed name", () => {
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const cal = fs.readFileSync(path.join(__dirname, "cal.js"), "utf8");
  const row = html.match(/<div class="calR"><label>Modality[\s\S]*?<\/div>/)[0];
  assert.doesNotMatch(row, /calOthL/);
  assert.match(html, /id="calOthL"[^>]*>Session name<input name="modo"/);
  assert.match(cal, /function getMod\(f\)\{return f\.mod\.value==="Other"\?\(f\.modo\.value\.trim\(\)\.slice\(0,40\)\|\|"Other"\)/);
  assert.match(cal, /Please type the session name\./);
  assert.match(cal, /V=r=>\[r\.date,r\.client,r\.mod,/);
  assert.match(cal, /session_type:s\.modality\|\|"MER"/);
});
