const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const BOOK = require("./booking.js");

test("availability slots stay inside the hours and leave the break", () => {
  assert.deepEqual(BOOK.slotsFor([[9 * 60, 12 * 60]], 60, 0), [9 * 60, 10 * 60, 11 * 60]);
  assert.deepEqual(BOOK.slotsFor([[9 * 60, 12 * 60]], 60, 30), [9 * 60]);
  assert.deepEqual(BOOK.slotsFor([[9 * 60, 10 * 60]], 90, 0), []);
  assert.equal(BOOK.clock(9 * 60 + 30), "09:30");
});

test("a 90-minute session blocks the neighbouring hours, and a week summarizes", () => {
  assert.equal(BOOK.slotsFor([[8 * 60, 19 * 60]], 60, 0).length, 10);
  assert.equal(BOOK.slotsFor([[8 * 60, 19 * 60]], 60, 0)[0], 9 * 60);
  assert.deepEqual(BOOK.blockedStarts([9 * 60], 90, 0), [10 * 60]);
  assert.deepEqual(BOOK.blockedStarts([9 * 60], 90, 30), [10 * 60]);
  assert.deepEqual(BOOK.tidySlots([9 * 60, 10 * 60, 11 * 60, 12 * 60], 90, 30), [9 * 60, 11 * 60]);
  assert.deepEqual(BOOK.tidySlots([9 * 60, 10 * 60, 12 * 60], 90, 0), [9 * 60, 12 * 60]);
  const slots = [[9 * 60, 10 * 60], [9 * 60, 10 * 60], [9 * 60, 10 * 60], [9 * 60, 10 * 60], [9 * 60, 10 * 60], [], []];
  assert.equal(BOOK.daySpan(slots), "Mon–Fri");
  assert.equal(BOOK.slotCount(slots), 10);
  assert.equal(BOOK.slotFace("2026-12-01T09:00:00.000Z", "Europe/Warsaw", "Warsaw", "Europe/London"), "10:00 Warsaw · 09:00 your time");
  assert.equal(BOOK.slotFace("2026-12-01T09:00:00.000Z", "Europe/Warsaw", "Warsaw", "Europe/Warsaw"), "10:00");
});

test("a guest needs a name and one way to be reached", () => {
  assert.equal(BOOK.guestOk("", "a@b.co", "", ""), "Add your name.");
  assert.equal(BOOK.guestOk("Ada", "", "", ""), "Add an email, a WhatsApp number, or a phone number.");
  assert.equal(BOOK.guestOk("Ada", "not-an-email", "", ""), "That email does not look right.");
  assert.equal(BOOK.guestOk("Ada", "", "+48 600", ""), "");
  assert.equal(BOOK.guestOk("Ada", "", "", "+48 600"), "");
  assert.equal(BOOK.guestOk("Ada", "ada@example.com", "", ""), "");
  const src = fs.readFileSync(path.join(__dirname, "booking.js"), "utf8");
  assert.match(src, /id="bkNews" type="checkbox" checked/);
  assert.match(src, /Send me FasciApp news/);
});

test("booking requests stay private to the practitioner", () => {
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130180000_booking.sql"), "utf8");
  assert.match(sql, /practitioner_id = \(select auth\.uid\(\)\)|practitioner_id = who/);
  assert.match(sql, /for select to authenticated/);
  assert.equal(/for select to anon/.test(sql), false);
  assert.match(sql, /grant execute on function public\.fa_place_guest_booking[\s\S]*to service_role/);
  assert.match(sql, /interval '12 hours'/);
  assert.match(sql, /interval '28 days'/);
  assert.match(sql, /status in \('requested', 'accepted'\)/);
  const next = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130190000_booking_slots.sql"), "utf8");
  assert.match(next, /availability_slots/);
  assert.match(next, /at time zone a\.tz/);
  assert.match(next, /drop table if exists public\.availability_hours/);
  const nine = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130200000_booking_slot_nine.sql"), "utf8");
  assert.match(nine, /start_min < 540/);
  assert.match(nine, /09:00 to 18:00/);
  const gap = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130220000_booking_slot_gap.sql"), "utf8");
  assert.match(gap, /a\.session_minutes \+ a\.break_minutes/);
  assert.match(gap, /p_minutes \+ p_break/);
  const fn = fs.readFileSync(path.join(__dirname, "../supabase/functions/booking-request/index.ts"), "utf8");
  assert.match(fn, /TURNSTILE_SECRET/);
  assert.match(fn, /BREVO_API_KEY/);
  assert.match(fn, /listIds: \[4\]/);
  assert.match(fn, /body\.news === true/);
  assert.match(fn, /Add an email, a WhatsApp number, or a phone number/);
  const news = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130210000_booking_guest_news.sql"), "utf8");
  assert.match(news, /newsletter_opt_in boolean not null default false/);
  assert.match(news, /newsletter_opt_in_at timestamptz/);
  assert.match(news, /p_news boolean/);
  assert.match(fn, /booking_rate/);
  assert.match(fn, /Open in FasciApp/);
});
