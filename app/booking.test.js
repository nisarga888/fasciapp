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

test("the break shifts the start times, and a week summarizes", () => {
  assert.equal(BOOK.slotsFor([[8 * 60, 19 * 60]], 60, 0).length, 10);
  assert.equal(BOOK.slotsFor([[8 * 60, 19 * 60]], 60, 0)[0], 9 * 60);
  assert.deepEqual(BOOK.startTimes(60, 0), [9, 10, 11, 12, 13, 14, 15, 16, 17, 18].map(h => h * 60));
  assert.deepEqual(BOOK.startTimes(60, 15), [9 * 60, 10 * 60 + 15, 11 * 60 + 30, 12 * 60 + 45, 14 * 60, 15 * 60 + 15, 16 * 60 + 30, 17 * 60 + 45]);
  assert.deepEqual(BOOK.startTimes(90, 30), [9, 11, 13, 15, 17].map(h => h * 60));
  assert.deepEqual(BOOK.startTimes(90, 0), [9 * 60, 10 * 60 + 30, 12 * 60, 13 * 60 + 30, 15 * 60, 16 * 60 + 30]);
  assert.deepEqual(BOOK.mapSlots([9 * 60, 10 * 60, 11 * 60], 60, 15), [9 * 60, 10 * 60 + 15, 11 * 60 + 30]);
  assert.deepEqual(BOOK.mapSlots([9 * 60, 10 * 60, 11 * 60, 12 * 60, 13 * 60, 14 * 60, 15 * 60, 16 * 60, 17 * 60, 18 * 60], 90, 30), [9, 11, 13, 15, 17].map(h => h * 60));
  assert.deepEqual(BOOK.tidySlots([9 * 60, 10 * 60, 12 * 60], 90, 0), [9 * 60, 12 * 60]);
  assert.deepEqual(BOOK.ownPlan([9 * 60], [7 * 60 + 30], 60, 0).extraOn, [7 * 60 + 30]);
  assert.deepEqual(BOOK.ownPlan([9 * 60], [9 * 60 + 30], 60, 0).extraOff, [9 * 60 + 30]);
  assert.deepEqual(BOOK.ownPlan([], [19 * 60, 19 * 60 + 30], 60, 0).extraOn, [19 * 60]);
  assert.deepEqual(BOOK.ownPlan([], [19 * 60, 19 * 60 + 30], 60, 0).extraOff, [19 * 60 + 30]);
  assert.equal(BOOK.minsOf("07:30"), 7 * 60 + 30);
  assert.equal(BOOK.minsOf("19:00"), 19 * 60);
  const editor = fs.readFileSync(path.join(__dirname, "booking.js"), "utf8");
  assert.match(editor, /id="bkHour"/);
  assert.match(editor, /id="bkMin"/);
  assert.match(editor, /id="bkAdd"/);
  assert.match(editor, /saveQuiet/);
  assert.match(editor, /data-drop/);
  assert.equal(editor.includes('type="time"'), false);
  assert.equal(editor.includes("data-own"), false);
  assert.equal(editor.includes("Break between sessions"), false);
  assert.match(editor, /DAYSHORT = \["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"\]/);
  assert.match(editor, /aria-label="' \+ DAYFULL\[i\] \+ '"/);
  const slots = [[9 * 60, 10 * 60], [9 * 60, 10 * 60], [9 * 60, 10 * 60], [9 * 60, 10 * 60], [9 * 60, 10 * 60], [], []];
  assert.equal(BOOK.daySpan(slots), "Mon–Fri");
  assert.equal(BOOK.slotCount(slots), 10);
  assert.equal(BOOK.slotFace("2026-12-01T09:00:00.000Z", "Europe/Warsaw", "Warsaw", "Europe/London"), "10:00 Warsaw · 09:00 your time");
  assert.equal(BOOK.slotFace("2026-12-01T09:00:00.000Z", "Europe/Warsaw", "Warsaw", "Europe/Warsaw"), "10:00");
  assert.deepEqual(BOOK.weekKeys("2026-11-30", 0), ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  assert.equal(BOOK.rangeText(BOOK.weekKeys("2026-11-30", 0)), "30 Nov – 6 Dec");
  assert.equal(BOOK.rangeText(BOOK.weekKeys("2026-11-30", 1)), "7–13 Dec");
  assert.equal(BOOK.shiftLine("Warsaw", "Europe/Warsaw", 60), "Times in Warsaw time · your time is +1h");
  assert.equal(BOOK.shiftLine("Warsaw", "Europe/Warsaw", 0), "Times in Warsaw time");
  const offer = editor.slice(editor.indexOf("function paintOffer"), editor.indexOf("async function linkedUser"));
  assert.match(offer, /4 weeks ahead/);
  assert.match(offer, /data-bkloc/);
  assert.match(offer, /class="bkTime"/);
  assert.equal(offer.includes("slotFace"), false);
});

test("a guest needs a name and one way to be reached", () => {
  assert.equal(BOOK.guestOk("", "a@b.co", "", ""), "Add your name.");
  assert.equal(BOOK.guestOk("Ada", "", "", ""), "Add an email, a WhatsApp number, or a phone number.");
  assert.equal(BOOK.guestOk("Ada", "not-an-email", "", ""), "That email does not look right.");
  assert.equal(BOOK.guestOk("Ada", "", "+48 600", ""), "");
  assert.equal(BOOK.guestOk("Ada", "", "", "+48 600"), "");
  assert.equal(BOOK.guestOk("Ada", "ada@example.com", "", ""), "");
  const src = fs.readFileSync(path.join(__dirname, "booking.js"), "utf8");
  assert.equal(src.includes("fa_place_guest_booking"), false);
  assert.match(src, /faNeedClient/);
  const gate = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(gate, /id="gateNews" type="checkbox" checked/);
  assert.match(gate, /Send me FasciApp news/);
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
  const step = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130230000_booking_slot_step.sql"), "utf8");
  assert.match(step, /start_min % 15 = 0/);
  assert.match(step, /generate_series\(540, 1140/);
  assert.match(step, /s\.start_min \+ a\.session_minutes <= 1140/);
  const link = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130240000_accept_client_email.sql"), "utf8");
  assert.match(link, /select u\.email into mail from auth\.users/);
  const fn = fs.readFileSync(path.join(__dirname, "../supabase/functions/booking-request/index.ts"), "utf8");
  assert.match(fn, /BREVO_API_KEY/);
  assert.match(fn, /listIds: \[4\]/);
  assert.match(fn, /body\.news === true/);
  assert.match(fn, /action === "news"/);
  assert.match(fn, /Create a free account to request a session/);
  assert.equal(fn.includes("fa_place_guest_booking"), false);
  const news = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130210000_booking_guest_news.sql"), "utf8");
  assert.match(news, /newsletter_opt_in boolean not null default false/);
  assert.match(news, /newsletter_opt_in_at timestamptz/);
  assert.match(news, /p_news boolean/);
  assert.match(fn, /Open in FasciApp/);
  assert.match(fn, /mailto:/);
  assert.match(fn, /https:\/\/wa\.me\//);
  assert.match(fn, /open=inbox&booking=/);
  assert.match(fn, /account_kinds/);
  assert.equal(fn.includes("A signed-in client"), false);
  assert.equal(fn.includes("toUTCString"), false);
  const contact = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130250000_booking_request_contact.sql"), "utf8");
  assert.match(contact, /client_email/);
  assert.match(contact, /auth\.users/);
  assert.match(contact, /security definer/);
  const appSrc = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(appSrc, /get\("open"\)/);
  assert.match(appSrc, /!=="inbox"/);
  assert.match(appSrc, /fa_booking/);
  assert.match(appSrc, /Sign in to open this booking request/);
  assert.equal(BOOK.requestWhen("2026-12-01T14:00:00.000Z", "Europe/Warsaw", "Warsaw"), "Tue 1 Dec 2026, 15:00 (Warsaw time)");
  assert.equal(BOOK.requestWhen("2026-12-01T14:00:00.000Z", "Europe/Warsaw", ""), "Tue 1 Dec 2026, 15:00 (Warsaw time)");
  const mailSql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130270000_client_message_mail.sql"), "utf8");
  assert.match(mailSql, /fa_client_mail_allow/);
  assert.match(mailSql, /interval '5 minutes'/);
  assert.match(mailSql, /fa_queue_guest_mail/);
  assert.match(mailSql, /n >= 3/);
  const push = fs.readFileSync(path.join(__dirname, "../supabase/functions/message-push/index.ts"), "utf8");
  assert.match(push, /replyTo/);
  assert.match(push, /BREVO_API_KEY/);
  assert.match(push, /\?chat=/);
  assert.match(push, /isPractitioner/);
  assert.match(appSrc, /fa_chat/);
  assert.match(appSrc, /Sign in to open this conversation/);
  const book = fs.readFileSync(path.join(__dirname, "booking.js"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(book, /This is how clients see your booking/);
  assert.match(book, /\.from\("practitioners"\)\.select\("user_id"\)/);
  assert.match(book, /p_minutes: state\.minutes, p_break: state\.gap/);
  assert.match(app, /FA_BOOK\.mountProfile\(scr,p,\{preview:own\}\)/);
  assert.equal(app.includes("if(!own&&window.FA_BOOK)"), false);
  assert.match(fs.readFileSync(path.join(__dirname, "index.html"), "utf8"), /id="authName"/);
  assert.match(app, /Add your name\./);
  assert.match(book, /id="bkName"/);
  const names = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130310000_client_names.sql"), "utf8");
  assert.match(names, /function public\.fa_client_label/);
  assert.match(names, /split_part\(coalesce\(u\.email, ''\), '@', 1\)/);
  assert.match(names, /planned_sessions/);
  assert.equal(/FasciApp member/.test(names), true);
  assert.match(fn, /fa_client_label/);
  assert.match(push, /fa_client_label/);
  assert.match(push, /clientReach/);
  const intake = fs.readFileSync(path.join(__dirname, "intake.js"), "utf8");
  assert.equal(intake.includes("Your client intake link"), false);
  assert.match(intake, /data-inlist/);
  const scan = fs.readFileSync(path.join(__dirname, "assessment.html"), "utf8");
  assert.match(scan, /Send to client/);
  assert.match(scan, /Your FasciApp intake form/);
  assert.match(scan, /data-send="mail"/);
});

test("multi-location offers group times per location and zone", () => {
  const offer = {
    session_minutes: 90, tz: "Europe/Paris", city_label: "",
    locations: [{ label: "Toulouse", tz: "Europe/Paris", country: "France" }, { label: "Dublin", tz: "Europe/Dublin", country: "Ireland" }, { label: "Barcelona", tz: "Europe/Madrid", country: "Spain" }],
    slots: ["2026-12-12T08:30:00Z", "2026-12-17T10:00:00Z", "2026-12-17T23:30:00Z"],
    times: [{ t: "2026-12-12T08:30:00Z", loc: "Toulouse" }, { t: "2026-12-17T10:00:00Z", loc: "Dublin" }, { t: "2026-12-17T23:30:00Z", loc: "Toulouse" }]
  };
  const g = BOOK.offerPlaces(offer);
  assert.deepEqual(g.locs.map(l => l.label), ["Toulouse", "Dublin", "Barcelona"]);
  assert.deepEqual(Object.keys(g.byLoc.Toulouse).sort(), ["2026-12-12", "2026-12-18"]);
  assert.deepEqual(g.byLoc.Dublin["2026-12-17"], ["2026-12-17T10:00:00Z"]);
  assert.deepEqual(g.byLoc.Barcelona, {});
  const legacy = BOOK.offerPlaces({ tz: "Europe/Warsaw", city_label: "Warsaw", slots: ["2026-12-14T09:00:00Z"] });
  assert.deepEqual(legacy.locs.map(l => l.label), ["Warsaw"]);
  assert.deepEqual(legacy.byLoc.Warsaw["2026-12-14"], ["2026-12-14T09:00:00Z"]);
  const keys = BOOK.gridKeys("2026-12-11");
  assert.equal(keys.length, 28);
  assert.equal(keys[27], "2027-01-07");
  assert.equal(BOOK.weekdayOf("2026-12-11"), 4);
});

test("an .ics import becomes busy intervals", () => {
  const ics = [
    "BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:a", "DTSTART:20261214T090000Z", "DTEND:20261214T100000Z", "SUMMARY:Dentist", "END:VEVENT",
    "BEGIN:VEVENT", "UID:b", "DTSTART;TZID=Europe/Paris:20261215T140000", "DTEND;TZID=Europe/Paris:20261215T153000", "END:VEVENT",
    "BEGIN:VEVENT", "UID:c", "DTSTART;VALUE=DATE:20261220", "DTEND;VALUE=DATE:20261221", "END:VEVENT",
    "BEGIN:VEVENT", "UID:d", "DTSTART:20261216T080000Z", "DTEND:20261216T090000Z", "TRANSP:TRANSPARENT", "END:VEVENT",
    "BEGIN:VEVENT", "UID:e", "DTSTART;TZID=Europe/Paris:20261214T183000", "DURATION:PT1H", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4", "EXDATE;TZID=Europe/Paris:20261216T183000", "END:VEVENT",
    "BEGIN:VEVENT", "UID:f", "DTSTART:20261218T090000Z", "DTEND:20261218T100000Z", "STATUS:CANCELLED", "END:VEVENT",
    "END:VCALENDAR"
  ].join("\r\n");
  const out = BOOK.parseIcs(ics, { now: "2026-12-11T10:00:00Z", tz: "Europe/Paris", days: 60 });
  assert.deepEqual(out, [
    { s: "2026-12-14T09:00:00.000Z", e: "2026-12-14T10:00:00.000Z" },
    { s: "2026-12-14T17:30:00.000Z", e: "2026-12-14T18:30:00.000Z" },
    { s: "2026-12-15T13:00:00.000Z", e: "2026-12-15T14:30:00.000Z" },
    { s: "2026-12-19T23:00:00.000Z", e: "2026-12-20T23:00:00.000Z" },
    { s: "2026-12-21T17:30:00.000Z", e: "2026-12-21T18:30:00.000Z" },
    { s: "2026-12-23T17:30:00.000Z", e: "2026-12-23T18:30:00.000Z" }
  ]);
  assert.equal(BOOK.zonedUtc(2027, 3, 28, 12, 0, "Europe/Paris").toISOString(), "2027-03-28T10:00:00.000Z");
});

test("multi-location availability and Calendar Sync stay owner-only", () => {
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261211120000_multi_location_booking.sql"), "utf8");
  ["availability_locations", "availability_dates", "busy_blocks", "calendar_feeds"].forEach(t => {
    assert.match(sql, new RegExp("alter table public\\." + t + " enable row level security"));
    assert.match(sql, new RegExp("revoke all on table public\\." + t + " from public, anon, authenticated"));
  });
  assert.match(sql, /grant select on table public\.calendar_feeds to authenticated;/);
  assert.equal(/to anon/.test(sql.split("revoke all on function")[0]), false);
  assert.match(sql, /create or replace function public\.fa_open_slots\(p_user uuid\)\nreturns table\(starts_at timestamptz\)/);
  assert.match(sql, /add column if not exists location text/);
  assert.match(sql, /booking_request_location before insert on public\.booking_requests/);
  const fn = fs.readFileSync(path.join(__dirname, "../supabase/functions/calendar-ics/index.ts"), "utf8");
  assert.match(fn, /\^\[0-9a-f\]\{64\}\$/);
  assert.match(fn, /text\/calendar/);
  assert.match(fn, /cancelled_at/);
  assert.match(fs.readFileSync(path.join(__dirname, "../supabase/config.toml"), "utf8"), /\[functions\.calendar-ics\]\nverify_jwt = false/);
  const src = fs.readFileSync(path.join(__dirname, "booking.js"), "utf8");
  assert.match(src, /not a live Google connection/);
  assert.equal(/OAuth|Connect Google/i.test(src), false);
});

test("Your availability holds the location picker and one city per date", () => {
  const src = fs.readFileSync(path.join(__dirname, "booking.js"), "utf8");
  const at = src.indexOf("function editorHtml");
  const html = src.slice(at, src.indexOf("function readFields"));
  assert.ok(html.indexOf('<select id="bkTz"') < html.indexOf("+ where"));
  assert.ok(html.indexOf("+ where") < html.indexOf("Session length"));
  assert.match(html, /id="bkLoc"/);
  assert.equal(src.includes('id="bkDates"'), false);
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261211130000_one_city_per_date.sql"), "utf8");
  assert.match(sql, /create trigger availability_dates_one_city\s+before insert or update on public\.availability_dates/);
  assert.match(sql, /d\.location is distinct from new\.location/);
  assert.match(sql, /A date can only belong to one location\./);
});
