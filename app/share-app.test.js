const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const LAB = require("./lab-share.js");
const SHARE = require("./share.js");
const read = f => fs.readFileSync(path.join(__dirname, f), "utf8");

test("every share sheet offers Share in FasciApp and none offers Send to my practitioner", () => {
  const lab = LAB.sheetHtml({ title: "When Panic Comes", url: "https://fasciapp.app/lab/books/when-panic-comes", label: "fasciapp.app/lab/books/when-panic-comes" });
  const profile = SHARE.shareSheetHtml({ label: "fasciapp.app/aisha-archer" });
  const place = SHARE.shareSheetHtml({ title: "Share Belgium", label: "fasciapp.app/belgium", native: true });
  [lab, profile, place].forEach(html => {
    assert.match(html, /Share in FasciApp/);
    assert.match(html, /data-app/);
    assert.equal(/Send to my practitioner|data-pract/.test(html), false);
  });
  const myLab = read("my-lab.js");
  assert.match(myLab, /Share in FasciApp/);
  assert.match(myLab, /faShareInApp/);
});

test("every entry point opens a sheet that has the button", () => {
  const app = read("app.js");
  assert.match(app, /\[data-app\]"\)\)\{d\.remove\(\);faShareInApp\(model\)/);
  assert.match(app, /t\.closest\("\[data-app\]"\)\)\{faClosePops\(\);faShareInApp\(/);
  assert.equal(/matchMedia\("\(pointer: coarse\)"\)/.test(app.split("window.faOpenShare=")[1].slice(0, 1200)), false);
  assert.match(app, /share-app\.js\?v=/);
  assert.match(read("sw.js"), /"share-app\.js"/);
});

test("a share is a title line, a fasciapp.app link and an optional short note", () => {
  const body = LAB.shareBody({ title: "  When   Panic Comes ", url: "https://fasciapp.app/lab/books/when-panic-comes" }, "  For you\nthis week ");
  assert.equal(body, "When Panic Comes\nhttps://fasciapp.app/lab/books/when-panic-comes\nFor you this week");
  assert.ok(body.length < 1000);
  const n = LAB.shareNote(body);
  assert.equal(n.title, "When Panic Comes");
  assert.equal(n.note, "For you this week");
  assert.equal(n.type, "Book");
  const plain = LAB.shareNote(LAB.shareBody({ title: "Watch", url: "https://fasciapp.app/lab/watch/some-video" }, ""));
  assert.equal(plain.note, "");
  assert.equal(plain.type, "Video");
  assert.equal(LAB.shareBody({ title: "x".repeat(400), url: "https://fasciapp.app/lab/watch" }, "y".repeat(900)).length < 1000, true);
});

test("only fasciapp.app links turn into cards", () => {
  assert.equal(LAB.shareNote("Hello\nhttps://evil.example/lab/books/x"), null);
  assert.equal(LAB.shareNote("Hello\nhttps://fasciapp.app.evil.example/lab/books/x"), null);
  assert.equal(LAB.shareNote("Hello\nhttp://fasciapp.app/lab/books/x"), null);
  assert.equal(LAB.shareNote("Hello\nhttps://fasciapp.app/lab/books/x y"), null);
  assert.equal(LAB.shareNote("Hello there"), null);
  assert.equal(LAB.shareNote("a\nhttps://fasciapp.app/lab/watch\nb\nc"), null);
  assert.equal(LAB.shareNote("\nhttps://fasciapp.app/lab/watch"), null);
});

test("types read well for every kind of link", () => {
  const t = u => LAB.shareType(u, s => s === "aisha-archer");
  assert.equal(t("https://fasciapp.app/lab/breathing/box"), "Breathing practice");
  assert.equal(t("https://fasciapp.app/lab/breathing/gifts/calm"), "Breathe Now");
  assert.equal(t("https://fasciapp.app/lab/courses/breathe-online"), "Course");
  assert.equal(t("https://fasciapp.app/lab/quote"), "Quote");
  assert.equal(t("https://fasciapp.app/p/jane/toolkit"), "Toolkit");
  assert.equal(t("https://fasciapp.app/aisha-archer"), "Practitioner");
  assert.equal(t("https://fasciapp.app/belgium"), "Place");
  assert.equal(t("https://fasciapp.app/poland/krakow"), "Place");
});

test("the picker only talks to the member search and the message sender", () => {
  const full = read("share-app.js");
  const src = full.split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");
  assert.match(src, /rpc\("fa_search_members"/);
  assert.match(src, /DB\.sendMsg/);
  assert.equal(/email|phone|whatsapp|account_kinds|auth\.users/i.test(src), false);
  assert.equal(/password|secret|vapid/i.test(src), false);
  assert.match(src, /MAX_TO=5/);
  assert.match(src, /MIN_Q=2/);
  assert.match(src, /Sent to /);
});

test("the member search is safe by design", () => {
  const dir = path.join(__dirname, "..", "supabase", "migrations");
  const file = fs.readdirSync(dir).find(f => /share_in_fasciapp/.test(f));
  const sql = fs.readFileSync(path.join(dir, file), "utf8");
  assert.match(sql, /returns table \(id uuid, name text, photo text, role text\)/);
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public/);
  assert.match(sql, /if me is null then\s+return;/);
  assert.match(sql, /least\(greatest\(coalesce\(p_limit, 20\), 1\), 20\)/);
  assert.match(sql, /char_length\(needle\) >= 2/);
  assert.match(sql, /position\(needle in/);
  assert.match(sql, /p\.consent is not false/);
  assert.match(sql, /admin_hidden/);
  assert.match(sql, /revoke all on function public\.fa_search_members\(text, integer\) from public, anon/);
  assert.match(sql, /grant execute on function public\.fa_search_members\(text, integer\) to authenticated/);
  const code = sql.split("\n").filter(l => !/^\s*--/.test(l)).join("\n");
  assert.equal(/u\.email|\.phone|whatsapp|split_part/i.test(code), false);
  assert.equal(/vapid|hook_secret|push_config/i.test(code), false);
  assert.equal(/\bfold_from constant text := '([^']*)'/.exec(sql)[1].length, /\bfold_to\s+constant text := '([^']*)'/.exec(sql)[1].length);
});
