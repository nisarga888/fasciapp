/* Client Space. One place owns the name, so a rename stays a one-line change.
   Account kind lives in public.account_kinds (RLS by auth.uid()). Until that
   table exists, a new client is recognised from sign-up metadata and the
   profile is kept on this device. No practitioner listing is created here. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.FA_SPACE = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const NAME = "Client Space";
  const HOME_SUB = "Your sessions, journal & favourites";
  const KIND = "client";
  const PRACT_NAME = "Practitioner Space";
  const PRACT_SUB = "Add me to the map";
  const EMPTY = "No sessions booked yet";
  const ADMIN_ID = "fea03ec6-5408-494d-8848-228c34f357de";
  const CLIENT_ID = "dbdb10ef-565e-44da-9e68-f916ca6bdece";
  const LOCAL = "fa_client_profile";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function initials(name) {
    const p = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!p.length) return "•";
    return (p[0].charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : "")).toUpperCase();
  }
  function safePhoto(src) {
    const s = String(src || "").trim();
    if (/^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/=\s]+$/i.test(s) && s.length <= 250000) return s;
    if (/^https:\/\/[^\s"'<>]+$/i.test(s) && s.length < 500) return s;
    if (/^ph\/[A-Za-z0-9._-]+$/i.test(s)) return s;
    return "";
  }
  function pickPhoto() {
    for (let i = 0; i < arguments.length; i++) {
      const photo = safePhoto(arguments[i]);
      if (photo) return photo;
    }
    return "";
  }
  function isMissing(err) {
    const msg = String((err && (err.message || err.code || err)) || "").toLowerCase();
    return /account_kinds|schema cache|could not find|does not exist|pgrst202|pgrst205|42p01|42883|fa_my_booked_sessions|fa_admin_client_preview/.test(msg);
  }
  function isAdmin(userId) {
    try { if (typeof window !== "undefined" && window.FA_TR && window.FA_TR.isAdminUser) return window.FA_TR.isAdminUser(userId); } catch (e) {}
    return String(userId || "").toLowerCase() === ADMIN_ID;
  }
  function canSwitch(userId) {
    const id = String(userId || "").toLowerCase();
    return id === ADMIN_ID || id === CLIENT_ID;
  }
  function switchButton(userId) {
    if (!canSwitch(userId)) return "";
    return '<button type="button" class="faSwitch" data-fap="switchacc">Switch account</button>';
  }
  function authTitle(up) { return up ? "Join " + NAME : "Sign in to " + NAME; }
  function practTitle(up) { return up ? "Join " + PRACT_NAME : "Sign in to " + PRACT_NAME; }
  function decideKind(row, hinted, hasListing) {
    if (row && row.kind === "practitioner") return "practitioner";
    if (row && row.kind === KIND) return KIND;
    if (hasListing) return "practitioner";
    if (hinted === "practitioner") return "practitioner";
    return KIND;
  }
  function profileTile(o) {
    o = o || {};
    const title = o.title || "Profile";
    const sub = o.sub || "Photo, name and details";
    const fap = o.fap || "edit";
    const name = o.name || "";
    const photo = safePhoto(o.photo);
    const bg = photo
      ? '<img class="faTileBg" alt="" src="' + esc(photo) + '">'
      : '<span class="faTileBg faTileGrad" aria-hidden="true"><b>' + esc(initials(name)) + "</b></span>";
    return '<button type="button" class="ltile faT faPhotoTile" data-fap="' + esc(fap) + '" style="--tb:#0e4a50" aria-label="' + esc(title) + '">'
      + bg + '<span class="faTileShade"></span><span class="faTt"><b>' + esc(title) + "</b><small>" + esc(sub) + "</small></span></button>";
  }
  function iconTile(fap, bg, icon, title, sub) {
    return '<button type="button" class="ltile faT" data-fap="' + esc(fap) + '" style="--tb:' + bg + '"><span class="ltIc" aria-hidden="true">' + icon + '</span><span class="faTt"><b>' + esc(title) + "</b><small>" + esc(sub) + "</small></span></button>";
  }
  let model = { name: "", photo: "", email: "", scans: 0, preview: false, home: false, live: false, journal: [], gratitude: [], favourites: [], sessions: [] };
  let preview = false;
  function previewing() { return preview; }
  function whenLabel(iso, tz) {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return "";
    const opt = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };
    if (tz) opt.timeZone = tz;
    try { return new Intl.DateTimeFormat("en-GB", opt).format(d); } catch (e) {
      delete opt.timeZone;
      try { return new Intl.DateTimeFormat("en-GB", opt).format(d); } catch (e2) { return ""; }
    }
  }
  function calendarHtml(rows) {
    rows = Array.isArray(rows) ? rows : [];
    if (!rows.length) return '<p class="csEmpty">' + EMPTY + "</p>";
    return '<ul class="csCal">' + rows.map(r => {
      const when = whenLabel(r.starts_at, r.tz);
      const who = r.practitioner_name || "Your practitioner";
      const mod = r.modality ? " · " + r.modality : "";
      return "<li><b>" + esc(when || "Session") + "</b><small>" + esc(who + mod) + "</small></li>";
    }).join("") + "</ul>";
  }
  function homeBlock() {
    const card = (cls, ic, title, sub) => '<button type="button" class="big ' + cls + '" data-fap="cnoop"><span class="ic">' + ic + "</span><span><b>" + esc(title) + "</b><small>" + esc(sub) + "</small></span></button>";
    return '<div class="csHomePrev"><p class="csPrevNote">Preview of the home screen. These buttons are not live, and you stay signed in.</p><div class="choices">'
      + card("gold", "🔍", "Just looking", "Find a practitioner near me · no login needed")
      + card("outline", "📍", PRACT_NAME, PRACT_SUB)
      + card("outline", "🧘", NAME, HOME_SUB)
      + '</div><button type="button" class="ghost" data-fap="cback">Back to ' + esc(NAME) + "</button></div>";
  }
  function clientGrid(over) {
    const saved = model;
    if (over) model = Object.assign({}, model, over);
    const html = clientGridHtml();
    model = saved;
    return html;
  }
  function clientGridHtml() {
    if (model.home) return homeBlock();
    const name = model.name || "Your name";
    const scans = model.scans > 0 ? iconTile("scan", "#4a3f5e", "◎", "Scans", "Assessments you already have") : "";
    const banner = model.preview
      ? (model.live
        ? '<p class="csPrevNote">Previewing: ' + esc(name) + " (" + esc(NAME) + ", read-only)</p>"
        : '<p class="csPrevNote">Preview · ' + esc(NAME) + ". This account’s details are not loaded yet.</p>")
      : "";
    const extra = model.preview
      ? '<button type="button" class="ghost csLink" data-fap="chome">See the home screen</button><button type="button" class="ghost csLink" data-fap="cend">Back to my profile</button>'
      : '<button type="button" class="ghost csLink" data-fap="clab">Fascia Lab</button><button type="button" class="csLink csPract" data-fap="cpract">I\'m a practitioner – add me to the map</button>';
    const back = !model.preview && model.switchAdmin
      ? '<button type="button" class="csSwitchLink" data-fap="switchadmin">Switch to practitioner account</button>'
      : "";
    const swap = !model.preview && model.canSwitch ? switchButton(CLIENT_ID) : "";
    return banner + swap + back + '<div class="faHead"><span class="faHeadTx"><b>' + esc(name) + "</b><small>" + esc(NAME) + '</small></span></div><div class="faGrid">'
      + profileTile({ photo: model.photo, name: name, title: "Profile", sub: "Your name and photo", fap: "cprofile" })
      + iconTile("journal", "#c99e67", "✎", "Journal", "Gratitude, day by day")
      + iconTile("favs", "#3d2c3a", "♥", "Favourites", "Links you saved")
      + iconTile("ccal", "#16695f", "📅", "Calendar", "Sessions booked for you")
      + scans
      + '</div><div class="csLinks">' + extra + "</div>"
      + '<button type="button" class="bCard" data-bact="login"><span class="ic">🔐</span><span class="sb"><b>Login &amp; security</b><p>' + esc(model.email || "The email and password you use to sign in.") + "</p></span><span class=\"ed\">Edit</span></button>";
  }
  function book() {
    try { return typeof localStorage === "undefined" ? null : localStorage; } catch (e) { return null; }
  }
  function accounts() {
    return (typeof window !== "undefined" && window.faAccounts) ? window.faAccounts(book()) : {};
  }
  function adminLink(userId) {
    if (!isAdmin(userId)) return "";
    return '<button type="button" class="csAdminQuiet" data-fap="clientpreview">Preview Client Space</button>';
  }
  function accountBar(userId) {
    return adminLink(userId);
  }
  function paintHome(doc) {
    const d = doc || (typeof document !== "undefined" ? document : null);
    if (!d || !d.querySelector) return;
    const set = (sel, text) => { const el = d.querySelector(sel); if (el) el.textContent = text; };
    set('[data-space="pract-name"]', PRACT_NAME);
    set('[data-space="pract-sub"]', PRACT_SUB);
    set('[data-space="name"]', NAME);
    set('[data-space="sub"]', HOME_SUB);
  }
  function readLocal(id) {
    try {
      const all = JSON.parse(localStorage.getItem(LOCAL) || "{}");
      return (all && all[id]) || {};
    } catch (e) { return {}; }
  }
  function writeLocal(id, row) {
    try {
      const all = JSON.parse(localStorage.getItem(LOCAL) || "{}") || {};
      all[id] = { name: String(row.name || "").slice(0, 80), photo: safePhoto(row.photo) };
      localStorage.setItem(LOCAL, JSON.stringify(all));
    } catch (e) {}
  }
  async function sessionOf() {
    const sb = (typeof window !== "undefined" && window.faSb) || null;
    if (!sb || !window.faProfileSession) return { sb: null, session: null };
    try { return { sb, session: await window.faProfileSession(sb) }; } catch (e) { return { sb, session: null }; }
  }
  async function readRow() {
    const pack = await sessionOf();
    if (!pack.sb || !pack.session) return { missing: false, row: null, session: pack.session, sb: pack.sb || null };
    const r = await pack.sb.from("account_kinds").select("kind,display_name,photo").eq("user_id", pack.session.user_id).maybeSingle();
    if (r.error) {
      if (isMissing(r.error)) return { missing: true, row: null, session: pack.session, sb: pack.sb };
      return { missing: false, row: null, session: pack.session, sb: pack.sb, error: r.error };
    }
    return { missing: false, row: r.data, session: pack.session, sb: pack.sb };
  }
  async function hasListing() {
    try {
      if (!window.DB || !DB.mine) return false;
      const p = await DB.mine();
      return !!(p && (p.name || p.address || p.city));
    } catch (e) { return false; }
  }
  async function kind() {
    const pack = await readRow();
    const hinted = pack.session && pack.session.account_type === "practitioner" ? "practitioner" : (pack.session && pack.session.account_type === KIND ? KIND : "");
    const listed = await hasListing();
    const decided = decideKind(pack.row, hinted, listed);
    if (!pack.row && !pack.missing && decided === KIND && pack.session && pack.sb) {
      const ins = await pack.sb.from("account_kinds").upsert({ user_id: pack.session.user_id, kind: KIND }, { onConflict: "user_id", ignoreDuplicates: true });
      if (ins && ins.error && !isMissing(ins.error) && !/duplicate|23505/i.test(ins.error.message || "")) console.warn(ins.error);
    }
    return decided;
  }
  async function ensureClient() { return kind(); }
  async function ensurePractitioner() {
    const pack = await sessionOf();
    if (!pack.sb || !pack.session || pack.missing) return;
    const r = await pack.sb.from("account_kinds").upsert({ user_id: pack.session.user_id, kind: "practitioner", updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (r && r.error && !isMissing(r.error)) console.warn(r.error);
  }
  function rowsOf(value, max) {
    return Array.isArray(value) ? value.slice(0, max) : [];
  }
  function firstText() {
    for (let i = 0; i < arguments.length; i++) {
      const s = String(arguments[i] == null ? "" : arguments[i]).trim();
      if (s) return s.slice(0, 80);
    }
    return "";
  }
  function previewUserId(data) {
    if (data && data.user_id) return String(data.user_id);
    const saved = Object.values(accounts());
    const hit = saved.find(a => String(a && a.email || "").toLowerCase() === "hypero@interia.pl");
    return hit && hit.user_id ? String(hit.user_id) : "";
  }
  function resolveProfile(data, local) {
    data = data || {};
    local = local || {};
    const split = data.user_id || Object.prototype.hasOwnProperty.call(data, "display_name") || Object.prototype.hasOwnProperty.call(data, "email_prefix");
    const name = split
      ? firstText(data.display_name, local.name, data.listing_name, data.full_name, data.meta_name, data.email_prefix)
      : firstText(local.name, data.name);
    const photo = split
      ? pickPhoto(data.account_photo, local.photo, data.listing_photo, data.trainee_photo)
      : pickPhoto(local.photo, data.photo);
    return { name: name, photo: photo };
  }
  function previewFromRpc(data) {
    if (typeof data === "string") {
      try { data = JSON.parse(data); } catch (e) { return null; }
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const local = readLocal(previewUserId(data));
    const who = resolveProfile(data, local);
    return {
      name: who.name,
      photo: who.photo,
      user_id: data.user_id || previewUserId(data),
      journal: rowsOf(data.journal, 80),
      gratitude: rowsOf(data.gratitude, 400),
      favourites: rowsOf(data.favourites, 80),
      sessions: rowsOf(data.sessions, 100)
    };
  }
  async function loadPreview(client) {
    if (!client || !client.rpc) return null;
    let r;
    try { r = await client.rpc("fa_admin_client_preview"); } catch (e) { return null; }
    if (!r || r.error || r.data == null) return null;
    return previewFromRpc(r.data);
  }
  function entryText(row) {
    const body = String((row && row.body) || "");
    if (row && row.mood === "weather") {
      let note = "";
      let weather = "";
      try {
        const o = JSON.parse(body);
        weather = o && o.w ? String(o.w) : "";
        note = o && o.note ? String(o.note) : "";
      } catch (e) {}
      return ("Body weather" + (weather ? " · " + weather : "") + (note ? " · " + note : "")).slice(0, 180);
    }
    return body.replace(/\s+/g, " ").trim().slice(0, 500);
  }
  function journalHtml(rows) {
    rows = Array.isArray(rows) ? rows : [];
    if (!rows.length) return '<p class="csEmpty">No journal entries yet.</p>';
    return '<ul class="csCal">' + rows.map(r => {
      const when = r.day || whenLabel(r.created_at) || "Note";
      return "<li><b>" + esc(when) + "</b><small>" + esc(entryText(r)) + "</small></li>";
    }).join("") + "</ul>";
  }
  function favHtml(rows) {
    rows = Array.isArray(rows) ? rows : [];
    if (!rows.length) return '<p class="csEmpty">No favourites yet.</p>';
    return '<ul class="csCal">' + rows.map(r => "<li><b>" + esc(r.title || "Saved") + "</b><small>" + esc(r.source || "") + "</small></li>").join("") + "</ul>";
  }
  function hasSavedAdmin(userId) {
    const all = accounts();
    return !!all[ADMIN_ID] && all[ADMIN_ID].refresh_token && String(userId || "") !== ADMIN_ID;
  }
  async function rememberCurrent() {
    const client = typeof window !== "undefined" ? window.faSb : null;
    if (!client || !window.faProfileSession || !window.faSaveAccount) return;
    const s = await window.faProfileSession(client);
    if (!s || !s.user_id || !s.refresh_token || !canSwitch(s.user_id)) return;
    window.faSaveAccount(Object.assign({}, s, { kind: s.account_type === "client" && !isAdmin(s.user_id) ? "client" : "practitioner" }), book());
  }
  async function forgetCurrent() {
    const client = typeof window !== "undefined" ? window.faSb : null;
    if (!client || !window.faProfileSession || !window.faDropAccount) return;
    const s = await window.faProfileSession(client);
    if (s && s.user_id) window.faDropAccount(s.user_id, book());
  }
  function askLogin(email, msg) {
    if (window.faOpenLogin) window.faOpenLogin(msg || "", email || "");
  }
  function otherAccount(userId) {
    return String(userId || "").toLowerCase() === ADMIN_ID ? CLIENT_ID : ADMIN_ID;
  }
  async function beginAddAccount() {
    await rememberCurrent();
    try { sessionStorage.setItem("fa_add_account", "1"); } catch (e) {}
    askLogin("", "");
  }
  async function switchTo(id) {
    const row = accounts()[id];
    if (!row || !row.refresh_token) { beginAddAccount(); return; }
    await rememberCurrent();
    const client = window.faSb;
    const res = window.faApplySaved ? await window.faApplySaved(client, row) : { ok: false, expired: true };
    if (!res || !res.ok) {
      if (window.faDropAccount) window.faDropAccount(id, book());
      askLogin(row.email, "That sign-in expired. Please log in again.");
      return;
    }
    await rememberCurrent();
    try { sessionStorage.setItem("fa_show", "profile"); } catch (e) {}
    location.reload();
  }
  async function switchAccount() {
    let current = "";
    try {
      const s = window.faSb && window.faProfileSession ? await window.faProfileSession(window.faSb) : null;
      current = s && s.user_id || "";
    } catch (e) {}
    if (!canSwitch(current)) return;
    const other = otherAccount(current);
    const row = accounts()[other];
    if (!row || !row.refresh_token) {
      await rememberCurrent();
      try { sessionStorage.setItem("fa_add_account", "1"); } catch (e) {}
      askLogin("", "Sign in to the other account once. This phone will remember it, and you can switch with one tap.");
      return;
    }
    return switchTo(other);
  }
  let pushedLocal = false;
  function photoPatch(server, local){
    server = server || {};
    local = local || {};
    const patch = {};
    const serverName = String(server.display_name || "").trim();
    const localName = String(local.name || "").trim().slice(0, 80);
    const serverPhoto = pickPhoto(server.photo);
    const localPhoto = pickPhoto(local.photo);
    if (!serverName && localName) patch.display_name = localName;
    if (!serverPhoto && localPhoto) patch.photo = localPhoto;
    return patch;
  }
  function rowOf(res){
    const data = res && res.data;
    return Array.isArray(data) ? data[0] : data;
  }
  async function writeAccount(sb, id, row, exists){
    const upd = await sb.from("account_kinds").update(row).eq("user_id", id).select("user_id,display_name,photo");
    if (upd.error) return upd;
    if (rowOf(upd)) return upd;
    if (exists) return { error: { message: "The photo was not stored." }, data: null };
    return sb.from("account_kinds").insert(Object.assign({ user_id: id, kind: KIND }, row)).select("user_id,display_name,photo");
  }
  async function pushLocal(pack, local){
    if (pushedLocal || !pack || !pack.sb || !pack.session || !pack.session.user_id) return;
    if (pack.row && pack.row.kind && pack.row.kind !== "client") { pushedLocal = true; return; }
    const patch = photoPatch(pack.row, local);
    if (!patch.display_name && !patch.photo) { pushedLocal = true; return; }
    patch.updated_at = new Date().toISOString();
    const res = await writeAccount(pack.sb, pack.session.user_id, patch, !!(pack.row && pack.row.user_id) || !!(pack.row && pack.row.kind));
    if (res && res.error && /duplicate|23505/i.test(res.error.message || "")) { pushedLocal = true; return; }
    if (res && res.error) return;
    const wrote = rowOf(res);
    if (patch.photo && wrote && pickPhoto(wrote.photo) !== patch.photo) return;
    pushedLocal = true;
  }
  async function syncStored(){
    if (pushedLocal) return;
    const pack = await readRow();
    if (!pack.session || !pack.session.user_id) return;
    if (pack.row && pack.row.kind && pack.row.kind !== "client") { pushedLocal = true; return; }
    await pushLocal(pack, readLocal(pack.session.user_id));
  }
  async function prepare() {
    if (preview) {
      const got = await loadPreview(typeof window !== "undefined" ? window.faSb : null);
      const name = (got && got.name) || "";
      model = {
        name: name,
        photo: got ? got.photo : "",
        email: "",
        scans: 0,
        preview: true,
        home: false,
        live: !!got,
        switchAdmin: false,
        journal: got ? got.journal : [],
        gratitude: got ? got.gratitude : [],
        favourites: got ? got.favourites : [],
        sessions: got ? got.sessions : []
      };
      return;
    }
    const pack = await readRow();
    const session = pack.session || {};
    const local = session.user_id ? readLocal(session.user_id) : {};
    let name = (pack.row && pack.row.display_name) || local.name || "";
    let photo = pickPhoto(pack.row && pack.row.photo, local.photo);
    const client = typeof window !== "undefined" ? window.faSb : null;
    if ((!name || !photo) && window.DB && DB.mine) {
      try {
        const mine = await DB.mine();
        if (mine) {
          if (!name) name = mine.name || "";
          if (!photo) photo = pickPhoto(mine.photo);
        }
      } catch (e) {}
    }
    if (!photo && client && session.user_id) {
      try {
        const t = await client.from("bbtrs_trainees").select("photo").eq("user_id", session.user_id).maybeSingle();
        if (t && t.data) photo = pickPhoto(t.data.photo);
      } catch (e) {}
    }
    if (!name && session.email) name = String(session.email).split("@")[0];
    if (client && session.user_id && !preview) pushLocal(pack, local);
    let scans = 0;
    if (client && session.user_id) {
      try {
        const r = await client.from("assessments").select("id", { count: "exact", head: true });
        if (r && !r.error) scans = r.count || 0;
      } catch (e) {}
    }
    model = { name: name, photo: photo, email: session.email || "", scans: scans, preview: false, home: false, live: false, canSwitch: canSwitch(session.user_id), switchAdmin: hasSavedAdmin(session.user_id), journal: [], favourites: [], sessions: [] };
  }
  function toast(msg) { try { if (window.showToast) window.showToast(msg); } catch (e) {} }
  function shell(html, label) {
    if (typeof document === "undefined") return null;
    let d = document.getElementById("csPop");
    if (!d) { d = document.createElement("div"); d.id = "csPop"; d.className = "ptPop"; document.body.appendChild(d); }
    d.innerHTML = '<div class="ptPopDim" data-csx></div><div class="ptPopBox" role="dialog" aria-modal="true" aria-label="' + esc(label) + '"><div class="ptPopTop"><b>' + esc(label) + '</b><button type="button" class="ptPopX" data-csx aria-label="Close">✕</button></div>' + html + "</div>";
    d.onclick = e => { if (e.target.closest("[data-csx]")) d.remove(); };
    return d;
  }
  function openJournal() {
    const fine = '<p class="plusFine">Read-only. Journal entries from this Client Space account.</p>';
    const body = model.live ? fine + journalHtml(model.journal) : fine + '<p class="csEmpty">Preview data is not available yet.</p>';
    shell(body, "My Journal");
  }
  function openFavourites() {
    const fine = '<p class="plusFine">Read-only. Favourites saved on this Client Space account.</p>';
    const body = model.live ? fine + favHtml(model.favourites) : fine + '<p class="csEmpty">Preview data is not available yet.</p>';
    shell(body, "My Favourites");
  }
  async function openCalendar() {
    if (preview) {
      const fine = '<p class="plusFine">Read-only. Sessions booked for this Client Space account.</p>';
      const body = model.live ? fine + calendarHtml(model.sessions) : fine + '<p class="csEmpty">Preview data is not available yet.</p>';
      shell(body, "My Calendar");
      return;
    }
    const pack = await sessionOf();
    let rows = [];
    let note = "";
    if (pack.sb) {
      const r = await pack.sb.rpc("fa_my_booked_sessions");
      if (r.error) {
        rows = [];
        note = isMissing(r.error) ? "" : '<p class="csEmpty">Could not load your sessions. Please try again.</p>';
      } else rows = r.data || [];
    }
    const body = '<p class="plusFine">Sessions your practitioner booked for you. This calendar is read-only.</p>' + (note || calendarHtml(rows));
    shell(body, "My Calendar");
  }
  function openProfile() {
    const name = model.name || "";
    const photo = safePhoto(model.photo);
    const face = photo ? '<img class="csFace" alt="" src="' + esc(photo) + '">' : '<span class="csFace faTileGrad"><b>' + esc(initials(name)) + "</b></span>";
    const save = model.preview ? '<p class="plusFine">Preview only. Your practitioner profile is unchanged.</p>' : '<label class="lbl">Name<input id="csName" maxlength="80" value="' + esc(name) + '"></label><label class="phbtn">Add or change photo<input id="csPhoto" type="file" accept="image/*" hidden></label><button type="button" class="gold" id="csSave">Save</button><p class="msg" id="csMsg"></p>';
    const d = shell(face + save, "My Profile");
    if (!d || model.preview) return;
    const file = d.querySelector("#csPhoto");
    if (file) file.onchange = async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      const data = await fitPhoto(f);
      if (!safePhoto(data)) { const m = d.querySelector("#csMsg"); if (m) m.textContent = "That photo is too large."; return; }
      model.photo = data;
      const img = d.querySelector(".csFace");
      if (img && img.tagName === "IMG") img.src = data;
    };
    const btn = d.querySelector("#csSave");
    if (btn) btn.onclick = () => saveProfile(d);
  }
  function fitPhoto(file) {
    return new Promise(resolve => {
      const r = new FileReader();
      r.onload = () => {
        const im = new Image();
        im.onload = () => {
          const c = document.createElement("canvas");
          const s = 256;
          const m = Math.min(im.width, im.height) || 1;
          c.width = c.height = s;
          c.getContext("2d").drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, s, s);
          let q = 0.85;
          let data = c.toDataURL("image/jpeg", q);
          while (data.length > 240000 && q > 0.45) { q = Math.round((q - 0.1) * 10) / 10; data = c.toDataURL("image/jpeg", q); }
          resolve(data);
        };
        im.onerror = () => resolve("");
        im.src = r.result;
      };
      r.onerror = () => resolve("");
      r.readAsDataURL(file);
    });
  }
  async function saveProfile(d) {
    const input = d.querySelector("#csName");
    const msg = d.querySelector("#csMsg");
    const name = String((input && input.value) || "").trim().slice(0, 80);
    const photo = safePhoto(model.photo);
    if (!name) { if (msg) msg.textContent = "Please add your name."; return; }
    const pack = await readRow();
    const id = pack.session && pack.session.user_id;
    if (pack.sb && id && !pack.missing) {
      const row = { display_name: name, photo: photo, updated_at: new Date().toISOString() };
      const r = await writeAccount(pack.sb, id, row, !!(pack.row && (pack.row.kind || pack.row.user_id)));
      const wrote = rowOf(r);
      if (r.error && isMissing(r.error)) writeLocal(id, { name, photo });
      else if (r.error || (photo && wrote && pickPhoto(wrote.photo) !== photo)) {
        writeLocal(id, { name, photo });
        if (msg) msg.textContent = (r.error && r.error.message) || "The photo was not stored. It is kept on this phone.";
        return;
      } else writeLocal(id, { name, photo });
    } else if (id) writeLocal(id, { name, photo });
    model.name = name;
    model.photo = photo;
    toast("Saved");
    if (d && d.remove) d.remove();
    if (window.faPanels) window.faPanels();
  }
  async function becomePractitioner() {
    if (preview) return;
    const pack = await readRow();
    if (pack.sb && pack.session && !pack.missing) {
      const r = await pack.sb.from("account_kinds").upsert({ user_id: pack.session.user_id, kind: "practitioner", updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (r.error && !isMissing(r.error)) toast("Could not switch just yet. You can still fill in the map form.");
    }
    const v = typeof document !== "undefined" ? document.querySelector("#profView") : null;
    if (v) delete v.dataset.space;
    if (window.faBecomePractitioner) window.faBecomePractitioner();
  }
  async function mount() {
    if (typeof document === "undefined") return;
    await prepare();
    const v = document.querySelector("#profView");
    const f = document.querySelector("#profForm");
    if (!v) return;
    v.dataset.space = "client";
    v.dataset.listed = "0";
    const h2 = document.querySelector("#profile h2");
    if (h2) h2.textContent = NAME;
    const log = document.querySelector("#logCard");
    if (log) log.hidden = true;
    const card = document.querySelector(".bbtrsEntry");
    if (card) card.hidden = true;
    v.innerHTML = '<div class="bHead" hidden></div><button type="button" class="bSet" data-bact="settings">⚙ Settings</button><div class="bOut"><button type="button" class="ghost" id="pOut2">Log out</button></div>';
    v.hidden = false;
    if (f) f.hidden = true;
    v.classList.add("faClean");
    v.classList.remove("faEdit");
    v.dataset.mode = "clean";
    v.onclick = e => {
      const t = e.target;
      if (t.closest("#pOut2")) { if (window.faLogout) window.faLogout(); return; }
      const a = t.closest("[data-bact]");
      if (!a) return;
      const who = (typeof me !== "undefined" && me) || {};
      if (window.faOpenAccount) window.faOpenAccount({ news_optin: !!who.news_optin, consent: false, name: model.name || "" });
    };
    if (window.faPanels) await window.faPanels();
    rememberCurrent();
  }
  function startPreview() {
    preview = true;
    model.preview = true;
    model.home = false;
    if (window.faReloadProf) window.faReloadProf();
  }
  function stopPreview(silent) {
    preview = false;
    model.preview = false;
    model.home = false;
    const v = typeof document !== "undefined" ? document.querySelector("#profView") : null;
    if (v) delete v.dataset.space;
    if (!silent && window.faReloadProf) window.faReloadProf();
  }
  function act(f) {
    if (f === "cprofile") return openProfile();
    if (f === "ccal") return openCalendar();
    if (f === "journal") { if (window.FA_JOURNAL) return window.FA_JOURNAL.open(preview ? { gratitude: model.gratitude || [], notes: model.journal || [] } : undefined); return; }
    if (f === "favs") { if (preview) return openFavourites(); if (window.FA_KEEP) return window.FA_KEEP.open(); return; }
    if (f === "clab") { if (window.show) window.show("learn"); return; }
    if (f === "cpract") return becomePractitioner();
    if (f === "chome") { model.home = true; if (window.faPanels) window.faPanels(); return; }
    if (f === "cback") { model.home = false; if (window.faPanels) window.faPanels(); return; }
    if (f === "cend") return stopPreview();
    if (f === "clientpreview") return startPreview();
    if (f === "switchacc") return switchAccount();
    if (f === "switchadmin") return switchTo(ADMIN_ID);
  }
  if (typeof document !== "undefined") {
    const go = () => paintHome(document);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go);
    else go();
  }
  return {
    NAME, HOME_SUB, KIND, PRACT_NAME, PRACT_SUB, EMPTY, ADMIN_ID,
    esc, initials, safePhoto, pickPhoto, isMissing, isAdmin, canSwitch, switchButton, authTitle, practTitle, decideKind,
    profileTile, clientGrid, adminLink, accountBar, previewFromRpc, resolveProfile, calendarHtml, journalHtml, favHtml, paintHome, previewing, act,
    kind, ensureClient, ensurePractitioner, mount, startPreview, stopPreview, openCalendar, openProfile, rememberCurrent, forgetCurrent, syncStored, photoPatch
  };
});
