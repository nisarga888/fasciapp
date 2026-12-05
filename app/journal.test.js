const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const JOURNAL = require("./journal.js");

test("gratitude keeps three short lines and a Sunday month", () => {
  const clean = JOURNAL.cleanGratitude({ line1: "  morning light  ", line2: "", line3: "x".repeat(200), thoughts: "  a quiet hour  " });
  assert.equal(clean.line1, "morning light");
  assert.equal(clean.line3.length, 160);
  assert.equal(clean.thoughts, "a quiet hour");
  assert.equal(JOURNAL.filledGratitude(clean), true);
  assert.equal(JOURNAL.filledGratitude({ line1: "", line2: "", line3: "", thoughts: "" }), false);
  const cells = JOURNAL.gratitudeMonth(2026, 10);
  assert.equal(cells[0], "2026-11-01");
  assert.equal(cells.filter(Boolean).length, 30);
  const html = JOURNAL.gratitudeHtml({
    day: "2026-11-30", gy: 2026, gm: 10, on: true,
    gmap: { "2026-11-30": { line1: "tea", line2: "", line3: "", thoughts: "" } }
  });
  assert.match(html, /Three things I'm grateful for\./);
  assert.match(html, /data-gj="line1"/);
  assert.match(html, /data-gj="line2"/);
  assert.match(html, /data-gj="line3"/);
  assert.match(html, /Daily thoughts \/ insights/);
  assert.match(html, /Optional/);
  assert.match(html, /Save today/);
  const month = JOURNAL.gratitudeHtml({
    day: "2026-11-28", gy: 2026, gm: 10, on: true, gview: "month",
    gmap: { "2026-11-28": { line1: "tea", line2: "a walk", line3: "", thoughts: "One quiet line\nAnother\nAnd a third\nSkip me" } }
  });
  assert.match(month, /gjCloud/);
  assert.match(month, /gjDay has a1/);
  assert.match(month, /Sat 28 Nov/);
  assert.match(month, /tea · a walk — One quiet line/);
  assert.match(month, /gjList/);
  assert.equal(month.includes("Body weather and earlier notes"), false);
  assert.equal(month.includes("data-gj-old"), false);
  assert.match(month, /class="gjDow"/);
  assert.match(month, /isToday/);
  assert.equal(month.includes("Save today"), false);
  const peek = JOURNAL.gratitudeHtml({
    day: "2026-11-28", gy: 2026, gm: 10, on: true, gview: "preview",
    gmap: { "2026-11-28": { line1: "tea", line2: "a walk", line3: "", thoughts: "One quiet line\nAnother\nAnd a third\nSkip me" } }
  });
  assert.match(peek, /tea/);
  assert.match(peek, /One quiet line/);
  assert.equal(peek.includes("Skip me"), false);
  assert.match(peek, /data-gj-edit/);
  assert.match(peek, /data-gj-shut/);
  assert.equal(html.includes("Body weather and earlier notes"), false);
  assert.equal(html.includes("data-gj-old"), false);
  assert.equal(peek.includes("Body weather and earlier notes"), false);
  const src = fs.readFileSync(path.join(__dirname, "journal.js"), "utf8");
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130080000_gratitude_journal.sql"), "utf8");
  const packed = JOURNAL.previewPack({ gratitude: [{ day: "2026-11-28", line1: "Tea", line2: "A walk", line3: "", thoughts: "Quiet" }], notes: [{ mood: "weather", body: '{"w":"foggy","note":"heavy"}', day: "2026-11-29" }] });
  assert.equal(packed.map["2026-11-28"].line1, "Tea");
  assert.equal(packed.byDay["2026-11-29"].w, "foggy");
  assert.match(src, /state\.preview/);
  assert.match(src, /gratitude_entries/);
  assert.match(src, /Saved on this phone/);
  assert.match(sql, /primary key \(user_id, day\)/);
  assert.match(sql, /\(select auth\.uid\(\)\) = user_id/);
  assert.match(sql, /grant select, insert, update, delete on table public\.gratitude_entries to authenticated/);
  assert.equal(/to anon/.test(sql), false);
});

test("body weather keeps six feelings and a gentle disclaimer", () => {
  assert.deepEqual(JOURNAL.WEATHERS.map(w => w.label), ["Sunny", "Partly cloudy", "Foggy", "Windy", "Stormy", "Frozen"]);
  assert.equal(JOURNAL.AREAS.neck.label, "Neck");
  assert.equal(JOURNAL.AREAS["lower-back"].label, "Lower back");
  assert.match(JOURNAL.DISCLAIMER, /not a diagnosis or medical advice/);
  const src = fs.readFileSync(path.join(__dirname, "journal.js"), "utf8");
  assert.match(src, /How’s your body weather today\?/);
  assert.match(src, /faProfileSession/);
  assert.equal(/cure|treat your|medical condition/i.test(src), false);
  assert.match(src, /mood: "journal"/);
  assert.match(src, /mood: "weather"/);
});

test("a weather check-in round-trips without touching a plain journal note", () => {
  const raw = JOURNAL.encodeWeather({ w: "partly", areas: ["neck", "nope", "lower-back", "neck"], intensity: 9, note: "  Neck tight after sitting  " });
  const parsed = JOURNAL.parseWeather(raw);
  assert.equal(parsed.w, "partly");
  assert.deepEqual(parsed.areas, ["neck", "lower-back"]);
  assert.equal(parsed.intensity, 2);
  assert.equal(parsed.note, "Neck tight after sitting");
  assert.equal(raw.includes("journal"), false);
  assert.equal(JOURNAL.parseWeather("a plain note about the day"), null);
  assert.equal(JOURNAL.parseWeather('{"w":"journal"}'), null);
  assert.equal(JOURNAL.recallLine(parsed), "Partly cloudy · neck and lower back, strong.");
});

test("the week starts Monday and the streak stops at a gap", () => {
  assert.deepEqual(JOURNAL.weekDays("2026-11-29"), ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]);
  assert.equal(JOURNAL.streakCount(["2026-11-27", "2026-11-28", "2026-11-29"], "2026-11-29"), 3);
  assert.equal(JOURNAL.streakCount(["2026-11-27", "2026-11-28"], "2026-11-29"), 2);
  assert.equal(JOURNAL.streakCount(["2026-11-20"], "2026-11-29"), 0);
  const cells = JOURNAL.monthGrid(2026, 10).filter(Boolean);
  assert.equal(cells.length, 30);
  assert.equal(cells[0], "2026-11-01");
  assert.equal(cells[29], "2026-11-30");
});

