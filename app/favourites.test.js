const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const FAV = require("./favourites.js");
const SHARE = require("./share.js");

test("a favourite keeps a safe link, a source line, and both actions", () => {
  assert.equal(FAV.httpUrl("https://fasciapp.app/lab/mood/tired"), "https://fasciapp.app/lab/mood/tired");
  assert.equal(FAV.httpUrl("javascript:alert(1)"), "");
  assert.equal(FAV.httpUrl("https://user:pass@example.com/a"), "");
  const web = FAV.webItem("https://example.com/read", "");
  assert.equal(web.kind, "web");
  assert.equal(web.source, "web");
  assert.equal(web.title, "example.com");
  const lab = FAV.normalize({ kind: "lab", ref: "books/feel-to-heal", title: "Feel to Heal", url: "https://fasciapp.app/lab/books/feel-to-heal", source: "FasciApp Lab" });
  assert.equal(lab.source, "FasciApp Lab");
  const tool = FAV.normalize({ kind: "toolkit", ref: "abc", title: "Calendar 2027", url: "https://example.com/cal", source: "Nisarga Eryk Dobosz" });
  assert.equal(tool.source, "from Nisarga Eryk Dobosz");
  const named = FAV.normalize({ kind: "toolkit", ref: "abc", title: "Calendar 2027", url: "https://example.com/cal", source: "from Nisarga Eryk Dobosz" });
  assert.equal(named.source, "from Nisarga Eryk Dobosz");
  assert.equal(FAV.normalize({ kind: "nope", ref: "a", title: "A", url: "https://example.com" }), null);
  const marks = FAV.marks(FAV.preset("mood"));
  assert.match(marks, /data-keep-share/);
  assert.match(marks, /data-keep=/);
  assert.match(marks, /Save to My Favourites/);
  assert.match(marks, /Share Mood Shift/);
  assert.match(marks, /https:\/\/fasciapp\.app\/lab\/mood/);
  const journal = FAV.preset("journal");
  assert.equal(journal.url, "https://fasciapp.app/lab/journal");
  assert.equal(journal.kind, "journal");
  assert.equal(Object.prototype.hasOwnProperty.call(journal, "body"), false);
  assert.match(FAV.marks(journal, "inline"), /lab\/journal/);
  assert.equal(/mood_notes|Good day|body weather/i.test(JSON.stringify(journal)), false);
  assert.equal(FAV.isMissing({ message: "Could not find the table public.user_favourites in the schema cache" }), true);
  assert.equal(FAV.isMissing({ code: "42P01", message: "relation does not exist" }), true);
  assert.equal(FAV.isMissing({ message: "permission denied" }), false);
});

