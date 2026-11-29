const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SPACE = require("./client-space.js");

test("Client Space keeps its name in one constant and the home buttons follow it", () => {
  assert.equal(SPACE.NAME, "Client Space");
  assert.equal(SPACE.HOME_SUB, "Your sessions, journal & favourites");
  assert.equal(SPACE.KIND, "client");
  assert.equal(SPACE.PRACT_NAME, "Practitioner Space");
  assert.equal(SPACE.PRACT_SUB, "Add me to the map");
  assert.equal(SPACE.authTitle(true), "Join Client Space");
  assert.equal(SPACE.practTitle(true), "Join Practitioner Space");
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html, /id="goClient"/);
  assert.match(html, /data-space="name"/);
  assert.match(html, /data-space="pract-name"/);
  assert.equal(html.includes('id="goLab"'), false);
  assert.match(html, /data-t="learn"/);
  assert.match(fs.readFileSync(path.join(__dirname, "app.js"), "utf8"), /tab==="learn"\|\|tab==="lab"/);
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(app, /FA_SPACE/);
  assert.match(app, /setMode\(true,"client"\)/);
  assert.match(app, /setMode\(false,"practitioner"\)/);
});

test("a client profile is four tiles, with scans only when the account has some", () => {
  const grid = SPACE.clientGrid();
  assert.equal((grid.match(/class="ltile/g) || []).length, 4);
  assert.match(grid, /My Profile/);
  assert.match(grid, /My Journal/);
  assert.match(grid, /My Favourites/);
  assert.match(grid, /My Calendar/);
  assert.match(grid, /Fascia Lab/);
  assert.match(grid, /I'm a practitioner – add me to the map/);
  assert.equal(grid.includes("My Toolkit"), false);
  assert.equal(grid.includes("Session log"), false);
  assert.equal(grid.includes("Calendar &amp; clients"), false);
  assert.equal(grid.includes("My Scans"), false);
  const withScans = SPACE.clientGrid({ scans: 2, name: "Ada" });
  assert.equal((withScans.match(/class="ltile/g) || []).length, 5);
  assert.match(withScans, /My Scans/);
  const photo = SPACE.profileTile({ photo: "data:image/jpeg;base64,aaaa", name: "Ada Lovelace", fap: "cprofile" });
  assert.match(photo, /faTileBg/);
  assert.match(photo, /data:image\/jpeg;base64,aaaa/);
  assert.match(photo, /faTileShade/);
  const plain = SPACE.profileTile({ photo: "", name: "Ada Lovelace", fap: "edit" });
  assert.match(plain, /faTileGrad/);
  assert.match(plain, />AL</);
  assert.equal(plain.includes("<img"), false);
  assert.equal(SPACE.safePhoto("javascript:alert(1)"), "");
});

test("an empty client calendar says there are no sessions yet", () => {
  assert.match(SPACE.calendarHtml([]), /No sessions booked yet/);
  const html = SPACE.calendarHtml([{ starts_at: "2026-12-01T10:00:00Z", tz: "Europe/Warsaw", practitioner_name: "Nisarga", modality: "MER" }]);
  assert.match(html, /Nisarga · MER/);
  assert.equal(html.includes("No sessions booked yet"), false);
});

test("kind stays client only when the account says so, and a listing stays a practitioner", () => {
  assert.equal(SPACE.decideKind({ kind: "client" }, false, true), "client");
  assert.equal(SPACE.decideKind(null, true, false), "client");
  assert.equal(SPACE.decideKind(null, true, true), "practitioner");
  assert.equal(SPACE.decideKind(null, false, false), "practitioner");
  assert.equal(SPACE.decideKind({ kind: "practitioner" }, true, false), "practitioner");
});

test("the admin preview uses the same admin id and the SQL hides the test listing without deleting it", () => {
  assert.equal(SPACE.isAdmin("fea03ec6-5408-494d-8848-228c34f357de"), true);
  assert.equal(SPACE.isAdmin("00000000-0000-4000-8000-000000000000"), false);
  const adminBtn = SPACE.adminLink("fea03ec6-5408-494d-8848-228c34f357de");
  assert.match(adminBtn, /Preview my Client Space/);
  assert.match(adminBtn, /data-fap="clientpreview"/);
  assert.equal(adminBtn.includes("Preview as"), false);
  assert.equal(SPACE.adminLink("00000000-0000-4000-8000-000000000000"), "");
  assert.equal(SPACE.clientGrid().includes("Preview my Client Space"), false);
  const preview = SPACE.clientGrid({ preview: true, name: "Ada" });
  assert.match(preview, /My Profile/);
  assert.match(preview, /Back to my profile/);
  assert.equal(preview.includes("Preview my Client Space"), false);
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261129210000_client_space.sql"), "utf8");
  assert.match(sql, /create table if not exists public\.account_kinds/);
  assert.match(sql, /kind in \('client', 'practitioner'\)/);
  assert.match(sql, /\(select auth\.uid\(\)\) = user_id/);
  assert.match(sql, /fa_my_booked_sessions/);
  assert.match(sql, /security definer/);
  assert.match(sql, /revoke all on function public\.fa_my_booked_sessions\(\) from public, anon/);
  assert.match(sql, /grant execute on function public\.fa_my_booked_sessions\(\) to authenticated/);
  assert.match(sql, /lower\(u\.email\) = lower\('hypero@interia\.pl'\)/);
  assert.match(sql, /admin_hidden = true/);
  assert.equal(sql.includes("delete from public.practitioners"), false);
  assert.equal(/password/i.test(sql), false);
  const cal = fs.readFileSync(path.join(__dirname, "cal.js"), "utf8");
  assert.equal(/profileTile|faPhotoTile|Photo, name and details|mineTile/.test(cal), false);
  assert.equal((cal.match(/adminLink/g) || []).length, 1);
  assert.match(cal, /\+preview\+'<div class="faGrid">'/);
  assert.equal(/<\/div>'\+\(window\.FA_SPACE\?FA_SPACE\.adminLink/.test(cal), false);
  assert.match(cal, /My Journal/);
  assert.match(cal, /My Favourites/);
  assert.match(cal, /Calendar &amp; clients/);
  assert.match(cal, /dataset\.space==="client"/);
});
