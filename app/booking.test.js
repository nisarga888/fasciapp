const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const BOOK = require("./booking.js");

test("availability slots stay inside the hours and leave the break", () => {
  assert.deepEqual(BOOK.slotsFor([[9 * 60, 12 * 60]], 60, 0), [9 * 60, 10 * 60, 11 * 60]);
  assert.deepEqual(BOOK.slotsFor([[9 * 60, 12 * 60]], 60, 30), [9 * 60, 10 * 60 + 30]);
  assert.deepEqual(BOOK.slotsFor([[9 * 60, 10 * 60]], 90, 0), []);
  assert.equal(BOOK.clock(9 * 60 + 30), "09:30");
});

test("a guest needs a name and one way to be reached", () => {
  assert.equal(BOOK.guestOk("", "a@b.co", ""), "Add your name.");
  assert.equal(BOOK.guestOk("Ada", "", ""), "Add an email or a WhatsApp number.");
  assert.equal(BOOK.guestOk("Ada", "not-an-email", ""), "That email does not look right.");
  assert.equal(BOOK.guestOk("Ada", "", "+48 600"), "");
  assert.equal(BOOK.guestOk("Ada", "ada@example.com", ""), "");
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
  const fn = fs.readFileSync(path.join(__dirname, "../supabase/functions/booking-request/index.ts"), "utf8");
  assert.match(fn, /TURNSTILE_SECRET/);
  assert.match(fn, /BREVO_API_KEY/);
  assert.match(fn, /booking_rate/);
  assert.match(fn, /Open in FasciApp/);
});
