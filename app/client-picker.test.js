const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const cal = fs.readFileSync(path.join(__dirname, "cal.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migrations", "20261205100000_session_client_picker.sql"), "utf8");

test("Add session has a client picker and keeps every existing field", () => {
  assert.match(html, /id="cpChoose"[^>]*>Choose existing client</);
  assert.match(html, /name="client" id="cpName"/);
  assert.match(html, /placeholder="Search or type a name…"/);
  for (const n of ['name="cemail"', 'name="cphone"', 'name="rem"', 'name="mod"', 'name="asmt"', 'name="note"', 'id="calAddLinks"', 'id="calIcs"']) {
    assert.ok(html.includes(n), n);
  }
  assert.match(cal, /Linked to FasciApp client/);
  assert.match(cal, /FasciApp member/);
  assert.match(cal, /Contact details appear once they book or message you\./);
  assert.match(cal, /\+ New client/);
});

test("member search is debounced and limited", () => {
  assert.match(cal, /setTimeout\(\(\)=>cpFetch\(nm\.value\.trim\(\)\),250\)/);
  assert.match(cal, /p_limit:20/);
  assert.match(cal, /\.limit\(100\)/);
  assert.match(cal, /rpc\("fa_pick_clients"/);
  // contact details are only ever read for rows the server marked as mine
  assert.match(cal, /email:x\.mine\?\(x\.email\|\|""\):""/);
});

test("fa_pick_clients is a guarded security definer that never leaks contact details", () => {
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public/);
  assert.match(sql, /if me is null then\s+return;/);
  assert.match(sql, /kind = 'practitioner'/);
  assert.match(sql, /least\(greatest\(coalesce\(p_limit, 20\), 1\), 20\)/);
  assert.match(sql, /case when c\.is_mine then \(select nullif\(btrim\(u\.email\), ''\)/);
  assert.match(sql, /case when c\.is_mine then coalesce\(nullif\(btrim\(c\.ph1\)/);
  assert.match(sql, /revoke all on function public\.fa_pick_clients\(text, integer\) from public, anon;/);
  assert.match(sql, /grant execute on function public\.fa_pick_clients\(text, integer\) to authenticated;/);
  assert.doesNotMatch(sql, /grant execute[^;]*\banon\b/);
});