test("insights wait for enough of the person’s own check-ins", () => {
  const few = JOURNAL.insightFor([{ day: "2026-11-29", w: "sunny", areas: ["neck"], intensity: 0, note: "" }]);
  assert.equal(few.ready, false);
  assert.match(few.text, /few more check-ins/i);
  assert.match(few.disclaimer, /not a diagnosis/);
  assert.equal(few.practice.id, "coherent");

  const entries = [
    { day: "2026-11-02", w: "stormy", areas: ["neck"], intensity: 2, note: "" },
    { day: "2026-11-09", w: "stormy", areas: ["neck"], intensity: 1, note: "" },
    { day: "2026-11-16", w: "partly", areas: ["neck"], intensity: 1, note: "" },
    { day: "2026-11-21", w: "sunny", areas: ["leg"], intensity: 0, note: "" }
  ];
  const found = JOURNAL.insightFor(entries);
  assert.equal(found.ready, true);
  assert.match(found.lead, /Mondays/);
  assert.match(found.lead, /neck/);
  assert.match(found.summary, /Saturday felt the lightest/);
  assert.equal(found.practice.id, "coherent");
  assert.equal(/cure|treat|diagnos/i.test(found.lead + found.text + found.summary), false);
  assert.equal(JOURNAL.practiceFor("belly", "foggy").id, "longer");
  assert.equal(JOURNAL.practiceFor("", "windy").id, "box");
});

test("a day with several notes shows as one card and edits the latest journal row", () => {
  const notes = [
    { id: "j2", mood: "journal", body: "Good day 3", day: "2026-11-29", created_at: "2026-11-29T15:00:00Z" },
    { id: "a1", mood: "anxious", body: "Good day", day: "2026-11-29", created_at: "2026-11-29T09:00:00Z" },
    { id: "j1", mood: "journal", body: "Good day 1", day: null, created_at: "2026-11-29T08:00:00Z" },
    { id: "old", mood: "journal", body: "Yesterday", day: "2026-11-28", created_at: "2026-11-28T08:00:00Z" }
  ];
  const today = JOURNAL.mergeDay(notes, "2026-11-29");
  assert.equal(today.text, "Good day 3");
  assert.deepEqual(today.extras.map(r => r.body), ["Good day 1", "Good day"]);
  assert.equal(today.merged.length, 3);
  const yesterday = JOURNAL.mergeDay(notes, "2026-11-28");
  assert.equal(yesterday.merged.length, 1);
  const insight = JOURNAL.dayInsight({ w: "sunny", areas: ["neck"], intensity: 0, note: "" });
  assert.match(insight.line, /Sunny/);
  assert.match(insight.line, /neck/);
  assert.equal(insight.practice.id, "coherent");
  const src = fs.readFileSync(path.join(__dirname, "journal.js"), "utf8");
  assert.equal(src.includes("faBodyWeather"), false);
  assert.match(src, /eq\("mood", "journal"\)\.order\("created_at", \{ ascending: false \}\)\.limit\(80\)/);
  assert.equal(/Kept on this phone/.test(src), false);
});

test("the weather migration keeps journal notes and the existing owner policy", () => {
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261129180000_body_weather.sql"), "utf8");
  assert.match(sql, /'journal'/);
  assert.match(sql, /'weather'/);
  assert.match(sql, /mood_notes_weather_day_idx/);
  assert.match(sql, /auth\.uid\(\) = user_id/);
  assert.equal(/drop table|delete from/i.test(sql), false);
});
