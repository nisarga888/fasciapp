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
    return out;
  }
  function guestOk(name, email, phone) {
    if (!String(name || "").trim()) return "Add your name.";
    const em = String(email || "").trim();
    const ph = String(phone || "").trim();
    if (!em && !ph) return "Add an email or a WhatsApp number.";
    if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return "That email does not look right.";
    return "";
  }
  function sb() { return (typeof window !== "undefined" && window.faSb) || null; }
  function me() { try { return window.faMe || null; } catch (e) { return null; } }
  function zone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) { return "UTC"; }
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
  function timeLabel(iso, tz) {
    try {
      return new Intl.DateTimeFormat("en-GB", { timeZone: tz || "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
    } catch (e) { return ""; }
  }
  function missing(err) {
    return /fa_booking|fa_my_availability|fa_save_availability|fa_place_booking|fa_my_booking|schema cache|does not exist|PGRST202/i.test(String(err && err.message || err || ""));
  }
  function blank() {
    const days = [true, true, true, true, true, false, false];
    const ranges = {};
    days.forEach((on, i) => { if (on) ranges[i] = [[9 * 60, 17 * 60]]; });
    return { minutes: 60, gap: 0, days, ranges, tz: zone(), city: "" };
  }
  let state = blank();
  let offerToken = 0;

  function editorHtml() {
    const seg = (group, value, opts) => opts.map(([v, label]) => '<button type="button" data-bk="' + group + '" data-v="' + v + '"' + (Number(value) === Number(v) ? ' class="on"' : "") + ">" + label + "</button>").join("");
    const days = DAYS.map((name, i) => '<button type="button" data-day="' + i + '"' + (state.days[i] ? ' class="on"' : "") + ">" + name + "</button>").join("");
    const ranges = DAYS.map((name, i) => {
      if (!state.days[i]) return "";
      const rows = (state.ranges[i] || [[9 * 60, 17 * 60]]).map((range, n) => '<label>' + name + ' <input type="time" data-time="start" data-day="' + i + '" data-n="' + n + '" value="' + clock(range[0]) + '"></label><label>to <input type="time" data-time="end" data-day="' + i + '" data-n="' + n + '" value="' + clock(range[1]) + '"></label>' + ((state.ranges[i] || []).length > 1 ? '<button type="button" data-drop="' + i + '" data-n="' + n + '" aria-label="Remove hours">×</button>' : ""));
      const chips = slotsFor(state.ranges[i] || [], state.minutes, state.gap).map(t => '<span class="bkChip">' + clock(t) + "</span>").join("");
      return '<div class="bkDay"><div class="bkRanges">' + rows.join("") + '</div><button type="button" class="ghost sm" data-add="' + i + '">+ Add hours</button><div class="bkChips">' + chips + "</div></div>";
    }).join("");
    return '<div class="bkEdit"><b>Your availability</b><p class="muted">Clients can request a time. You accept it into this calendar. Times use ' + esc(state.tz) + ".</p>"
      + '<p class="bkLab">Session length</p><div class="bkSeg">' + seg("len", state.minutes, [[60, "60 min"], [90, "90 min"]]) + "</div>"
      + '<p class="bkLab">Break between sessions</p><div class="bkSeg">' + seg("gap", state.gap, [[0, "None"], [15, "15 min"], [30, "30 min"]]) + "</div>"
      + '<p class="bkLab">Days</p><div class="bkDays">' + days + "</div>"
      + ranges
      + '<label class="lbl">City on the booking card<input id="bkCity" maxlength="80" value="' + esc(state.city) + '" placeholder="e.g. Warsaw"></label>'
      + '<button type="button" class="gold" id="bkSave">Save availability</button><p class="msg" id="bkMsg"></p></div>';
  }
  function readRanges() {
    const box = document.getElementById("bookEdit");
    if (!box) return;
    const city = box.querySelector("#bkCity");
    if (city) state.city = city.value;
    box.querySelectorAll("[data-time]").forEach(input => {
      const day = Number(input.getAttribute("data-day"));
      const n = Number(input.getAttribute("data-n"));
      const value = minsOf(input.value);
      if (!state.ranges[day] || !state.ranges[day][n] || value == null) return;
      const which = input.getAttribute("data-time") === "end" ? 1 : 0;
      state.ranges[day][n][which] = value;
    });
  }
  function paintEditor() {
    const host = document.getElementById("bookEdit");
    if (!host) return;
    readRanges();
    host.innerHTML = editorHtml();
    host.onclick = onEditor;
  }
  function onEditor(e) {
    const t = e.target.closest("button");
    if (!t || !t.closest("#bookEdit")) return;
    readRanges();
    if (t.id === "bkSave") return saveEditor();
    if (t.dataset.bk === "len") state.minutes = Number(t.dataset.v);
    if (t.dataset.bk === "gap") state.gap = Number(t.dataset.v);
    if (t.dataset.day != null && t.dataset.time == null && t.dataset.add == null && t.dataset.drop == null) {
      const day = Number(t.dataset.day);
      state.days[day] = !state.days[day];
      if (state.days[day] && !(state.ranges[day] || []).length) state.ranges[day] = [[9 * 60, 17 * 60]];
    }
    if (t.dataset.add != null) {
      const day = Number(t.dataset.add);
      const rows = state.ranges[day] || [];
      const last = rows.length ? rows[rows.length - 1][1] : 9 * 60;
      rows.push([last, Math.min(24 * 60, last + 180)]);
      state.ranges[day] = rows;
    }
    if (t.dataset.drop != null) {
      const day = Number(t.dataset.drop);
      state.ranges[day].splice(Number(t.dataset.n), 1);
    }
    paintEditor();
  }
  async function saveEditor() {
    const msg = document.getElementById("bkMsg");
    const hours = [];
    state.days.forEach((on, day) => {
      if (!on) return;
      (state.ranges[day] || []).forEach(range => {
        if (range[1] > range[0]) hours.push({ weekday: day, start_min: range[0], end_min: range[1] });
      });
    });
    if (!hours.length) { if (msg) msg.textContent = "Turn on a day and add hours."; return; }
    const client = sb();
    if (!client) return;
    const r = await client.rpc("fa_save_availability", { p_minutes: state.minutes, p_break: state.gap, p_tz: state.tz, p_city: state.city, p_hours: hours });
    if (r.error) { if (msg) msg.textContent = missing(r.error) ? "Availability isn't on the server yet." : r.error.message; return; }
    if (msg) msg.textContent = "Saved. Your profile now shows Book a session.";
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
    const client = sb();
    if (!client) return;
    const r = await client.rpc("fa_my_availability");
    if (r.error) { host.innerHTML = missing(r.error) ? "" : '<p class="msg">' + esc(r.error.message) + "</p>"; return; }
    if (r.data) {
      state.minutes = r.data.session_minutes;
      state.gap = r.data.break_minutes;
      state.tz = r.data.tz || state.tz;
      state.city = r.data.city_label || "";
      state.days = DAYS.map(() => false);
      state.ranges = {};
      (r.data.hours || []).forEach(h => {
        state.days[h.weekday] = true;
        state.ranges[h.weekday] = state.ranges[h.weekday] || [];
        state.ranges[h.weekday].push([h.start_min, h.end_min]);
      });
    }
    paintEditor();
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
      btn.onclick = () => { if (window.show) window.show("cal"); setTimeout(() => { const el = document.getElementById("bookEdit"); if (el) el.scrollIntoView({ block: "start" }); }, 300); };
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
      : '<label class="lbl">Name<input id="bkName" maxlength="80" autocomplete="name"></label><label class="lbl">Email<input id="bkEmail" type="email" maxlength="120" autocomplete="email"></label><label class="lbl">WhatsApp<input id="bkPhone" maxlength="40" autocomplete="tel"></label><label class="lbl">Note, if you want<textarea id="bkNote" maxlength="500" rows="3"></textarea></label><p class="muted">' + esc(p.name || "This practitioner") + ' may use this email or WhatsApp to contact you about this session.</p><div id="tsBook"></div>';
    const d = sheet('<p><b>' + esc(whenLabel(slot, offer.tz)) + "</b><br>" + offer.session_minutes + " min" + (offer.city_label ? " · " + esc(offer.city_label) + " time" : "") + '</p>' + fields + '<p class="muted">This is a request, not an instant booking.</p><button type="button" class="gold" id="bkSend">Request this session</button><p class="msg" id="bkErr"></p>', "Request this session");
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
      const phone = (d.querySelector("#bkPhone") || {}).value || "";
      const bad = guestOk(name, email, phone);
      if (bad) { send.disabled = false; if (err) err.textContent = bad; return; }
      const token = window.FaCaptcha ? await FaCaptcha.token("book") : "";
      const cfg = window.FASCIAPP_CONFIG || {};
      let res;
      try {
        res = await fetch(cfg.SUPABASE_URL + "/functions/v1/booking-request", {
          method: "POST",
          headers: { "content-type": "application/json", apikey: cfg.SUPABASE_ANON_KEY || "", authorization: "Bearer " + (cfg.SUPABASE_ANON_KEY || "") },
          body: JSON.stringify({ practitioner_id: p.user_id, starts_at: slot, modality: modality, note: note, name: name, email: email, phone: phone, token: token || "" })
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
  function paintOffer(box, p, offer) {
    const tz = offer.tz || "UTC";
    const days = [];
    (offer.slots || []).forEach(iso => {
      const key = dayKey(iso, tz);
      let day = days.find(d => d.key === key);
      if (!day) { day = { key: key, label: dayLabel(iso, tz), slots: [] }; days.push(day); }
      day.slots.push(iso);
    });
    const city = offer.city_label ? offer.city_label + " time" : (window.FA_TZ ? FA_TZ.zoneLabel(tz) : tz);
    box.innerHTML = '<section class="bkCard"><b>Book a session</b><p>' + offer.session_minutes + " min · " + esc(city) + "</p>"
      + (days.length ? '<div class="bkDays" id="bkDays">' + days.slice(0, 14).map((d, i) => '<button type="button" data-bkday="' + i + '"' + (i ? "" : ' class="on"') + ">" + esc(d.label) + "</button>").join("") + '</div><div class="bkChips" id="bkSlots"></div>' : '<p class="muted">No open times in the next four weeks.</p>')
      + "</section>";
    const paintSlots = i => {
      const day = days[i];
      const host = box.querySelector("#bkSlots");
      if (!host || !day) return;
      host.innerHTML = day.slots.map(iso => '<button type="button" class="bkChip" data-slot="' + esc(iso) + '">' + esc(timeLabel(iso, tz)) + "</button>").join("");
      host.querySelectorAll("[data-slot]").forEach(b => b.onclick = () => requestSheet(p, offer, b.dataset.slot));
    };
    if (days.length) paintSlots(0);
    box.querySelectorAll("[data-bkday]").forEach(b => b.onclick = () => {
      box.querySelectorAll("[data-bkday]").forEach(x => x.classList.toggle("on", x === b));
      paintSlots(Number(b.dataset.bkday));
    });
  }
  async function mountProfile(scr, p) {
    if (!scr || !p || !p.user_id) return;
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
    const token = ++offerToken;
    const r = await client.rpc("fa_booking_offer", { p_user: p.user_id });
    if (token !== offerToken) return;
    if (r.error || !r.data) { box.innerHTML = ""; return; }
    paintOffer(box, p, r.data);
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
      const name = row.guest_name || "Client";
      const wa = phoneLink(row.guest_phone);
      const extra = guest ? '<p class="muted">Guest · can’t reply in the app</p>' + (row.guest_email ? '<a class="ghost sm" href="mailto:' + esc(row.guest_email) + '">Email</a>' : "") + (wa ? '<a class="ghost sm" href="' + esc(wa) + '" target="_blank" rel="noopener">WhatsApp</a>' : "") : "";
      return '<article class="bkReq" data-id="' + esc(row.id) + '"><b>' + esc(name) + "</b><p>" + esc(whenLabel(row.starts_at, zone())) + " · " + row.session_minutes + " min" + (row.modality ? " · " + esc(row.modality) : "") + "</p>" + (row.note ? "<p>" + esc(row.note) + "</p>" : "") + extra
        + '<div class="bkActs"><button type="button" class="gold sm" data-accept>Accept</button><button type="button" class="ghost sm" data-suggest>Suggest a time</button>' + (guest ? "" : '<button type="button" class="ghost sm" data-reply>Reply</button>') + "</div></article>";
    }).join("");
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
  return { slotsFor, guestOk, clock, mountCal, mountProfile, mountInbox };
});
