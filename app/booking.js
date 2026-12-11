/* Practitioner availability and session requests.
   The public profile offers booking only after hours are saved.
   A request is not an instant booking. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.FA_BOOK = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const DAYSHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const DAYFULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function clock(mins) {
    const n = Math.max(0, Math.min(24 * 60, Number(mins) || 0));
    return String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
  }
  function minsOf(value) {
    const m = String(value || "").match(/^(\d{1,2}):(\d{2})/);
    if (!m) return null;
    const h = Number(m[1]), min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    return h * 60 + min;
  }
  const OPEN = 9 * 60;
  const CLOSE = 19 * 60;
  function startTimes(minutes, gap) {
    const length = Number(minutes) === 90 ? 90 : 60;
    const br = Number(gap) === 15 || Number(gap) === 30 ? Number(gap) : 0;
    const step = length + br;
    const out = [];
    for (let t = OPEN; t + length <= CLOSE && out.length < 16; t += step) out.push(t);
    return out;
  }
  function mapSlots(selected, minutes, gap) {
    const grid = startTimes(minutes, gap);
    const picked = [];
    (selected || []).forEach(raw => {
      const t = Number(raw);
      let best = null;
      let bestDist = 1e9;
      grid.forEach(n => {
        const d = Math.abs(n - t);
        if (best == null || d < bestDist || (d === bestDist && n < best)) { best = n; bestDist = d; }
      });
      if (best != null && picked.indexOf(best) < 0) picked.push(best);
    });
    picked.sort((a, b) => a - b);
    return picked;
  }
  function slotsFor(ranges, minutes, gap) {
    const step = Number(minutes) + Number(gap);
    const out = [];
    (ranges || []).forEach(range => {
      let t = Number(range[0]);
      const end = Number(range[1]);
      let guard = 0;
      while (t + Number(minutes) <= end && guard < 24) {
        out.push(t);
        t += step;
        guard += 1;
      }
    });
    return out.filter(t => t >= 9 * 60 && t <= 18 * 60 && t % 60 === 0);
  }
  function overlaps(a, b, minutes, gap) {
    return a !== b && Math.abs(a - b) < Number(minutes) + Number(gap);
  }
  function tidySlots(selected, minutes, gap) {
    const kept = [];
    (selected || []).slice().sort((a, b) => a - b).forEach(t => {
      if (kept.every(s => !overlaps(s, t, minutes, gap))) kept.push(t);
    });
    return kept;
  }
  function blockedStarts(selected, minutes, gap) {
    const off = [];
    startTimes(minutes, gap).forEach(t => {
      if ((selected || []).some(s => overlaps(s, t, minutes, gap))) off.push(t);
    });
    return off;
  }
  function ownPlan(gridOn, extra, minutes, gap) {
    const picked = [];
    [].concat(gridOn || [], extra || []).forEach(raw => {
      const t = Number(raw);
      if (picked.indexOf(t) < 0) picked.push(t);
    });
    const kept = tidySlots(picked, minutes, gap);
    const extraOn = (extra || []).map(Number).filter(t => kept.indexOf(t) >= 0);
    const extraOff = (extra || []).map(Number).filter(t => kept.indexOf(t) < 0);
    return { kept: kept, extraOn: extraOn, extraOff: extraOff };
  }
  function placeName(tz, city) {
    const named = String(city || "").trim();
    if (named) return named;
    const cityPart = String(tz || "").split("/").pop().replace(/_/g, " ");
    return cityPart || "local";
  }
  function slotFace(iso, practTz, city, viewerTz) {
    const there = timeLabel(iso, practTz);
    if (!viewerTz || viewerTz === practTz) return there;
    return there + " " + placeName(practTz, city) + " · " + timeLabel(iso, viewerTz) + " your time";
  }
  function guestOk(name, email, whatsapp, phone) {
    if (!String(name || "").trim()) return "Add your name.";
    const em = String(email || "").trim();
    const wa = String(whatsapp || "").trim();
    const ph = String(phone || "").trim();
    if (!em && !wa && !ph) return "Add an email, a WhatsApp number, or a phone number.";
    if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return "That email does not look right.";
    return "";
  }
  function gridKeys(todayKey) {
    const out = [];
    for (let i = 0; i < 28; i++) out.push(addDaysKey(todayKey, i));
    return out;
  }
  function weekdayOf(key) {
    const p = String(key).split("-").map(Number);
    return (new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() + 6) % 7;
  }
  function shortDay(key) {
    const p = pillParts(key);
    return p.wd + " " + p.day + " " + MONTHS[Number(String(key).slice(5, 7)) - 1];
  }
  function offerPlaces(offer) {
    const base = (offer && offer.tz) || "UTC";
    const locs = [];
    ((offer && offer.locations) || []).forEach(l => {
      const label = String((l && l.label) || "").trim();
      if (label && !locs.some(x => x.label === label)) locs.push({ label: label, tz: l.tz || base, country: String(l.country || "").trim() });
    });
    if (!locs.length) locs.push({ label: String((offer && offer.city_label) || "").trim(), tz: base, country: "" });
    const times = offer && Array.isArray(offer.times) && offer.times.length ? offer.times : ((offer && offer.slots) || []).map(t => ({ t: t, loc: "" }));
    const byLoc = {};
    locs.forEach(l => { byLoc[l.label] = {}; });
    times.forEach(x => {
      const iso = x && (x.t || x);
      if (!iso) return;
      const loc = locs.find(l => l.label === (x.loc || "")) || locs[0];
      const key = dayKey(iso, loc.tz);
      (byLoc[loc.label][key] = byLoc[loc.label][key] || []).push(iso);
    });
    return { locs: locs, byLoc: byLoc };
  }
  function firstOpen(byDay) {
    return Object.keys(byDay || {}).filter(k => byDay[k] && byDay[k].length).sort()[0] || "";
  }
  function placeFull(loc) {
    return [loc.label, loc.country].filter(Boolean).join(", ");
  }
  // Wall-clock time in a zone to a UTC Date.
  function zoneOffset(ms, tz) {
    const o = {};
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).forEach(p => { o[p.type] = p.value; });
    if (o.hour === "24") o.hour = "00";
    return Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute, +o.second) - ms;
  }
  function zonedUtc(y, mo, d, h, mi, tz) {
    const guess = Date.UTC(y, mo - 1, d, h, mi);
    try {
      let t = guess - zoneOffset(guess, tz);
      t = guess - zoneOffset(t, tz);
      return new Date(t);
    } catch (e) { return new Date(guess); }
  }
  const WINZONES = { "W. Europe Standard Time": "Europe/Berlin", "Romance Standard Time": "Europe/Paris", "GMT Standard Time": "Europe/London", "Central European Standard Time": "Europe/Warsaw", "Central Europe Standard Time": "Europe/Budapest", "FLE Standard Time": "Europe/Helsinki", "GTB Standard Time": "Europe/Athens", "E. Europe Standard Time": "Europe/Chisinau", "Eastern Standard Time": "America/New_York", "Central Standard Time": "America/Chicago", "Mountain Standard Time": "America/Denver", "Pacific Standard Time": "America/Los_Angeles", "AUS Eastern Standard Time": "Australia/Sydney", "India Standard Time": "Asia/Kolkata", "Tokyo Standard Time": "Asia/Tokyo", "UTC": "UTC" };
  function realZone(tz, fallback) {
    const z = WINZONES[tz] || tz;
    if (!z) return fallback;
    try { new Intl.DateTimeFormat("en-GB", { timeZone: z }); return z; } catch (e) { return fallback; }
  }
  function icsValue(line) {
    const at = line.indexOf(":");
    if (at < 0) return null;
    const head = line.slice(0, at);
    const semi = head.indexOf(";");
    return { name: (semi < 0 ? head : head.slice(0, semi)).toUpperCase(), params: semi < 0 ? "" : head.slice(semi + 1), value: line.slice(at + 1).trim() };
  }
  function icsWhen(prop, fallbackTz) {
    if (!prop) return null;
    const v = prop.value;
    let m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m) return { allDay: true, y: +m[1], mo: +m[2], d: +m[3], h: 0, mi: 0, tz: fallbackTz };
    m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
    if (!m) return null;
    if (m[7]) return { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], tz: "UTC" };
    const tzid = (prop.params.match(/TZID=("?)([^;"]+)\1/i) || [])[2];
    return { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], tz: realZone(tzid, fallbackTz) };
  }
  function whenMs(w) {
    return zonedUtc(w.y, w.mo, w.d, w.h, w.mi, w.tz).getTime();
  }
  function durationMs(v) {
    const m = String(v || "").match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
    if (!m) return 0;
    return ((+m[2] || 0) * 7 * 86400 + (+m[3] || 0) * 86400 + (+m[4] || 0) * 3600 + (+m[5] || 0) * 60 + (+m[6] || 0)) * 1000;
  }
  function shiftWall(w, days, months) {
    const dt = new Date(Date.UTC(w.y, w.mo - 1 + (months || 0), w.d + (days || 0)));
    return Object.assign({}, w, { y: dt.getUTCFullYear(), mo: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
  }
  // Busy intervals from an .ics file, for the next `days` days.
  function parseIcs(text, opts) {
    opts = opts || {};
    const now = opts.now ? new Date(opts.now).getTime() : Date.now();
    const until = now + (opts.days || 60) * 86400000;
    const from = now - 86400000;
    const fallbackTz = opts.tz || "UTC";
    const lines = String(text || "").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
    const events = [];
    let cur = null;
    lines.forEach(line => {
      if (/^BEGIN:VEVENT/i.test(line)) { cur = { ex: [] }; return; }
      if (/^END:VEVENT/i.test(line)) { if (cur) events.push(cur); cur = null; return; }
      if (!cur) return;
      const p = icsValue(line);
      if (!p) return;
      if (p.name === "EXDATE") p.value.split(",").forEach(v => cur.ex.push({ name: "EXDATE", params: p.params, value: v.trim() }));
      else if (!cur[p.name]) cur[p.name] = p;
    });
    const moved = {};
    events.forEach(ev => {
      if (ev["RECURRENCE-ID"] && ev.UID) {
        const w = icsWhen(ev["RECURRENCE-ID"], fallbackTz);
        if (w) (moved[ev.UID.value] = moved[ev.UID.value] || []).push(whenMs(w));
      }
    });
    const out = [];
    events.forEach(ev => {
      if (ev.STATUS && /CANCELLED/i.test(ev.STATUS.value)) return;
      if (ev.TRANSP && /TRANSPARENT/i.test(ev.TRANSP.value)) return;
      const start = icsWhen(ev.DTSTART, fallbackTz);
      if (!start) return;
      const s0 = whenMs(start);
      let len = 0;
      const end = icsWhen(ev.DTEND, fallbackTz);
      if (end) len = whenMs(end) - s0;
      else if (ev.DURATION) len = durationMs(ev.DURATION.value);
      else if (start.allDay) len = 86400000;
      if (!(len > 0) || len > 14 * 86400000) return;
      const skip = ev.ex.map(x => icsWhen(x, fallbackTz)).filter(Boolean).map(whenMs).concat(ev.RRULE && ev.UID ? (moved[ev.UID.value] || []) : []);
      const push = ms => { if (skip.indexOf(ms) >= 0) return; if (ms + len > from && ms < until) out.push({ s: ms, e: ms + len }); };
      if (!ev.RRULE) { push(s0); return; }
      const rule = {};
      ev.RRULE.value.split(";").forEach(kv => { const i = kv.indexOf("="); if (i > 0) rule[kv.slice(0, i).toUpperCase()] = kv.slice(i + 1); });
      const freq = rule.FREQ;
      const step = Math.max(1, +rule.INTERVAL || 1);
      const count = +rule.COUNT || 0;
      let stop = until;
      if (rule.UNTIL) { const u = icsWhen({ value: rule.UNTIL, params: "" }, start.tz); if (u) stop = Math.min(stop, whenMs(u) + (u.allDay ? 86400000 : 0)); }
      const codes = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
      const byday = freq === "WEEKLY" && rule.BYDAY ? rule.BYDAY.split(",").map(c => codes.indexOf(c.replace(/^[+-]?\d+/, ""))).filter(i => i >= 0) : null;
      let n = 0;
      for (let k = 0; k < 800; k++) {
        let batch = [];
        if (freq === "DAILY") batch = [shiftWall(start, k * step)];
        else if (freq === "WEEKLY") {
          const base = shiftWall(start, k * 7 * step);
          if (byday && byday.length) {
            const wd = (new Date(Date.UTC(start.y, start.mo - 1, start.d)).getUTCDay() + 6) % 7;
            batch = byday.slice().sort((a, b) => a - b).map(i => shiftWall(base, i - wd)).filter(w => whenMs(w) >= s0);
          } else batch = [base];
        } else if (freq === "MONTHLY") batch = [shiftWall(start, 0, k * step)].filter(w => w.d === start.d);
        else if (freq === "YEARLY") batch = [shiftWall(start, 0, k * 12 * step)].filter(w => w.d === start.d);
        else { push(s0); break; }
        let done = false;
        for (const w of batch) {
          const ms = whenMs(w);
          if (ms > stop || (count && n >= count)) { done = true; break; }
          n += 1;
          push(ms);
        }
        if (done) break;
        if (batch.length && whenMs(batch[batch.length - 1]) > until) break;
      }
    });
    out.sort((a, b) => a.s - b.s);
    const merged = [];
    out.forEach(x => {
      const last = merged[merged.length - 1];
      if (last && x.s <= last.e) last.e = Math.max(last.e, x.e);
      else merged.push({ s: x.s, e: x.e });
    });
    return merged.slice(0, 600).map(x => ({ s: new Date(x.s).toISOString(), e: new Date(x.e).toISOString() }));
  }
  function sb() { return (typeof window !== "undefined" && window.faSb) || null; }
  function me() { try { return window.faMe || null; } catch (e) { return null; } }
  function zone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) { return "UTC"; }
  }
  function requestWhen(iso, tz, city) {
    const d = new Date(iso);
    let parts = [];
    try {
      parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz || "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
    } catch (e) { return whenLabel(iso, tz); }
    const get = t => (parts.find(p => p.type === t) || {}).value || "";
    const place = String(city || "").trim() || String(tz || "UTC").split("/").pop().replace(/_/g, " ");
    return get("weekday") + " " + get("day") + " " + get("month") + " " + get("year") + ", " + get("hour") + ":" + get("minute") + " (" + place + " time)";
  }
  function whenLabel(iso, tz) {
    const d = new Date(iso);
    try {
      return new Intl.DateTimeFormat("en-GB", { timeZone: tz || "UTC", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
    } catch (e) { return d.toUTCString(); }
  }
  function dayKey(iso, tz) {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
      const get = t => (parts.find(p => p.type === t) || {}).value || "";
      return get("year") + "-" + get("month") + "-" + get("day");
    } catch (e) { return String(iso).slice(0, 10); }
  }
  function dayLabel(iso, tz) {
    try {
      return new Intl.DateTimeFormat("en-GB", { timeZone: tz || "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
    } catch (e) { return dayKey(iso, tz); }
  }
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function addDaysKey(key, n) {
    const p = String(key || "").split("-").map(Number);
    const dt = new Date(Date.UTC(p[0], (p[1] || 1) - 1, p[2] || 1));
    dt.setUTCDate(dt.getUTCDate() + n);
    return dt.getUTCFullYear() + "-" + String(dt.getUTCMonth() + 1).padStart(2, "0") + "-" + String(dt.getUTCDate()).padStart(2, "0");
  }
  function weekKeys(todayKey, index) {
    const start = addDaysKey(todayKey, Number(index) * 7);
    const days = [];
    for (let i = 0; i < 7; i++) days.push(addDaysKey(start, i));
    return days;
  }
  function rangeText(keys) {
    const list = keys || [];
    const a = list[0] || "";
    const b = list[list.length - 1] || "";
    if (a.length < 10 || b.length < 10) return "";
    const ad = Number(a.slice(8)), bd = Number(b.slice(8));
    const am = MONTHS[Number(a.slice(5, 7)) - 1], bm = MONTHS[Number(b.slice(5, 7)) - 1];
    if (a.slice(0, 7) === b.slice(0, 7)) return ad + "–" + bd + " " + am;
    return ad + " " + am + " – " + bd + " " + bm;
  }
  function daysBetween(a, b) {
    const pa = String(a).split("-").map(Number), pb = String(b).split("-").map(Number);
    return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
  }
  function pillParts(key) {
    const dt = new Date(key + "T12:00:00Z");
    let wd = "";
    try { wd = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(dt); } catch (e) { wd = ""; }
    return { wd: wd, day: String(Number(String(key).slice(8))) };
  }
  function tzShiftMin(iso, practTz, viewerTz) {
    if (!iso || !viewerTz || viewerTz === practTz) return 0;
    const stamp = tz => {
      const o = {};
      new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).forEach(p => { o[p.type] = p.value; });
      if (o.hour === "24") o.hour = "00";
      return Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute);
    };
    try { return Math.round((stamp(viewerTz) - stamp(practTz)) / 60000); } catch (e) { return 0; }
  }
  function shiftLine(city, tz, shiftMin) {
    const place = placeName(tz, city);
    if (!shiftMin) return "Times in " + place + " time";
    const sign = shiftMin > 0 ? "+" : "−";
    const abs = Math.abs(shiftMin);
    const h = Math.floor(abs / 60), m = abs % 60;
    return "Times in " + place + " time · your time is " + sign + (m ? h + "h " + m + "m" : h + "h");
  }
  function timeLabel(iso, tz) {
    try {
      return new Intl.DateTimeFormat("en-GB", { timeZone: tz || "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
    } catch (e) { return ""; }
  }
  function missing(err) {
    return /fa_booking|fa_my_availability|fa_save_availability|fa_save_location_dates|fa_save_busy|fa_calendar_feed|fa_place_booking|fa_my_booking|schema cache|does not exist|PGRST202/i.test(String(err && err.message || err || ""));
  }
  function blank() {
    return { minutes: 60, gap: 0, view: 0, slots: DAYS.map(() => []), extra: DAYS.map(() => []), tz: zone(), city: "", warn: "", locs: [], dates: {}, busy: [], hasRow: false };
  }
  function zoneChoices(current) {
    let list = ["UTC"];
    try { if (Intl.supportedValuesOf) list = Intl.supportedValuesOf("timeZone"); } catch (e) {}
    const cur = current || state.tz;
    if (cur && list.indexOf(cur) < 0) list = [cur].concat(list);
    return list;
  }
  let state = blank();
  let saved = null;
  let editing = false;
  let wantOpen = false;
  let calLoading = false;
  let offerToken = 0;
  function cloneState(src) {
    src = src || state;
    return { minutes: src.minutes, gap: src.gap, view: src.view, tz: src.tz, city: src.city, warn: src.warn || "", slots: src.slots.map(day => day.slice()), extra: (src.extra || DAYS.map(() => [])).map(day => day.slice()) };
  }
  function applyState(src) {
    state.minutes = src.minutes;
    state.gap = src.gap;
    state.view = src.view;
    state.tz = src.tz;
    state.city = src.city;
    state.slots = src.slots.map(day => day.slice());
    state.extra = (src.extra || DAYS.map(() => [])).map(day => day.slice());
    state.warn = src.warn || "";
  }
  function daySpan(slots) {
    const on = [];
    (slots || []).forEach((day, i) => { if (day && day.length) on.push(i); });
    if (!on.length) return "";
    const parts = [];
    let start = on[0], prev = on[0];
    for (let i = 1; i <= on.length; i++) {
      const cur = on[i];
      if (cur === prev + 1) { prev = cur; continue; }
      parts.push(start === prev ? DAYS[start] : DAYS[start] + "–" + DAYS[prev]);
      start = prev = cur;
    }
    return parts.join(", ");
  }
  function slotCount(slots) {
    return (slots || []).reduce((n, day) => n + (day ? day.length : 0), 0);
  }
  function keptDays() {
    return DAYS.map((_, i) => ownPlan(state.slots[i], (state.extra || [])[i], state.minutes, state.gap).kept);
  }
  function summaryHtml() {
    const days = keptDays();
    const n = slotCount(days);
    if (!n) return '<div class="bkSum"><span>Availability</span><button type="button" class="ghost sm" id="bkOpen">Add your availability</button></div>';
    return '<div class="bkSum"><span>Availability · ' + esc(daySpan(days)) + " · " + n + " slot" + (n === 1 ? "" : "s") + (state.locs.length > 1 ? " · " + esc(planSummary()) : "") + '</span><button type="button" class="ghost sm" id="bkOpen">Edit</button></div>' + toolsHtml();
  }
  function toolsHtml() {
    if (!state.hasRow) return "";
    const busy = (state.busy || []).length;
    return '<div class="bkTools"><button type="button" class="bkTool" id="bkSync"><b>Calendar Sync</b><small>' + (busy ? busy + " busy time" + (busy === 1 ? "" : "s") + " blocked" : "Subscribe link · import .ics") + "</small></button></div>";
  }
  function optList(placeholder, count, step) {
    let html = '<option value="">' + placeholder + "</option>";
    for (let i = 0; i < count; i += step) html += '<option value="' + String(i).padStart(2, "0") + '">' + String(i).padStart(2, "0") + "</option>";
    return html;
  }

  function editorHtml() {
    const seg = (group, value, opts) => opts.map(([v, label]) => '<button type="button" data-bk="' + group + '" data-v="' + v + '"' + (Number(value) === Number(v) ? ' class="on"' : "") + ">" + label + "</button>").join("");
    const days = DAYS.map((name, i) => {
      const on = ownPlan(state.slots[i], (state.extra || [])[i], state.minutes, state.gap).kept.length ? " on" : "";
      const view = i === state.view ? " view" : "";
      return '<button type="button" data-day="' + i + '" class="' + (on + view).trim() + '" aria-label="' + DAYFULL[i] + '">' + DAYSHORT[i] + "</button>";
    }).join("");
    const picked = state.slots[state.view] || [];
    const extra = state.extra[state.view] || [];
    const plan = ownPlan(picked, extra, state.minutes, state.gap);
    const chips = startTimes(state.minutes, state.gap).map(t => {
      const on = plan.kept.indexOf(t) >= 0;
      const blocked = !on && plan.kept.some(s => overlaps(s, t, state.minutes, state.gap));
      return '<button type="button" class="bkChip' + (on ? " on" : blocked ? " off" : "") + '" data-slot="' + t + '"' + (blocked ? " disabled" : "") + ">" + clock(t) + "</button>";
    }).join("");
    const own = ownHtml(extra, plan);
    const multi = state.locs.length > 1;
    if (multi && !state.locs.some(l => l.label === pln.loc)) pln.loc = primaryLoc();
    const weekly = !multi || pln.loc === primaryLoc();
    const here = multi ? state.locs.find(l => l.label === pln.loc) : null;
    const shownTz = here && !weekly ? here.tz : state.tz;
    const zones = zoneChoices(shownTz).map(z => '<option value="' + esc(z) + '"' + (z === shownTz ? " selected" : "") + ">" + esc(z) + "</option>").join("");
    const where = multi ? '<label class="lbl">Location<select id="bkLoc" aria-label="Location">' + state.locs.map(l => '<option value="' + esc(l.label) + '"' + (l.label === pln.loc ? " selected" : "") + ">" + esc(placeFull(l)) + "</option>").join("") + "</select></label>" : "";
    const weeklyHtml = weekly
      ? '<p class="bkLab">' + (multi ? "Weekly hours · " + esc(primaryLoc()) : "Days") + '</p><div class="bkDays">' + days + "</div>"
        + '<div class="bkChips">' + chips + '</div><div class="bkOwnRow" id="bkOwnList">' + own + '</div><div class="bkPick"><select id="bkHour" aria-label="Hour">' + optList("Hour", 24, 1) + '</select><select id="bkMin" aria-label="Minutes">' + optList("Min", 60, 5) + '</select><button type="button" class="gold" id="bkAdd">Add</button></div><p class="bkSaved" id="bkSaved" aria-live="polite"></p><p class="bkWarn" id="bkWarn">' + (plan.extraOff.length ? esc(plan.extraOff.map(clock).join(", ")) + (plan.extraOff.length > 1 ? " overlap" : " overlaps") + " another session. Remove it, or turn off the other time." : esc(state.warn || "")) + '</p><button type="button" class="bkCopy" data-copy>Copy to all days</button>'
      : '<p class="bkFine">Your weekly hours belong to ' + esc(primaryLoc()) + ". For " + esc(pln.loc) + ", pick its dates below.</p>";
    const datesBox = multi
      ? '<p class="bkLab">Dates · ' + esc(pln.loc) + '</p><div class="bkPlanBody">' + planHtml() + "</div>"
      : '<details class="bkZones"><summary>Specific dates, next 4 weeks</summary><div class="bkPlanBody">' + planHtml() + "</div></details>";
    return '<div class="bkEdit"><div class="bkHead"><b>Your availability</b><button type="button" class="bkX" data-close aria-label="Close">×</button></div><p class="muted">Clients can request a time. You accept it into this calendar. Times are in your time zone.</p>'
      + '<label class="lbl">Time zone<select id="bkTz" data-loc="' + esc(weekly ? "" : pln.loc) + '">' + zones + "</select></label>"
      + where
      + '<p class="bkLab">Session length</p><div class="bkSeg">' + seg("len", state.minutes, [[60, "60 min"], [90, "90 min"]]) + "</div>"
      + weeklyHtml + datesBox
      + '<label class="lbl">City on the booking card<input id="bkCity" maxlength="80" value="' + esc(state.city) + '" placeholder="e.g. Warsaw"></label>'
      + '<div class="bkFoot"><button type="button" class="ghost" data-cancel>Cancel</button><button type="button" class="gold" id="bkSave">Save availability</button></div><p class="msg" id="bkMsg"></p></div>';
  }
  function readFields() {
    const box = document.getElementById("bookEdit");
    if (!box) return;
    const city = box.querySelector("#bkCity");
    const tz = box.querySelector("#bkTz");
    if (city) state.city = city.value;
    if (tz) {
      const loc = tz.dataset.loc ? state.locs.find(l => l.label === tz.dataset.loc) : null;
      if (loc) loc.tz = tz.value; else { state.tz = tz.value; if (state.locs[0]) state.locs[0].tz = tz.value; }
    }
  }
  function paintHost() {
    const host = document.getElementById("bookEdit");
    if (!host) return;
    if (!editing) {
      host.innerHTML = summaryHtml();
      host.onclick = e => { if (e.target.closest("#bkOpen")) openEditor(); else if (e.target.closest("#bkSync")) openSync(false); };
      return;
    }
    paintEditor();
  }
  function openEditor() {
    editing = true;
    wantOpen = false;
    resetPlan();
    paintHost();
    const el = document.getElementById("bookEdit");
    if (el) el.scrollIntoView({ block: "start" });
  }
  function closeEditor() {
    if (saved) applyState(saved);
    else applyState(blank());
    editing = false;
    paintHost();
  }
  function paintEditor() {
    const host = document.getElementById("bookEdit");
    if (!host) return;
    readFields();
    host.innerHTML = editorHtml();
    host.onclick = onEditor;
    const tz = host.querySelector("#bkTz");
    if (tz) tz.onchange = () => {
      const loc = tz.dataset.loc ? state.locs.find(l => l.label === tz.dataset.loc) : null;
      if (loc) { loc.tz = tz.value; savePlan(); } else state.tz = tz.value;
    };
    const where = host.querySelector("#bkLoc");
    if (where) where.onchange = () => { readFields(); pln.loc = where.value; pln.picked = []; pln.mins = []; pln.msg = ""; paintEditor(); };
    const city = host.querySelector("#bkCity");
    if (city) city.oninput = () => { state.city = city.value; };
  }
  function ownHtml(extra, plan) {
    return (extra || []).map(t => {
      const on = plan.extraOn.indexOf(t) >= 0;
      return '<span class="bkOwn' + (on ? " on" : " off") + '"><b class="bkChip' + (on ? " on" : " off") + '">' + clock(t) + '</b><button type="button" class="bkOwnX" data-drop="' + t + '" aria-label="Remove ' + clock(t) + '">×</button></span>';
    }).join("");
  }
  function warnText() {
    const plan = ownPlan(state.slots[state.view], state.extra[state.view], state.minutes, state.gap);
    if (plan.extraOff.length) return plan.extraOff.map(clock).join(", ") + (plan.extraOff.length > 1 ? " overlap" : " overlaps") + " another session. Remove it, or turn off the other time.";
    return state.warn || "";
  }
  function refreshOwn() {
    const host = document.getElementById("bookEdit");
    if (!host) return;
    const plan = ownPlan(state.slots[state.view], state.extra[state.view], state.minutes, state.gap);
    const list = host.querySelector("#bkOwnList");
    if (list) list.innerHTML = ownHtml(state.extra[state.view], plan);
    const warn = host.querySelector("#bkWarn");
    if (warn) warn.textContent = warnText();
    host.querySelectorAll(".bkChips [data-slot]").forEach(btn => {
      const t = Number(btn.dataset.slot);
      const on = plan.kept.indexOf(t) >= 0;
      const blocked = !on && plan.kept.some(s => overlaps(s, t, state.minutes, state.gap));
      btn.classList.toggle("on", on);
      btn.classList.toggle("off", blocked);
      btn.disabled = blocked;
    });
    host.querySelectorAll("[data-day]").forEach(btn => {
      const i = Number(btn.dataset.day);
      const n = ownPlan(state.slots[i], state.extra[i], state.minutes, state.gap).kept.length;
      btn.classList.toggle("on", n > 0);
    });
  }
  let saveChain = Promise.resolve();
  function saveQuiet() {
    readFields();
    saved = cloneState();
    const snap = saved;
    saveChain = saveChain.then(() => persistSnap(snap)).catch(() => {});
  }
  async function persistSnap(snap) {
    const client = sb();
    if (!client) return;
    const hours = [];
    snap.slots.forEach((day, weekday) => {
      ownPlan(day, (snap.extra || [])[weekday], snap.minutes, snap.gap).kept.forEach(start => hours.push({ weekday: weekday, start_min: start }));
    });
    const r = await client.rpc("fa_save_availability", { p_minutes: snap.minutes, p_break: snap.gap, p_tz: snap.tz, p_city: snap.city, p_hours: hours });
    const warn = document.getElementById("bkWarn");
    const note = document.getElementById("bkSaved");
    if (r.error) {
      if (warn) warn.textContent = missing(r.error) ? "Availability isn't on the server yet." : r.error.message;
      return;
    }
    saved = snap;
    if (note) {
      note.textContent = "Saved";
      clearTimeout(note._fade);
      note._fade = setTimeout(() => { if (note.textContent === "Saved") note.textContent = ""; }, 1600);
    }
  }
  function settle() {
    const grid = startTimes(state.minutes, state.gap);
    state.slots = state.slots.map(day => mapSlots(day, state.minutes, state.gap));
    state.extra = (state.extra || DAYS.map(() => [])).map((day, i) => {
      const stay = [];
      (day || []).forEach(raw => {
        const t = Number(raw);
        if (t < 0 || t > 23 * 60 + 59) return;
        if (grid.indexOf(t) >= 0) {
          if (state.slots[i].indexOf(t) < 0) state.slots[i].push(t);
          return;
        }
        if (stay.indexOf(t) < 0) stay.push(t);
      });
      state.slots[i].sort((a, b) => a - b);
      stay.sort((a, b) => a - b);
      return stay;
    });
  }
  function addOwn(value) {
    const t = minsOf(value);
    if (t == null) { state.warn = "Choose an hour and minutes."; return null; }
    if (t + Number(state.minutes) > 24 * 60) { state.warn = "That session would run past midnight."; return null; }
    const grid = startTimes(state.minutes, state.gap);
    const picked = state.slots[state.view] || [];
    const extra = state.extra[state.view] || [];
    if (picked.indexOf(t) >= 0 || extra.indexOf(t) >= 0) { state.warn = clock(t) + " is already on this day."; return null; }
    if (grid.indexOf(t) >= 0) {
      const day = picked.slice();
      day.push(t);
      day.sort((a, b) => a - b);
      state.slots[state.view] = day;
    } else {
      const day = extra.slice();
      day.push(t);
      day.sort((a, b) => a - b);
      state.extra[state.view] = day;
    }
    state.warn = "";
    return t;
  }
  function addFromPick() {
    const hour = document.getElementById("bkHour");
    const minute = document.getElementById("bkMin");
    if (!hour || !minute || hour.value === "" || minute.value === "") {
      state.warn = "Choose an hour and minutes.";
      refreshOwn();
      return;
    }
    const t = addOwn(hour.value + ":" + minute.value);
    if (t == null) { refreshOwn(); return; }
    hour.value = "";
    minute.value = "";
    refreshOwn();
    const plan = ownPlan(state.slots[state.view], state.extra[state.view], state.minutes, state.gap);
    if (plan.extraOff.indexOf(t) >= 0 || plan.kept.indexOf(t) < 0) return;
    saveQuiet();
  }
  function onEditor(e) {
    const t = e.target.closest("button");
    if (!t || !t.closest("#bookEdit")) return;
    readFields();
    if (t.closest(".bkPlanBody")) return planClick(t);
    if (t.dataset.close != null || t.dataset.cancel != null) return closeEditor();
    if (t.id === "bkSave") return saveEditor();
    if (t.id === "bkAdd") return addFromPick();
    if (t.dataset.bk === "len") { state.minutes = Number(t.dataset.v); state.gap = 0; }
    if (t.dataset.bk) settle();
    if (t.dataset.day != null && t.dataset.slot == null) state.view = Number(t.dataset.day);
    if (t.dataset.copy != null) {
      const day = (state.slots[state.view] || []).slice();
      const ex = (state.extra[state.view] || []).slice();
      state.slots = state.slots.map(() => day.slice());
      state.extra = state.extra.map(() => ex.slice());
    }
    if (t.dataset.drop != null) {
      const start = Number(t.dataset.drop);
      state.extra[state.view] = (state.extra[state.view] || []).filter(x => x !== start);
      state.warn = "";
      refreshOwn();
      saveQuiet();
      return;
    }
    if (t.dataset.slot != null && t.dataset.drop == null) {
      const start = Number(t.dataset.slot);
      const day = (state.slots[state.view] || []).slice();
      const at = day.indexOf(start);
      if (at >= 0) day.splice(at, 1);
      else if (startTimes(state.minutes, state.gap).indexOf(start) >= 0) day.push(start);
      day.sort((a, b) => a - b);
      state.slots[state.view] = day;
    }
    paintEditor();
  }
  async function saveEditor() {
    const msg = document.getElementById("bkMsg");
    readFields();
    settle();
    const hours = [];
    state.slots.forEach((day, weekday) => {
      ownPlan(day, state.extra[weekday], state.minutes, state.gap).kept.forEach(start => hours.push({ weekday: weekday, start_min: start }));
    });
    if (!hours.length) { if (msg) msg.textContent = "Choose at least one start time."; return; }
    const client = sb();
    if (!client) return;
    const r = await client.rpc("fa_save_availability", { p_minutes: state.minutes, p_break: state.gap, p_tz: state.tz, p_city: state.city, p_hours: hours });
    if (r.error) { if (msg) msg.textContent = missing(r.error) ? "Availability isn't on the server yet." : r.error.message; return; }
    state.extra = state.extra.map((day, i) => ownPlan(state.slots[i], day, state.minutes, state.gap).extraOn);
    state.slots = state.slots.map((day, i) => {
      const grid = startTimes(state.minutes, state.gap);
      return ownPlan(day, state.extra[i], state.minutes, state.gap).kept.filter(t => grid.indexOf(t) >= 0);
    });
    saved = cloneState();
    editing = false;
    paintHost();
    if (window.showToast) window.showToast("Availability saved");
  }
  // ----- Dates & locations (next 4 weeks) -----
  function weeklyFor(key, src) {
    src = src || saved || state;
    const i = weekdayOf(key);
    return ownPlan(src.slots[i], (src.extra || [])[i], src.minutes, src.gap).kept;
  }
  function primaryLoc() { return (state.locs[0] && state.locs[0].label) || ""; }
  function dayPlan(key) {
    const d = state.dates[key];
    if (d && d.off) return { kind: "off", loc: "", mins: [] };
    if (d) return { kind: "dated", loc: d.loc || primaryLoc(), mins: d.mins.slice() };
    const mins = weeklyFor(key);
    return { kind: "weekly", loc: primaryLoc(), mins: mins };
  }
  function datesPayload() {
    const out = [];
    Object.keys(state.dates).sort().forEach(key => {
      const d = state.dates[key];
      if (d.off) out.push({ day: key, start_min: -1, location: "" });
      else d.mins.forEach(m => out.push({ day: key, start_min: m, location: d.loc || "" }));
    });
    return out;
  }
  function locIndex(label) {
    const i = state.locs.findIndex(l => l.label === label);
    return i < 0 ? 0 : i;
  }
  function planToday() { return dayKey(new Date().toISOString(), state.tz || zone()); }
  function planSummary() {
    const keys = gridKeys(planToday());
    const n = keys.filter(k => state.dates[k]).length;
    const cities = [];
    keys.forEach(k => { const p = dayPlan(k); if (p.mins.length && p.loc && cities.indexOf(p.loc) < 0) cities.push(p.loc); });
    return (n ? n + " day" + (n === 1 ? "" : "s") + " set" : "Weekly hours") + (cities.length ? " · " + cities.join(", ") : "");
  }
  const pln = { loc: "", picked: [], mins: [], msg: "" };
  function planTimes() {
    const grid = startTimes(state.minutes, state.gap);
    const all = grid.slice();
    pln.mins.forEach(m => { if (all.indexOf(m) < 0) all.push(m); });
    return all.sort((a, b) => a - b);
  }
  function planHtml() {
    const keys = gridKeys(planToday());
    const multi = state.locs.length > 1;
    const here = multi ? pln.loc : primaryLoc();
    const dow = keys.slice(0, 7).map((k, i) => '<button type="button" data-pdow="' + i + '" aria-label="Pick every ' + esc(DAYFULL[weekdayOf(k)]) + '">' + esc(pillParts(k).wd) + "</button>").join("");
    const cells = keys.map((k, i) => {
      const p = dayPlan(k);
      const day = Number(k.slice(8));
      const mon = i === 0 || day === 1 ? " " + MONTHS[Number(k.slice(5, 7)) - 1] : "";
      const tag = p.kind === "off" ? "off" : p.mins.length ? (multi ? esc(p.loc.slice(0, 3)) : String(p.mins.length)) : "";
      const other = multi && p.mins.length && p.loc !== here ? " other" : "";
      const cls = "bkD" + (pln.picked.indexOf(k) >= 0 ? " pick" : "") + other + (p.kind === "dated" ? " dated bkL" + locIndex(p.loc) : p.kind === "off" ? " closed" : p.mins.length ? " weekly bkL" + locIndex(p.loc) : " empty");
      return '<button type="button" class="' + cls + '" data-pday="' + k + '" aria-pressed="' + (pln.picked.indexOf(k) >= 0) + '" aria-label="' + esc(shortDay(k)) + '">' + day + "<i>" + (tag || esc(mon.trim())) + "</i></button>";
    }).join("");
    const chips = planTimes().map(t => '<button type="button" class="bkChip' + (pln.mins.indexOf(t) >= 0 ? " on" : "") + '" data-ptime="' + t + '">' + clock(t) + "</button>").join("");
    const n = pln.picked.length;
    const moves = multi ? pln.picked.filter(k => { const p = dayPlan(k); return p.mins.length && p.loc !== here; }).length : 0;
    const legend = multi ? state.locs.map(l => '<span class="bkLg bkL' + locIndex(l.label) + '"><b></b>' + esc(l.label) + "</span>").join("") + '<span class="bkLg"><b class="o"></b>Day off</span>' : '<span class="bkLg bkL0"><b></b>Open</span><span class="bkLg"><b class="o"></b>Day off</span>';
    return '<p class="muted">' + (multi ? "Each date belongs to one city. Tap days for " + esc(here) + ", choose times, then apply. A date set for another city moves here." : "Tap days, choose times, then apply. Days you leave alone use your weekly hours.") + "</p>"
      + '<div class="bkCalH"><b>4 weeks ahead</b><span>' + esc(rangeText([keys[0], keys[27]])) + '</span></div><div class="bkDow bkDowPick">' + dow + '</div><div class="bkGrid bkPlan">' + cells + '</div><div class="bkLegend">' + legend + "</div>"
      + '<div class="bkQuick"><button type="button" class="ghost sm" data-pq="weekdays">Weekdays</button><button type="button" class="ghost sm" data-pq="all">All 4 weeks</button><button type="button" class="ghost sm" data-pq="none"' + (n ? "" : " disabled") + ">Clear</button></div>"
      + '<p class="bkLab">Times' + (n ? " · " + n + " day" + (n === 1 ? "" : "s") + " picked" : "") + '</p><div class="bkChips">' + chips + '</div><div class="bkPick"><select id="bpHour" aria-label="Hour">' + optList("Hour", 24, 1) + '</select><select id="bpMin" aria-label="Minutes">' + optList("Min", 60, 5) + '</select><button type="button" class="ghost" data-padd>Add</button></div>'
      + '<button type="button" class="gold bkApply" data-papply' + (n ? "" : " disabled") + ">" + (n ? "Apply" + (multi ? " " + esc(here) : "") + " to " + n + " day" + (n === 1 ? "" : "s") : "Pick days first") + "</button>" + (moves ? '<p class="bkFine">Moves ' + moves + " day" + (moves === 1 ? "" : "s") + " from another city to " + esc(here) + ".</p>" : "")
      + '<div class="bkActs bkPlanActs"><button type="button" class="ghost sm" data-pweekly' + (n ? "" : " disabled") + '>Use weekly hours</button><button type="button" class="ghost sm" data-poff' + (n ? "" : " disabled") + ">Day off</button></div>"
      + '<p class="bkSaved" id="bpSaved" aria-live="polite">' + esc(pln.msg) + "</p>";
  }
  async function savePlan() {
    const client = sb();
    if (!client) return;
    const r = await client.rpc("fa_save_location_dates", { p_locations: state.locs.slice(1).map(l => ({ label: l.label, tz: l.tz })), p_dates: datesPayload() });
    pln.msg = r.error ? (missing(r.error) ? "Dates aren't on the server yet." : r.error.message) : "Saved";
    paintPlan();
    if (!editing) paintHost();
  }
  function paintPlan() {
    const body = document.querySelector("#bookEdit .bkPlanBody");
    if (body) body.innerHTML = planHtml();
  }
  function resetPlan() {
    pln.loc = pln.loc && state.locs.some(l => l.label === pln.loc) ? pln.loc : primaryLoc();
    pln.picked = [];
    pln.mins = [];
    pln.msg = "";
  }
  function planClick(b) {
    const d = document.getElementById("bookEdit");
    {
      pln.msg = "";
      if (b.dataset.pday) {
        const k = b.dataset.pday;
        const at = pln.picked.indexOf(k);
        if (at >= 0) pln.picked.splice(at, 1);
        else {
          if (!pln.picked.length) { const p = dayPlan(k); pln.mins = p.mins.slice(); }
          pln.picked.push(k);
        }
      }
      if (b.dataset.pdow != null) {
        const keys = gridKeys(planToday());
        const col = keys.filter((k, i) => i % 7 === Number(b.dataset.pdow));
        const allIn = col.every(k => pln.picked.indexOf(k) >= 0);
        if (!pln.picked.length && !allIn) pln.mins = dayPlan(col[0]).mins.slice();
        col.forEach(k => { const at = pln.picked.indexOf(k); if (allIn && at >= 0) pln.picked.splice(at, 1); else if (!allIn && at < 0) pln.picked.push(k); });
      }
      if (b.dataset.pq) {
        const keys = gridKeys(planToday());
        if (b.dataset.pq === "none") pln.picked = [];
        else {
          if (!pln.picked.length) pln.mins = weeklyFor(keys.find(k => weekdayOf(k) < 5) || keys[0]).slice();
          pln.picked = keys.filter(k => b.dataset.pq === "all" || weekdayOf(k) < 5);
        }
      }
      if (b.dataset.ptime != null) {
        const t = Number(b.dataset.ptime);
        const at = pln.mins.indexOf(t);
        if (at >= 0) pln.mins.splice(at, 1);
        else pln.mins = tidySlots(pln.mins.concat([t]), state.minutes, state.gap).indexOf(t) >= 0 ? pln.mins.concat([t]).sort((x, y) => x - y) : pln.mins;
        if (at < 0 && pln.mins.indexOf(t) < 0) pln.msg = clock(t) + " overlaps another time.";
      }
      if (b.dataset.padd != null) {
        const h = d.querySelector("#bpHour"), m = d.querySelector("#bpMin");
        const t = h && m && h.value !== "" && m.value !== "" ? minsOf(h.value + ":" + m.value) : null;
        if (t == null) pln.msg = "Choose an hour and minutes.";
        else if (t + Number(state.minutes) > 24 * 60) pln.msg = "That session would run past midnight.";
        else if (tidySlots(pln.mins.concat([t]), state.minutes, state.gap).indexOf(t) < 0 || pln.mins.indexOf(t) >= 0) pln.msg = clock(t) + " overlaps another time.";
        else pln.mins = pln.mins.concat([t]).sort((x, y) => x - y);
      }
      if (b.dataset.papply != null && pln.picked.length) {
        if (!pln.mins.length) { pln.msg = "Choose at least one time, or use Day off."; paintPlan(); return; }
        pln.picked.forEach(k => { state.dates[k] = { loc: state.locs.length > 1 ? pln.loc : primaryLoc(), mins: tidySlots(pln.mins, state.minutes, state.gap) }; });
        pln.picked = [];
        paintPlan();
        savePlan();
        return;
      }
      if (b.dataset.pweekly != null && pln.picked.length) {
        pln.picked.forEach(k => { delete state.dates[k]; });
        pln.picked = [];
        paintPlan();
        savePlan();
        return;
      }
      if (b.dataset.poff != null && pln.picked.length) {
        pln.picked.forEach(k => { state.dates[k] = { off: true }; });
        pln.picked = [];
        paintPlan();
        savePlan();
        return;
      }
      paintPlan();
    }
  }

  // ----- Calendar Sync: private subscribe link + import busy times -----
  function feedUrl(token) {
    const cfg = (typeof window !== "undefined" && window.FASCIAPP_CONFIG) || {};
    return token && cfg.SUPABASE_URL ? cfg.SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/calendar-ics?t=" + token : "";
  }
  function busyLine() {
    const n = (state.busy || []).length;
    return n ? n + " busy time" + (n === 1 ? "" : "s") + " blocked from your imported calendar." : "No busy times imported.";
  }
  async function openSync(rotate) {
    const client = sb();
    if (!client) return;
    const r = await client.rpc("fa_calendar_feed", { p_rotate: !!rotate });
    const url = r.error ? "" : feedUrl(r.data);
    const linkPart = url
      ? '<input class="bkFeed" id="bkFeed" readonly value="' + esc(url) + '" aria-label="Your private calendar link"><div class="bkActs"><button type="button" class="gold sm" data-scopy>Copy link</button><button type="button" class="ghost sm" data-sdl>Download .ics</button></div>'
      : '<p class="msg">' + esc(r.error && !missing(r.error) ? r.error.message : "Calendar Sync isn't on the server yet.") + "</p>";
    const html = '<p class="muted">See your confirmed FasciApp sessions in your own calendar, and keep clients from booking times you are busy.</p>'
      + '<p class="bkLab">1 · Subscribe to your sessions</p>' + linkPart
      + '<ul class="bkHow"><li><b>Google</b> Calendar on the web: Other calendars + → From URL → paste.</li><li><b>Apple</b> Calendar: File → New Calendar Subscription → paste (iPhone: Settings → Calendar → Accounts → Add Subscribed Calendar).</li><li><b>Outlook</b>: Add calendar → Subscribe from web → paste.</li></ul>'
      + '<p class="bkFine">Your calendar app refreshes the link on its own schedule (often every few hours). Keep the link private. <button type="button" class="bkLinkBtn" data-srot>Make a new link</button></p>'
      + '<p class="bkLab">2 · Block your busy times</p><p class="muted">Export your Google Calendar as .ics (Settings → Import &amp; export → Export), then import it here. Overlapping booking times are hidden for the next 60 days.</p>'
      + '<label class="bkFile">Import .ics file<input type="file" id="bkIcsIn" accept=".ics,text/calendar" hidden></label>'
      + '<p class="bkBusy" id="bkBusy">' + esc(busyLine()) + "</p>" + ((state.busy || []).length ? '<button type="button" class="bkLinkBtn" data-sclear>Clear imported busy times</button>' : "")
      + '<p class="bkFine">This is a link and a file import, not a live Google connection. Import again when your calendar changes.</p><p class="msg" id="bkSyncMsg"></p>';
    const d = sheet(html, "Calendar Sync");
    const say = t => { const m = d.querySelector("#bkSyncMsg"); if (m) m.textContent = t; };
    d.onclick = async e => {
      if (e.target.closest("[data-bkx]")) { d.remove(); return; }
      if (e.target.closest("[data-scopy]")) {
        try { await navigator.clipboard.writeText(url); say("Link copied."); } catch (err) { const i = d.querySelector("#bkFeed"); if (i) { i.select(); say("Select and copy the link."); } }
      }
      if (e.target.closest("[data-sdl]")) {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error("x");
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([await res.text()], { type: "text/calendar" }));
          a.download = "fasciapp-sessions.ics";
          document.body.appendChild(a);
          a.click();
          a.remove();
        } catch (err) { say("Could not download right now. Try again."); }
      }
      if (e.target.closest("[data-srot]")) {
        if (window.confirm("Make a new link? The old link stops working.")) { d.remove(); openSync(true); }
      }
      if (e.target.closest("[data-sclear]")) {
        const c = await client.rpc("fa_save_busy", { p_blocks: [] });
        if (c.error) { say(c.error.message); return; }
        state.busy = [];
        d.remove();
        openSync(false);
        paintHost();
      }
    };
    const input = d.querySelector("#bkIcsIn");
    if (input) input.onchange = async () => {
      const f = input.files && input.files[0];
      if (!f) return;
      if (f.size > 5 * 1024 * 1024) { say("That file is too large (max 5 MB)."); return; }
      const blocks = parseIcs(await f.text(), { tz: state.tz || zone(), days: 60 });
      if (!blocks.length) { say("No busy times found in the next 60 days."); return; }
      const s = await client.rpc("fa_save_busy", { p_blocks: blocks });
      if (s.error) { say(missing(s.error) ? "Calendar Sync isn't on the server yet." : s.error.message); return; }
      state.busy = blocks.map(b => ({ starts_at: b.s, ends_at: b.e }));
      const box = d.querySelector("#bkBusy");
      if (box) box.textContent = busyLine();
      say("Imported " + s.data + " busy time" + (s.data === 1 ? "" : "s") + ".");
      paintHost();
    };
  }
  async function mountCal() {
    const cal = document.getElementById("cal");
    if (!cal || !me()) return;
    let host = document.getElementById("bookEdit");
    if (!host) {
      host = document.createElement("div");
      host.id = "bookEdit";
      const title = cal.querySelector("h2");
      if (title) title.after(host); else cal.prepend(host);
    }
    if (host.dataset.ready === "1" || calLoading) return;
    const client = sb();
    if (!client) return;
    calLoading = true;
    const r = await client.rpc("fa_my_availability");
    calLoading = false;
    if (r.error) { host.innerHTML = missing(r.error) ? "" : '<p class="msg">' + esc(r.error.message) + "</p>"; host.dataset.ready = "1"; return; }
    if (r.data) {
      state.hasRow = true;
      state.locs = (r.data.locations || []).filter(l => l && l.label).map(l => ({ label: String(l.label), tz: l.tz || r.data.tz || zone(), country: l.country || "" }));
      state.dates = {};
      (r.data.dates || []).forEach(x => {
        const key = String(x.day || "").slice(0, 10);
        if (!key) return;
        if (Number(x.start_min) < 0) { if (!state.dates[key]) state.dates[key] = { off: true }; return; }
        const cur = state.dates[key] && !state.dates[key].off ? state.dates[key] : (state.dates[key] = { loc: x.location || "", mins: [] });
        cur.mins.push(Number(x.start_min));
      });
      state.busy = r.data.busy || [];
      state.minutes = r.data.session_minutes;
      state.gap = 0;
      state.tz = r.data.tz || state.tz;
      state.city = r.data.city_label || "";
      state.slots = DAYS.map(() => []);
      state.extra = DAYS.map(() => []);
      const grid = startTimes(state.minutes, state.gap);
      (r.data.slots || r.data.hours || []).forEach(h => {
        if (h.end_min) slotsFor([[h.start_min, h.end_min]], state.minutes, state.gap).forEach(t => state.slots[h.weekday].push(t));
        else if (h.start_min != null && h.weekday >= 0 && h.weekday <= 6) {
          const t = Number(h.start_min);
          if (grid.indexOf(t) >= 0) state.slots[h.weekday].push(t);
          else state.extra[h.weekday].push(t);
        }
      });
      settle();
    }
    saved = cloneState();
    editing = wantOpen;
    wantOpen = false;
    host.dataset.ready = "1";
    paintHost();
  }
  function promptProfile() {
    const view = document.querySelector("#profView");
    if (!view || view.dataset.space === "client" || !me()) return;
    const client = sb();
    if (!client) return;
    client.rpc("fa_my_availability").then(r => {
      const old = document.getElementById("bkPrompt");
      if (r.error || r.data) { if (old) old.remove(); return; }
      if (old) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "bkPrompt";
      btn.className = "ghost";
      btn.textContent = "Add your availability";
      btn.onclick = () => { wantOpen = true; if (window.show) window.show("cal"); setTimeout(() => openEditor(), 300); };
      const grid = view.querySelector(".faGrid");
      if (grid) grid.after(btn);
    }).catch(() => {});
  }
  function sheet(html, label) {
    let d = document.getElementById("bkPop");
    if (!d) { d = document.createElement("div"); d.id = "bkPop"; d.className = "ptPop"; document.body.appendChild(d); }
    d.innerHTML = '<div class="ptPopDim" data-bkx></div><div class="ptPopBox bkSheet" role="dialog" aria-modal="true" aria-label="' + esc(label) + '"><div class="ptPopTop"><b>' + esc(label) + '</b><button type="button" class="ptPopX" data-bkx aria-label="Close">✕</button></div>' + html + "</div>";
    d.onclick = e => { if (e.target.closest("[data-bkx]")) d.remove(); };
    return d;
  }
  function confirmHtml(person, slot, minutes, tz, where) {
    return '<p class="plusH">Your request is on its way</p><p>' + esc(person) + " · " + esc(whenLabel(slot, tz)) + " · " + minutes + " min" + (where ? " · " + esc(where) : "") + '</p><p class="muted">This is a request. ' + esc(person) + ' will confirm it.</p><a class="gold bkIcs" id="bkIcs" href="#">Add to calendar</a><button type="button" class="ghost" data-bkx>Done</button>';
  }
  function attachIcs(root, person, slot, minutes) {
    const a = root.querySelector("#bkIcs");
    if (!a || !window.FA_TZ) return;
    const ics = FA_TZ.icsEvent({ uid: "book-" + Date.now() + "@fasciapp.app", start: new Date(slot), minutes: minutes, summary: "Session request with " + person, description: "Requested in FasciApp. The practitioner still needs to confirm." });
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = "fasciapp-session.ics";
  }
  async function mail(id) {
    const cfg = window.FASCIAPP_CONFIG || {};
    if (!cfg.SUPABASE_URL || !id) return;
    try {
      await fetch(cfg.SUPABASE_URL + "/functions/v1/booking-request", {
        method: "POST",
        headers: { "content-type": "application/json", apikey: cfg.SUPABASE_ANON_KEY || "", authorization: "Bearer " + (cfg.SUPABASE_ANON_KEY || "") },
        body: JSON.stringify({ action: "mail", id: id })
      });
    } catch (e) {}
  }
  async function knownName(client) {
    const id = me() && me().user_id;
    if (!client || !id) return "";
    const r = await client.from("account_kinds").select("display_name").eq("user_id", id).maybeSingle();
    const n = String(r.data && r.data.display_name || "").trim();
    return /^(client|fasciapp member)$/i.test(n) ? "" : n;
  }
  async function saveName(client, name) {
    const id = me() && me().user_id;
    if (!client || !id || !name) return;
    const clean = name.slice(0, 80);
    const cur = await client.from("account_kinds").select("kind").eq("user_id", id).maybeSingle();
    if (cur.data && cur.data.kind === "practitioner") return;
    if (cur.data) await client.from("account_kinds").update({ display_name: clean, updated_at: new Date().toISOString() }).eq("user_id", id);
    else await client.from("account_kinds").insert({ user_id: id, kind: "client", display_name: clean });
    try { await client.auth.updateUser({ data: { name: clean } }); } catch (e) {}
  }
  async function requestSheet(p, offer, slot) {
    if (!(me() && me().user_id)) {
      if (window.faNeedClient) window.faNeedClient({ kind: "book", pid: p.id || "", uid: p.user_id || "", slot: slot, name: p.name || "", mods: p.mods || [] });
      return;
    }
    const client = sb();
    const have = client ? await knownName(client).catch(() => "") : "";
    const mods = (p.mods || []).filter(Boolean);
    const mod = mods.length ? '<div class="bkSeg">' + mods.map((m, i) => '<button type="button" data-mod="' + esc(m) + '"' + (i ? "" : ' class="on"') + ">" + esc(m) + "</button>").join("") + "</div>" : "";
    const who = have ? "" : '<label class="lbl">Your name<input id="bkName" maxlength="80" autocomplete="name"></label>';
    const fields = mod + who + '<label class="lbl">Note, if you want<textarea id="bkNote" maxlength="500" rows="3" placeholder="Anything they should know"></textarea></label>';
    const d = sheet('<p><b>' + esc(slotFace(slot, offer.tz, offer.city_label, zone())) + "</b><br>" + offer.session_minutes + " min · " + esc(placeName(offer.tz, offer.city_label)) + ' time' + (offer.location_full ? '<br><span class="bkWhere">📍 ' + esc(offer.location_full) + "</span>" : "") + '</p>' + fields + '<p class="muted">This is a request, not an instant booking.</p><button type="button" class="gold" id="bkSend">Request this session</button><p class="msg" id="bkErr"></p>', "Request this session");
    let modality = mods[0] || "";
    d.querySelectorAll("[data-mod]").forEach(b => b.onclick = () => { modality = b.dataset.mod; d.querySelectorAll("[data-mod]").forEach(x => x.classList.toggle("on", x === b)); });
    const send = d.querySelector("#bkSend");
    send.onclick = async () => {
      const note = (d.querySelector("#bkNote") || {}).value || "";
      const err = d.querySelector("#bkErr");
      if (!client) return;
      let name = have;
      if (!name) {
        name = String((d.querySelector("#bkName") || {}).value || "").trim();
        if (!name) { if (err) err.textContent = "Add your name."; return; }
        await saveName(client, name);
      }
      send.disabled = true;
      const r = await client.rpc("fa_place_booking", { p_practitioner: p.user_id, p_starts: slot, p_modality: modality, p_note: note });
      send.disabled = false;
      if (r.error) { if (err) err.textContent = r.error.message; return; }
      mail(r.data);
      d.innerHTML = '<div class="ptPopDim" data-bkx></div><div class="ptPopBox bkSheet">' + confirmHtml(p.name || "Your practitioner", slot, offer.session_minutes, offer.tz, offer.location_full) + "</div>";
      attachIcs(d, (p.name || "Practitioner") + (offer.location ? " · " + offer.location : ""), slot, offer.session_minutes);
      d.onclick = e => { if (e.target.closest("[data-bkx]")) d.remove(); };
    };
  }
  async function resume(person, slot) {
    const client = sb();
    if (!client || !person || !person.user_id || !slot) return;
    const r = await client.rpc("fa_booking_offer", { p_user: person.user_id });
    if (r.error || !r.data) return;
    requestSheet(Object.assign({}, person, { user_id: person.user_id }), slotOffer(r.data, slot), slot);
  }
  function locOffer(offer, loc) {
    return Object.assign({}, offer, { tz: loc.tz || offer.tz, city_label: loc.label || offer.city_label || "", location: loc.label || "", location_full: placeFull(loc) });
  }
  function slotOffer(offer, slot) {
    const places = offerPlaces(offer);
    const want = new Date(slot).getTime();
    const hit = (offer.times || []).find(x => new Date(x.t).getTime() === want);
    const loc = (hit && places.locs.find(l => l.label === hit.loc)) || places.locs[0];
    return locOffer(offer, loc);
  }
  function paintOffer(box, p, offer, preview) {
    const places = offerPlaces(offer);
    const locs = places.locs;
    const multi = locs.length > 1;
    const anyOpen = locs.some(l => firstOpen(places.byLoc[l.label]));
    let current = (locs.find(l => firstOpen(places.byLoc[l.label])) || locs[0]).label;
    let selected = "";
    let menu = false;
    const note = preview ? '<p class="bkNote">This is how clients see your booking.</p>' : "";
    const paint = () => {
      const loc = locs.find(l => l.label === current) || locs[0];
      const tz = loc.tz || offer.tz || "UTC";
      const byDay = places.byLoc[loc.label] || {};
      const head = '<div class="bkTop"><div><b>Book a session</b><p class="bkMeta">' + offer.session_minutes + " min</p></div>"
        + (multi ? '<button type="button" class="bkLoc' + (menu ? " open" : "") + '" data-bkloc aria-haspopup="listbox" aria-expanded="' + (menu ? "true" : "false") + '"><span class="bkPin" aria-hidden="true">●</span>' + esc(loc.label) + " " + (menu ? "▴" : "▾") + "</button>" : "") + "</div>";
      const list = multi && menu ? '<div class="bkMenu" role="listbox" aria-label="Location">' + locs.map(l => {
        const next = firstOpen(places.byLoc[l.label]);
        const on = l.label === loc.label;
        return '<button type="button" role="option" aria-selected="' + on + '" class="bkMi' + (on ? " on" : "") + '" data-bkpick="' + esc(l.label) + '"><span class="bkPin" aria-hidden="true">●</span><span><b>' + esc(placeFull(l)) + "</b><small>" + (next ? "Next available · " + esc(shortDay(next)) : "No dates in the next 4 weeks") + "</small></span>" + (on ? '<span class="bkCk" aria-hidden="true">✓</span>' : "") + "</button>";
      }).join("") + "</div>" : "";
      if (!anyOpen) {
        box.innerHTML = '<section class="bkCard">' + head + list + note + '<p class="muted">No open times in the next four weeks.</p></section>';
        bind();
        return;
      }
      const today = dayKey(new Date().toISOString(), tz);
      const keys = gridKeys(today);
      if (!(byDay[selected] && byDay[selected].length) || keys.indexOf(selected) < 0) selected = keys.find(k => byDay[k] && byDay[k].length) || "";
      const dow = keys.slice(0, 7).map(k => "<span>" + esc(pillParts(k).wd) + "</span>").join("");
      const cells = keys.map((k, i) => {
        const open = !!(byDay[k] && byDay[k].length);
        const day = Number(k.slice(8));
        const mon = i === 0 || day === 1 ? MONTHS[Number(k.slice(5, 7)) - 1] : "";
        return '<button type="button" class="bkD' + (k === selected ? " on" : "") + (open ? "" : " off") + '" data-bkday="' + k + '"' + (open ? "" : " disabled") + ' aria-label="' + esc(shortDay(k)) + (open ? "" : ", no times") + '">' + day + "<i>" + mon + "</i></button>";
      }).join("");
      const slots = selected ? byDay[selected] || [] : [];
      const chips = slots.map(iso => '<button type="button" class="bkTime" data-slot="' + esc(iso) + '">' + esc(timeLabel(iso, tz)) + "</button>").join("");
      const sample = slots[0] || "";
      const shift = sample && zone() !== tz ? tzShiftMin(sample, tz, zone()) : 0;
      const whenNote = '<p class="bkTzNote">' + esc(shiftLine(loc.label || offer.city_label, tz, shift)) + "</p>";
      box.innerHTML = '<section class="bkCard">' + head + list + note
        + '<div class="bkCalH"><b>4 weeks ahead</b><span>' + esc(rangeText([keys[0], keys[27]])) + "</span></div>"
        + '<div class="bkDow">' + dow + '</div><div class="bkGrid">' + cells + "</div>"
        + (chips ? '<p class="bkTl">Available times · ' + esc(shortDay(selected)) + '</p><div class="bkTimes">' + chips + "</div>" : '<p class="bkEmpty">' + (multi ? "No open dates in " + esc(loc.label) + " in the next 4 weeks." : "No open times in the next four weeks.") + "</p>")
        + whenNote + "</section>";
      bind();
      if (!preview) box.querySelectorAll("[data-slot]").forEach(b => b.onclick = () => requestSheet(p, locOffer(offer, loc), b.dataset.slot));
    };
    const bind = () => {
      const pick = box.querySelector("[data-bkloc]");
      if (pick) pick.onclick = () => { menu = !menu; paint(); };
      box.querySelectorAll("[data-bkpick]").forEach(b => b.onclick = () => { current = b.dataset.bkpick; selected = ""; menu = false; paint(); });
      box.querySelectorAll("[data-bkday]").forEach(b => { if (!b.disabled) b.onclick = () => { selected = b.dataset.bkday; paint(); }; });
    };
    paint();
  }
  async function linkedUser(client, p) {
    const direct = String((p && p.user_id) || "").trim();
    if (direct) return direct;
    if (!client || !p || !p.id) return "";
    const r = await client.from("practitioners").select("user_id").eq("id", p.id).maybeSingle();
    return (r.data && r.data.user_id) || "";
  }
  async function mountProfile(scr, p, opts) {
    if (!scr || !p) return;
    const body = scr.querySelector(".ptBody");
    if (!body) return;
    let box = body.querySelector("#ptBook");
    if (!box) {
      box = document.createElement("div");
      box.id = "ptBook";
      const mods = body.querySelector(".ptMods");
      if (mods) mods.after(box); else body.append(box);
    }
    const client = sb();
    if (!client) return;
    const uid = await linkedUser(client, p);
    if (!uid) { box.innerHTML = ""; return; }
    const person = Object.assign({}, p, { user_id: uid });
    const token = ++offerToken;
    const r = await client.rpc("fa_booking_offer", { p_user: uid });
    if (token !== offerToken) return;
    if (r.error || !r.data) { box.innerHTML = ""; return; }
    paintOffer(box, person, r.data, !!(opts && opts.preview));
  }
  function phoneLink(phone) {
    const digits = String(phone || "").replace(/[^\d]/g, "");
    return digits ? "https://wa.me/" + digits : "";
  }
  async function mountInbox() {
    const inbox = document.getElementById("inbox");
    const conv = document.getElementById("convs");
    if (!inbox || !conv || !me()) return;
    let host = document.getElementById("bookReqs");
    if (!host) { host = document.createElement("div"); host.id = "bookReqs"; conv.before(host); }
    const client = sb();
    if (!client) return;
    const r = await client.rpc("fa_my_booking_requests");
    if (r.error) { host.innerHTML = ""; return; }
    const rows = Array.isArray(r.data) ? r.data : [];
    if (!rows.length) { host.innerHTML = ""; return; }
    host.innerHTML = '<h3 class="msgDirH">Booking requests</h3>' + rows.map(row => {
      const guest = !row.client_user_id;
      const named = String(row.client_name || row.guest_name || "").trim();
      const name = named && !/^(client|fasciapp member)$/i.test(named) ? named : (named || "Client");
      if (row.client_user_id && name && !/^(client|fasciapp member)$/i.test(name)) {
        window.faClientNames = window.faClientNames || {};
        window.faClientNames[row.client_user_id] = name;
      }
      const email = String(row.client_email || row.guest_email || "").trim();
      const phone = String(row.client_phone || row.guest_phone || "").trim();
      const whatsapp = String(row.client_whatsapp || row.guest_whatsapp || "").trim();
      const waShown = whatsapp || phone;
      const wa = phoneLink(waShown);
      const second = phone && whatsapp && phone.replace(/[^\d]/g, "") !== whatsapp.replace(/[^\d]/g, "") ? phoneLink(phone) : "";
      const links = (email ? '<a href="mailto:' + esc(email) + '">' + esc(email) + "</a>" : "")
        + (wa ? (email ? " · " : "") + '<a href="' + esc(wa) + '" target="_blank" rel="noopener">' + esc(waShown) + "</a>" : "")
        + (second ? " · " + '<a href="' + esc(second) + '" target="_blank" rel="noopener">' + esc(phone) + "</a>" : "");
      const extra = (guest ? '<p class="muted">Guest · can’t reply in the app</p>' : "") + (links ? "<p>" + links + "</p>" : "");
      const when = requestWhen(row.starts_at, row.tz || zone(), row.city_label || "");
      const hit = window.faBookingFocus && window.faBookingFocus === row.id ? " bkHit" : "";
      return '<article class="bkReq' + hit + '" data-id="' + esc(row.id) + '"><b>' + esc(name) + "</b><p>" + esc(when) + " · " + row.session_minutes + " min" + (row.modality ? " · " + esc(row.modality) : "") + "</p>" + (row.note ? "<p>" + esc(row.note) + "</p>" : "") + extra
        + '<div class="bkActs"><button type="button" class="gold sm" data-accept>Accept</button><button type="button" class="ghost sm" data-suggest>Suggest a time</button>' + (guest ? "" : '<button type="button" class="ghost sm" data-reply>Reply</button>') + "</div></article>";
    }).join("");
    if (window.FA_INBOX && FA_INBOX.paintNames) FA_INBOX.paintNames();
    const focus = window.faBookingFocus;
    if (focus) {
      const card = host.querySelector('[data-id="' + focus + '"]');
      if (card) requestAnimationFrame(() => card.scrollIntoView({ block: "center" }));
      window.faBookingFocus = "";
    }
    host.onclick = async e => {
      const card = e.target.closest(".bkReq");
      if (!card) return;
      const row = rows.find(x => x.id === card.dataset.id);
      if (!row) return;
      if (e.target.closest("[data-accept]")) {
        const got = await client.rpc("fa_accept_booking", { p_id: row.id });
        if (got.error) { if (window.showToast) window.showToast(got.error.message); return; }
        if (window.showToast) window.showToast("Accepted. It is on your calendar.");
        if (window.faCalLoad) window.faCalLoad();
        mountInbox();
      }
      if (e.target.closest("[data-suggest]")) {
        await client.rpc("fa_suggest_booking", { p_id: row.id });
        if (row.client_user_id && window.FA_INBOX) FA_INBOX.openChat(row.client_user_id);
        else if (window.showToast) window.showToast("Use Email or WhatsApp to suggest another time.");
        mountInbox();
      }
      if (e.target.closest("[data-reply]") && row.client_user_id && window.FA_INBOX) FA_INBOX.openChat(row.client_user_id);
    };
  }
  if (typeof document !== "undefined") {
    const prev = window.faProfShown;
    window.faProfShown = function () {
      try { if (prev) prev.apply(this, arguments); } catch (e) {}
      setTimeout(promptProfile, 800);
    };
  }
  return { gridKeys, offerPlaces, parseIcs, zonedUtc, weekdayOf, datesPayload, slotsFor, startTimes, mapSlots, tidySlots, blockedStarts, ownPlan, slotFace, daySpan, slotCount, guestOk, clock, minsOf, requestWhen, weekKeys, rangeText, shiftLine, tzShiftMin, mountCal, mountProfile, mountInbox, openEditor, resume };
});
