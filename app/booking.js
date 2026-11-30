/* Practitioner availability and session requests.
   The public profile offers booking only after hours are saved.
   A request is not an instant booking. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.FA_BOOK = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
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
    return /fa_booking|fa_my_availability|fa_save_availability|fa_place_booking|fa_my_booking|schema cache|does not exist|PGRST202/i.test(String(err && err.message || err || ""));
  }
  function blank() {
    return { minutes: 60, gap: 0, view: 0, slots: DAYS.map(() => []), extra: DAYS.map(() => []), tz: zone(), city: "", warn: "" };
  }
  function zoneChoices() {
    let list = ["UTC"];
    try { if (Intl.supportedValuesOf) list = Intl.supportedValuesOf("timeZone"); } catch (e) {}
    if (state.tz && list.indexOf(state.tz) < 0) list = [state.tz].concat(list);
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
    return '<div class="bkSum"><span>Availability · ' + esc(daySpan(days)) + " · " + n + " slot" + (n === 1 ? "" : "s") + '</span><button type="button" class="ghost sm" id="bkOpen">Edit</button></div>';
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
      return '<button type="button" data-day="' + i + '" class="' + (on + view).trim() + '">' + name + "</button>";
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
    const zones = zoneChoices().map(z => '<option value="' + esc(z) + '"' + (z === state.tz ? " selected" : "") + ">" + esc(z) + "</option>").join("");
    return '<div class="bkEdit"><div class="bkHead"><b>Your availability</b><button type="button" class="bkX" data-close aria-label="Close">×</button></div><p class="muted">Clients can request a time. You accept it into this calendar. Times are in your time zone.</p>'
      + '<label class="lbl">Time zone<select id="bkTz">' + zones + "</select></label>"
      + '<p class="bkLab">Session length</p><div class="bkSeg">' + seg("len", state.minutes, [[60, "60 min"], [90, "90 min"]]) + "</div>"
      + '<p class="bkLab">Break between sessions</p><div class="bkSeg">' + seg("gap", state.gap, [[0, "None"], [15, "15 min"], [30, "30 min"]]) + "</div>"
      + '<p class="bkLab">Days</p><div class="bkDays">' + days + "</div>"
      + '<div class="bkChips">' + chips + '</div><div class="bkOwnRow" id="bkOwnList">' + own + '</div><div class="bkPick"><select id="bkHour" aria-label="Hour">' + optList("Hour", 24, 1) + '</select><select id="bkMin" aria-label="Minutes">' + optList("Min", 60, 5) + '</select><button type="button" class="gold" id="bkAdd">Add</button></div><p class="bkSaved" id="bkSaved" aria-live="polite"></p><p class="bkWarn" id="bkWarn">' + (plan.extraOff.length ? esc(plan.extraOff.map(clock).join(", ")) + (plan.extraOff.length > 1 ? " overlap" : " overlaps") + " another session. Remove it, or turn off the other time." : esc(state.warn || "")) + '</p><button type="button" class="bkCopy" data-copy>Copy to all days</button>'
      + '<label class="lbl">City on the booking card<input id="bkCity" maxlength="80" value="' + esc(state.city) + '" placeholder="e.g. Warsaw"></label>'
      + '<div class="bkFoot"><button type="button" class="ghost" data-cancel>Cancel</button><button type="button" class="gold" id="bkSave">Save availability</button></div><p class="msg" id="bkMsg"></p></div>';
  }
  function readFields() {
    const box = document.getElementById("bookEdit");
    if (!box) return;
    const city = box.querySelector("#bkCity");
    const tz = box.querySelector("#bkTz");
    if (city) state.city = city.value;
    if (tz) state.tz = tz.value;
  }
  function paintHost() {
    const host = document.getElementById("bookEdit");
    if (!host) return;
    if (!editing) {
      host.innerHTML = summaryHtml();
      host.onclick = e => { if (e.target.closest("#bkOpen")) openEditor(); };
      return;
    }
    paintEditor();
  }
  function openEditor() {
    editing = true;
    wantOpen = false;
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
    if (tz) tz.onchange = () => { state.tz = tz.value; };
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
    if (t.dataset.close != null || t.dataset.cancel != null) return closeEditor();
    if (t.id === "bkSave") return saveEditor();
    if (t.id === "bkAdd") return addFromPick();
    if (t.dataset.bk === "len") state.minutes = Number(t.dataset.v);
    if (t.dataset.bk === "gap") state.gap = Number(t.dataset.v);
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
      state.minutes = r.data.session_minutes;
      state.gap = r.data.break_minutes;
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
  function confirmHtml(person, slot, minutes, tz) {
    return '<p class="plusH">Your request is on its way</p><p>' + esc(person) + " · " + esc(whenLabel(slot, tz)) + " · " + minutes + ' min</p><p class="muted">This is a request. ' + esc(person) + ' will confirm it.</p><a class="gold bkIcs" id="bkIcs" href="#">Add to calendar</a><button type="button" class="ghost" data-bkx>Done</button>';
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
  function requestSheet(p, offer, slot) {
    const mods = (p.mods || []).filter(Boolean);
    const signed = !!(me() && me().user_id);
    const mod = mods.length ? '<div class="bkSeg">' + mods.map((m, i) => '<button type="button" data-mod="' + esc(m) + '"' + (i ? "" : ' class="on"') + ">" + esc(m) + "</button>").join("") + "</div>" : "";
    const fields = signed
      ? mod + '<label class="lbl">Note, if you want<textarea id="bkNote" maxlength="500" rows="3" placeholder="Anything they should know"></textarea></label>'
      : '<label class="lbl">Name<input id="bkName" maxlength="80" autocomplete="name"></label><p class="bkLab">How can they reach you? Add at least one.</p><label class="lbl">Email<input id="bkEmail" type="email" maxlength="120" autocomplete="email"></label><label class="lbl">WhatsApp<input id="bkWhatsapp" maxlength="40" autocomplete="tel"></label><label class="lbl">Phone<input id="bkPhone" maxlength="40" autocomplete="tel"></label><label class="lbl">Note, if you want<textarea id="bkNote" maxlength="500" rows="3"></textarea></label><p class="muted">' + esc(p.name || "This practitioner") + ' may use this email, WhatsApp, or phone to contact you about this session.</p><label class="bkNews"><input id="bkNews" type="checkbox" checked> Send me FasciApp news</label><div id="tsBook"></div>';
    const d = sheet('<p><b>' + esc(slotFace(slot, offer.tz, offer.city_label, zone())) + "</b><br>" + offer.session_minutes + " min · " + esc(placeName(offer.tz, offer.city_label)) + ' time</p>' + fields + '<p class="muted">This is a request, not an instant booking.</p><button type="button" class="gold" id="bkSend">Request this session</button><p class="msg" id="bkErr"></p>', "Request this session");
    let modality = mods[0] || "";
    d.querySelectorAll("[data-mod]").forEach(b => b.onclick = () => { modality = b.dataset.mod; d.querySelectorAll("[data-mod]").forEach(x => x.classList.toggle("on", x === b)); });
    if (!signed && window.FaCaptcha) FaCaptcha.mount("book");
    const send = d.querySelector("#bkSend");
    send.onclick = async () => {
      const note = (d.querySelector("#bkNote") || {}).value || "";
      const err = d.querySelector("#bkErr");
      const client = sb();
      if (!client) return;
      send.disabled = true;
      if (signed) {
        const r = await client.rpc("fa_place_booking", { p_practitioner: p.user_id, p_starts: slot, p_modality: modality, p_note: note });
        send.disabled = false;
        if (r.error) { if (err) err.textContent = r.error.message; return; }
        mail(r.data);
        d.innerHTML = '<div class="ptPopDim" data-bkx></div><div class="ptPopBox bkSheet">' + confirmHtml(p.name || "Your practitioner", slot, offer.session_minutes, offer.tz) + "</div>";
        attachIcs(d, p.name || "Practitioner", slot, offer.session_minutes);
        d.onclick = e => { if (e.target.closest("[data-bkx]")) d.remove(); };
        return;
      }
      const name = (d.querySelector("#bkName") || {}).value || "";
      const email = (d.querySelector("#bkEmail") || {}).value || "";
      const whatsapp = (d.querySelector("#bkWhatsapp") || {}).value || "";
      const phone = (d.querySelector("#bkPhone") || {}).value || "";
      const bad = guestOk(name, email, whatsapp, phone);
      const news = !!((d.querySelector("#bkNews") || {}).checked);
      if (bad) { send.disabled = false; if (err) err.textContent = bad; return; }
      const token = window.FaCaptcha ? await FaCaptcha.token("book") : "";
      const cfg = window.FASCIAPP_CONFIG || {};
      let res;
      try {
        res = await fetch(cfg.SUPABASE_URL + "/functions/v1/booking-request", {
          method: "POST",
          headers: { "content-type": "application/json", apikey: cfg.SUPABASE_ANON_KEY || "", authorization: "Bearer " + (cfg.SUPABASE_ANON_KEY || "") },
          body: JSON.stringify({ practitioner_id: p.user_id, starts_at: slot, modality: modality, note: note, name: name, email: email, whatsapp: whatsapp, phone: phone, news: news, token: token || "" })
        });
      } catch (e) { send.disabled = false; if (err) err.textContent = "Could not send that request."; return; }
      const data = await res.json().catch(() => ({}));
      send.disabled = false;
      if (!res.ok) { if (err) err.textContent = data.error || "Could not send that request."; return; }
      d.innerHTML = '<div class="ptPopDim" data-bkx></div><div class="ptPopBox bkSheet">' + confirmHtml(p.name || "Your practitioner", slot, offer.session_minutes, offer.tz) + "</div>";
      attachIcs(d, p.name || "Practitioner", slot, offer.session_minutes);
      d.onclick = e => { if (e.target.closest("[data-bkx]")) d.remove(); };
    };
  }
  function paintOffer(box, p, offer, preview) {
    const tz = offer.tz || "UTC";
    const byDay = {};
    (offer.slots || []).forEach(iso => {
      const key = dayKey(iso, tz);
      (byDay[key] = byDay[key] || []).push(iso);
    });
    const today = dayKey(new Date().toISOString(), tz);
    let maxIndex = 3;
    Object.keys(byDay).forEach(key => {
      const gap = daysBetween(today, key);
      if (gap >= 0) maxIndex = Math.max(maxIndex, Math.min(5, Math.floor(gap / 7)));
    });
    let index = 0;
    let selected = "";
    const note = preview ? '<p class="bkNote">This is how clients see your booking.</p>' : "";
    const paint = () => {
      if (!(offer.slots || []).length) {
        box.innerHTML = '<section class="bkCard"><b>Book a session</b>' + note + '<p class="bkMeta">' + offer.session_minutes + ' min</p><p class="muted">No open times in the next four weeks.</p></section>';
        return;
      }
      const keys = weekKeys(today, index);
      if (keys.indexOf(selected) < 0) selected = keys.filter(k => byDay[k] && byDay[k].length)[0] || "";
      const pills = keys.map(k => {
        const part = pillParts(k);
        const open = !!(byDay[k] && byDay[k].length);
        return '<button type="button" class="bkPill' + (k === selected ? " on" : "") + (open ? "" : " off") + '" data-bkday="' + k + '"' + (open ? "" : " disabled") + '><small>' + esc(part.wd) + "</small><b>" + esc(part.day) + "</b></button>";
      }).join("");
      const slots = selected && byDay[selected] ? byDay[selected] : [];
      const chips = slots.map(iso => '<button type="button" class="bkTime" data-slot="' + esc(iso) + '">' + esc(timeLabel(iso, tz)) + "</button>").join("");
      const sample = slots[0] || (offer.slots || [])[0];
      const shift = sample && zone() !== tz ? tzShiftMin(sample, tz, zone()) : 0;
      const whenNote = '<p class="bkTzNote">' + esc(shiftLine(offer.city_label, tz, shift)) + "</p>";
      box.innerHTML = '<section class="bkCard"><b>Book a session</b>' + note + '<p class="bkMeta">' + offer.session_minutes + ' min</p>'
        + '<div class="bkNav"><button type="button" class="bkStep" data-bkprev aria-label="Previous 7 days"' + (index ? "" : " disabled") + '>‹</button><b>Next 7 days · ' + esc(rangeText(keys)) + '</b><button type="button" class="bkStep" data-bknext aria-label="Next 7 days"' + (index < maxIndex ? "" : " disabled") + ">›</button></div>"
        + '<div class="bkWeek">' + pills + "</div>"
        + (chips ? '<div class="bkTimes">' + chips + "</div>" : '<p class="bkEmpty">No open times these days.</p>')
        + whenNote + "</section>";
      const prev = box.querySelector("[data-bkprev]");
      const next = box.querySelector("[data-bknext]");
      if (prev) prev.onclick = () => { if (index < 1) return; index -= 1; selected = ""; paint(); };
      if (next) next.onclick = () => { if (index >= maxIndex) return; index += 1; selected = ""; paint(); };
      box.querySelectorAll("[data-bkday]").forEach(b => { if (!b.disabled) b.onclick = () => { selected = b.dataset.bkday; paint(); }; });
      if (!preview) box.querySelectorAll("[data-slot]").forEach(b => b.onclick = () => requestSheet(p, offer, b.dataset.slot));
      const card = box.querySelector(".bkCard");
      if (!card) return;
      let sx = 0, sy = 0;
      card.addEventListener("touchstart", e => { if (!e.touches[0]) return; sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
      card.addEventListener("touchend", e => {
        if (!e.changedTouches[0]) return;
        const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
        if (dx < 0 && index < maxIndex) { index += 1; selected = ""; paint(); }
        else if (dx > 0 && index > 0) { index -= 1; selected = ""; paint(); }
      }, { passive: true });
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
      const name = row.client_name || row.guest_name || "Client";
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
  return { slotsFor, startTimes, mapSlots, tidySlots, blockedStarts, ownPlan, slotFace, daySpan, slotCount, guestOk, clock, minsOf, requestWhen, weekKeys, rangeText, shiftLine, tzShiftMin, mountCal, mountProfile, mountInbox, openEditor };
});