test("the picker and the saved list are A to Z, skipping a leading number", () => {
  assert.equal(FAV.titleKey("4-7-8 Breathing"), "Breathing");
  assert.equal(FAV.titleKey("21-day Breath Journey"), "day Breath Journey");
  assert.equal(FAV.titleKey("Calendar 2027"), "Calendar 2027");
  assert.equal(FAV.titleKey("  — apple"), "apple");
  const titles = ["zebra", "4-7-8 Breathing", "Apple", "calm", "21-day Breath Journey"];
  const got = FAV.sorted(titles.map(title => ({ title }))).map(r => r.title);
  const opt = { sensitivity: "base", numeric: true };
  const expect = titles.slice().sort((a, b) => FAV.titleKey(a).localeCompare(FAV.titleKey(b), undefined, opt) || a.localeCompare(b, undefined, opt));
  assert.deepEqual(got, expect);
  assert.ok(got.indexOf("Apple") < got.indexOf("4-7-8 Breathing"));
  assert.ok(got.indexOf("4-7-8 Breathing") < got.indexOf("calm"));
  assert.ok(got.indexOf("calm") < got.indexOf("zebra"));
  const pick = FAV.choices();
  assert.equal(pick.length, 11);
  assert.deepEqual(pick.map(r => r.kind), pick.map(() => "section"));
  const names = pick.map(r => r.title);
  const ordered = names.slice().sort((a, b) => FAV.byTitle({ title: a }, { title: b }));
  assert.deepEqual(names, ordered);
  assert.equal(names.includes("Box breathing"), false);
  assert.equal(names.includes("Box Breathing · 4-4-4-4"), false);
  ["Breathe Now", "Mood Shift", "Breathing practices", "21-day Breath Journey", "E-books / Reading", "Listen", "Watch", "E-courses", "Free live sessions", "Blog", "Quote of the week"].forEach(name => {
    assert.equal(names.includes(name), true, name);
  });
  assert.equal(FAV.clusterOf({ kind: "web", ref: "https://a.example", title: "A" }), "web");
  assert.equal(FAV.clusterOf({ kind: "toolkit", ref: "abc", title: "Calendar 2027" }), "toolkit");
  assert.equal(FAV.clusterOf({ kind: "gift", ref: "box-4", title: "Box Breathing · 4-4-4-4" }), "gifts");
  assert.equal(FAV.clusterOf({ kind: "lab", ref: "breathing/box", title: "Box breathing" }), "breath");
  assert.equal(FAV.clusterOf({ kind: "mood", ref: "tired", title: "Tired" }), "mood");
  assert.equal(FAV.clusterOf({ kind: "lab", ref: "watch/intro", title: "Intro" }), "watch");
  assert.equal(FAV.clusterOf({ kind: "lab", ref: "books/blog", title: "Blog", url: "https://fasciapp.app/lab/books/blog" }), "blog");
  assert.equal(FAV.clusterOf({ kind: "lab", ref: "books/feel-to-heal", title: "Feel to Heal" }), "books");
  assert.equal(FAV.clusterOf({ kind: "section", ref: "gifts", title: "Breathe Now" }), "gifts");
  assert.equal(FAV.clusterOf({ kind: "section", ref: "breathing", title: "Breathe Now" }), "gifts");
  assert.equal(FAV.clusterOf({ kind: "section", ref: "breathing", title: "Breath Gifts" }), "gifts");
  assert.equal(FAV.clusterOf({ kind: "section", ref: "breathing", title: "Breathing practices" }), "breath");
  const groups = FAV.groupsOf([
    { kind: "web", ref: "https://z.example", title: "Zebra link", source: "web" },
    { kind: "gift", ref: "box-4", title: "Box Breathing · 4-4-4-4", source: "FasciApp Lab" },
    { kind: "toolkit", ref: "1", title: "Private sessions", source: "from Aisha" },
    { kind: "section", ref: "listen", title: "Listen", source: "FasciApp Lab" }
  ]);
  assert.deepEqual(groups.map(g => g.title), ["Breathe Now", "From practitioners", "Listen", "Web links"].sort((a, b) => FAV.byTitle({ title: a }, { title: b })));
  const src = fs.readFileSync(path.join(__dirname, "favourites.js"), "utf8");
  assert.match(src, /sorted\(readLocal/);
  assert.match(src, /Paste a web address/);
  assert.match(src, /favGroup/);
});

test("old Lab links for the journal and the quote still open, and the journey card drops Breath Buddy", () => {
  assert.equal(SHARE.redirectTarget("/lab/journal"), "/app/?lab=journal");
  assert.equal(SHARE.redirectTarget("/lab/quote"), "/app/?lab=quote");
  assert.equal(SHARE.redirectTarget("/lab/mood/tired"), "/app/?lab=mood&feel=tired");
  assert.equal(SHARE.redirectTarget("/lab/journey"), "/app/?lab=journey");
  const page = fs.readFileSync(path.join(__dirname, "../404.html"), "utf8");
  assert.match(page, /lab=journal/);
  assert.match(page, /lab=quote/);
  const plus = fs.readFileSync(path.join(__dirname, "lab-plus.js"), "utf8");
  assert.match(plus, /section === "journal"/);
  assert.equal(/Breath Buddy/.test(plus), false);
  assert.match(plus, /priceLine/);
  const journal = fs.readFileSync(path.join(__dirname, "journal.js"), "utf8");
  assert.match(journal, /preset\("journal"\)/);
  assert.equal(/data-keep-line="\$\{/.test(journal), false);
  const profile = fs.readFileSync(path.join(__dirname, "cal.js"), "utf8");
  assert.match(profile, /"Favourites"/);
  assert.match(profile, /listed==="1"/);
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261129193000_user_favourites.sql"), "utf8");
  assert.match(sql, /user_id uuid not null references auth\.users/);
  assert.match(sql, /using \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(sql, /with check \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(sql, /grant select, insert, update, delete on table public\.user_favourites to authenticated/);
  assert.equal(/to anon/.test(sql), false);
});
