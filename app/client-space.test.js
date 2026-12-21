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
  assert.match(grid, /<b>Profile<\/b>/);
  assert.match(grid, />Journal</);
  assert.match(grid, />Favourites</);
  assert.match(grid, /<b>Calendar<\/b>/);
  assert.match(grid, /Gratitude, day by day/);
  assert.equal(grid.includes("My Profile"), false);
  assert.equal(grid.includes("My Calendar"), false);
  assert.equal(grid.includes("How your body feels today"), false);
  assert.equal(grid.includes("My Journal"), false);
  assert.equal(grid.includes("My Favourites"), false);
  assert.ok(grid.indexOf("<b>Profile</b>") < grid.indexOf(">Journal<"));
  assert.ok(grid.indexOf(">Journal<") < grid.indexOf(">Favourites<"));
  assert.ok(grid.indexOf(">Favourites<") < grid.indexOf("<b>Calendar</b>"));
  assert.match(grid, /Fascia Lab/);
  assert.match(grid, /I'm a practitioner – add me to the map/);
  assert.equal(grid.includes("My Toolkit"), false);
  assert.equal(grid.includes("Session log"), false);
  assert.equal(grid.includes("Calendar &amp; clients"), false);
  assert.equal(grid.includes(">Scans<"), false);
  const withScans = SPACE.clientGrid({ scans: 2, name: "Ada" });
  assert.equal((withScans.match(/class="ltile/g) || []).length, 5);
  assert.match(withScans, />Scans</);
  const photo = SPACE.profileTile({ photo: "data:image/jpeg;base64,aaaa", name: "Ada Lovelace", fap: "cprofile" });
  assert.match(photo, /faTileBg/);
  assert.match(photo, /data:image\/jpeg;base64,aaaa/);
  assert.match(photo, /faTileShade/);
  const plain = SPACE.profileTile({ photo: "", name: "Ada Lovelace", fap: "edit" });
  assert.match(plain, /faTileGrad/);
  assert.match(plain, />AL</);
  assert.equal(plain.includes("<img"), false);
  assert.equal(SPACE.safePhoto("javascript:alert(1)"), "");
  assert.equal(SPACE.pickPhoto("", "javascript:alert(1)", "data:image/jpeg;base64,aaaa"), "data:image/jpeg;base64,aaaa");
  const filled = SPACE.photoPatch({ display_name: "Eryk Dobosz", photo: "" }, { name: "Eryk", photo: "data:image/jpeg;base64,aaaa" });
  assert.equal(filled.photo, "data:image/jpeg;base64,aaaa");
  assert.equal(filled.display_name, undefined);
  assert.equal(SPACE.photoPatch({ photo: "ph/face.jpg" }, { photo: "data:image/jpeg;base64,bbbb" }).photo, undefined);
  assert.match(fs.readFileSync(path.join(__dirname, "client-space.js"), "utf8"), /bbtrs_trainees/);
});

test("an empty client calendar says there are no sessions yet", () => {
  assert.match(SPACE.calendarHtml([]), /No sessions booked yet/);
  const html = SPACE.calendarHtml([{ starts_at: "2027-06-01T10:00:00Z", tz: "Europe/Warsaw", practitioner_name: "Nisarga", modality: "MER" }]);
  assert.match(html, /Nisarga · MER/);
  assert.equal(html.includes("No sessions booked yet"), false);
  const past = SPACE.calendarHtml([{ starts_at: "2026-11-02T10:00:00Z", tz: "Europe/Warsaw", practitioner_name: "Nisarga", modality: "MER" }]);
  assert.match(past, /No sessions booked yet/);
  assert.equal(past.includes("Nisarga"), false);
});

test("kind stays client only when the account says so, and a listing stays a practitioner", () => {
  assert.equal(SPACE.decideKind({ kind: "client" }, false, true), "client");
  assert.equal(SPACE.decideKind(null, true, false), "client");
  assert.equal(SPACE.decideKind(null, true, true), "practitioner");
  assert.equal(SPACE.decideKind(null, false, false), "client");
  assert.equal(SPACE.decideKind(null, "practitioner", false), "practitioner");
  assert.equal(SPACE.decideKind({ kind: "practitioner" }, true, false), "practitioner");
});

test("the admin preview uses the same admin id and the SQL hides the test listing without deleting it", () => {
  assert.equal(SPACE.isAdmin("fea03ec6-5408-494d-8848-228c34f357de"), true);
  assert.equal(SPACE.isAdmin("00000000-0000-4000-8000-000000000000"), false);
  const adminBtn = SPACE.adminLink("fea03ec6-5408-494d-8848-228c34f357de");
  assert.match(adminBtn, /Preview Client Space/);
  assert.equal(adminBtn.includes("Switch account"), false);
  assert.equal(adminBtn.includes("Add account"), false);
  assert.match(adminBtn, /data-fap="clientpreview"/);
  assert.equal(adminBtn.includes("Preview as"), false);
  assert.equal(SPACE.adminLink("00000000-0000-4000-8000-000000000000"), "");
  assert.equal(SPACE.clientGrid().includes("Preview Client Space"), false);
  const preview = SPACE.clientGrid({ preview: true, name: "Ada" });
  assert.match(preview, /<b>Profile<\/b>/);
  assert.match(preview, /Back to my profile/);
  assert.match(preview, /details are not loaded yet/);
  assert.equal(preview.includes("Nisarga"), false);
  assert.equal(preview.includes("Preview Client Space"), false);
  const live = SPACE.clientGrid({ preview: true, live: true, name: "Eryk Dobosz" });
  assert.match(live, /Previewing: Eryk Dobosz \(Client Space, read-only\)/);
  assert.equal(live.includes("This does not change your practitioner account"), false);
  const notes = SPACE.journalHtml([
    { day: "2026-11-28", mood: "journal", body: "Slept well" },
    { mood: "weather", body: '{"w":"foggy","note":"heavy morning"}', created_at: "2026-11-29T08:00:00Z" }
  ]);
  assert.match(notes, /2026-11-28/);
  assert.match(notes, /Slept well/);
  assert.match(notes, /Body weather · foggy · heavy morning/);
  assert.equal(notes.includes("textarea"), false);
  assert.equal(notes.includes("Save"), false);
  const favs = SPACE.favHtml([{ title: "Box breath", source: "FasciApp Lab" }]);
  assert.match(favs, /Box breath/);
  assert.match(favs, /FasciApp Lab/);
  assert.equal(favs.includes("Remove"), false);
  assert.match(SPACE.journalHtml([]), /No journal entries yet/);
  const spaceSrc = fs.readFileSync(path.join(__dirname, "client-space.js"), "utf8");
  assert.match(spaceSrc, /fa_admin_client_preview/);
  assert.match(spaceSrc, /FA_JOURNAL\.open\(preview \? \{ gratitude:/);
  assert.equal(spaceSrc.includes("return openJournal()"), false);
  const prepare = spaceSrc.slice(spaceSrc.indexOf("async function prepare"), spaceSrc.indexOf("function toast"));
  assert.match(prepare, /client\.rpc\("fa_admin_client_preview"\)|loadPreview\(/);
  assert.ok(prepare.indexOf("if (preview)") < prepare.indexOf("DB.mine"));
  assert.equal(prepare.includes("pack.sb"), false);
  assert.equal(SPACE.previewFromRpc(null), null);
  const parsed = SPACE.previewFromRpc('{"name":"Eryk Dobosz","photo":"https://cdn.example.com/out.jpg","journal":[{"day":"2026-11-28","mood":"journal","body":"Hi"}],"favourites":[],"sessions":[]}');
  assert.equal(parsed.name, "Eryk Dobosz");
  assert.match(parsed.photo, /cdn\.example\.com/);
  assert.equal(parsed.journal.length, 1);
  assert.deepEqual(parsed.gratitude, []);
  const withThanks = SPACE.previewFromRpc({ gratitude: [{ day: "2026-11-28", line1: "Tea", line2: "", line3: "", thoughts: "" }] });
  assert.equal(withThanks.gratitude[0].line1, "Tea");
  const blank = SPACE.previewFromRpc({ name: "", photo: "https://cdn.example.com/out.jpg", journal: [], favourites: [], sessions: [] });
  assert.equal(blank.name, "");
  assert.match(blank.photo, /out\.jpg/);
  const sameDevice = SPACE.resolveProfile({
    user_id: "dbdb10ef-565e-44da-9e68-f916ca6bdece",
    display_name: "",
    account_photo: "",
    listing_name: "",
    listing_photo: "",
    trainee_photo: "data:image/jpeg;base64,OLD",
    full_name: "",
    meta_name: "",
    email_prefix: "hypero"
  }, { name: "Eryk Dobosz", photo: "data:image/jpeg;base64,NEW" });
  assert.equal(sameDevice.name, "Eryk Dobosz");
  assert.equal(sameDevice.photo, "data:image/jpeg;base64,NEW");
  const serverOnly = SPACE.resolveProfile({
    display_name: "",
    account_photo: "",
    email_prefix: "hypero",
    trainee_photo: "data:image/jpeg;base64,OLD"
  }, {});
  assert.equal(serverOnly.name, "hypero");
  assert.equal(serverOnly.photo, "data:image/jpeg;base64,OLD");
  const accountWins = SPACE.resolveProfile({
    display_name: "From the account",
    account_photo: "https://cdn.example.com/account.jpg"
  }, { name: "On this phone", photo: "data:image/jpeg;base64,PHONE" });
  assert.equal(accountWins.name, "From the account");
  assert.equal(accountWins.photo, "https://cdn.example.com/account.jpg");
  assert.equal(SPACE.accountBar("00000000-0000-4000-8000-000000000000"), "");
  assert.match(SPACE.accountBar("fea03ec6-5408-494d-8848-228c34f357de"), /Preview Client Space/);
  assert.equal(SPACE.accountBar("fea03ec6-5408-494d-8848-228c34f357de").includes("Switch account"), false);
  assert.equal(SPACE.canSwitch("00000000-0000-4000-8000-000000000000"), false);
  assert.equal(SPACE.canSwitch("fea03ec6-5408-494d-8848-228c34f357de"), true);
  assert.equal(SPACE.canSwitch("dbdb10ef-565e-44da-9e68-f916ca6bdece"), true);
  assert.equal(SPACE.switchButton("00000000-0000-4000-8000-000000000000"), "");
  assert.match(SPACE.switchButton("fea03ec6-5408-494d-8848-228c34f357de"), /class="faSwitch"/);
  assert.match(SPACE.switchButton("dbdb10ef-565e-44da-9e68-f916ca6bdece"), /Switch account/);
  assert.match(SPACE.clientGrid({ canSwitch: true }), /Switch account/);
  assert.equal(SPACE.clientGrid().includes("Switch account"), false);
  assert.match(SPACE.clientGrid({ listed: true }), /Switch to Practitioner Space/);
  assert.equal(SPACE.clientGrid().includes("Switch to Practitioner Space"), false);
  assert.match(SPACE.spaceSwitch("client"), /Switch to Client Space/);
  assert.match(spaceSrc, /canSwitch\(s\.user_id\)/);
  assert.equal(/refresh_token/.test(spaceSrc) && /password:/.test(spaceSrc), false);
  assert.match(SPACE.clientGrid({ switchAdmin: true }), /Switch to practitioner account/);
  assert.equal(SPACE.clientGrid().includes("Switch to practitioner account"), false);
  const nextSql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261129233000_admin_client_preview_name.sql"), "utf8");
  assert.match(nextSql, /create or replace function public\.fa_admin_client_preview/);
  assert.match(nextSql, /full_name/);
  assert.match(nextSql, /->> 'name'/);
  assert.match(nextSql, /split_part/);
  assert.match(nextSql, /security definer/);
  assert.match(nextSql, /is distinct from admin_id/);
  const thanksSql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130140000_admin_preview_gratitude.sql"), "utf8");
  assert.match(thanksSql, /gratitude_entries/);
  assert.match(thanksSql, /'gratitude'/);
  assert.match(thanksSql, /is distinct from admin_id/);
  assert.equal(/password/i.test(nextSql), false);
  const photoSql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261129240000_admin_client_preview_photo.sql"), "utf8");
  assert.match(photoSql, /function public\.fa_profile_photo\(src text\)/);
  assert.match(photoSql, /fa_profile_photo\(k\.photo\)/);
  assert.match(photoSql, /fa_profile_photo\(pr\.photo\)/);
  assert.match(photoSql, /fa_profile_photo\(t\.photo\)/);
  assert.match(photoSql, /bbtrs_trainees/);
  assert.match(photoSql, /revoke all on function public\.fa_profile_photo\(text\) from public, anon, authenticated/);
  assert.equal(/password/i.test(photoSql), false);
  const partsSql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261129251000_admin_client_preview_parts.sql"), "utf8");
  assert.match(partsSql, /'user_id', client_id/);
  assert.match(partsSql, /'display_name'/);
  assert.match(partsSql, /'account_photo'/);
  assert.match(partsSql, /'listing_name'/);
  assert.match(partsSql, /'listing_photo'/);
  assert.match(partsSql, /'trainee_photo'/);
  assert.match(partsSql, /'full_name'/);
  assert.match(partsSql, /'meta_name'/);
  assert.match(partsSql, /'email_prefix'/);
  assert.equal(partsSql.includes("'name',"), false);
  assert.equal(/password/i.test(partsSql), false);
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
  assert.equal((cal.match(/adminLink/g) || []).length, 0);
  assert.match(cal, /id="faClientPreview"/);
  assert.match(cal, /Preview Client Space/);
  assert.match(cal, /L\.after\(b\)/);
  assert.equal(cal.includes("P.append(b)"), false);
  assert.equal(cal.includes("Switch account"), false);
  assert.match(cal, /FA_SPACE\.switchButton/);
  assert.equal(cal.includes("Add account"), false);
  assert.equal(/<\/div>'\+\(window\.FA_SPACE\?FA_SPACE\.adminLink/.test(cal), false);
  assert.match(cal, /"Journal"/);
  assert.match(cal, /"Favourites"/);
  assert.match(cal, /"Calendar"/);
  assert.match(cal, /dataset\.space==="client"/);
  assert.match(cal, /switchacc/);
  assert.match(cal, /spaceSwitch\("client"\)/);
  assert.match(cal, /toclient/);
  assert.match(cal, /switchadmin/);
  assert.match(cal, /FA_SPACE\.previewing\(\)\)\{FA_SPACE\.act\("journal"\)/);
  assert.match(cal, /FA_SPACE\.previewing\(\)\)\{FA_SPACE\.act\("favs"\)/);
  const tiles = cal.slice(cal.indexOf("function tiles"), cal.indexOf("async function verLabel"));
  const at = (s) => tiles.indexOf(s);
  assert.ok(at('"Calendar"') < at("Session log"));
  assert.ok(at("Session log") < at('"Scans"'));
  assert.ok(at('"Scans"') < at(">Toolkit<"));
  assert.ok(at(">Toolkit<") < at('"Journal"'));
  assert.ok(at('"Journal"') < at('"Favourites"'));
  const previewSql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261129220000_admin_client_preview.sql"), "utf8");
  assert.match(previewSql, /function public\.fa_admin_client_preview\(\)/);
  assert.match(previewSql, /security definer/);
  assert.match(previewSql, /set search_path = public/);
  assert.match(previewSql, /fea03ec6-5408-494d-8848-228c34f357de/);
  assert.match(previewSql, /hypero@interia\.pl/);
  assert.match(previewSql, /is distinct from admin_id/);
  assert.match(previewSql, /return null/);
  assert.match(previewSql, /account_kinds/);
  assert.match(previewSql, /mood_notes/);
  assert.match(previewSql, /user_favourites/);
  assert.match(previewSql, /planned_sessions/);
  assert.match(previewSql, /client_user_id/);
  assert.match(previewSql, /revoke all on function public\.fa_admin_client_preview\(\) from public, anon/);
  assert.match(previewSql, /grant execute on function public\.fa_admin_client_preview\(\) to authenticated/);
  assert.equal(/select \*/i.test(previewSql), false);
  assert.equal(/password/i.test(previewSql), false);
  assert.equal(previewSql.includes("drop policy"), false);
  assert.equal(previewSql.includes("create policy"), false);
  assert.equal(previewSql.includes("client_email"), true);
});
