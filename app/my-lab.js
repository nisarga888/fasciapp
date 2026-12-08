/* My Toolkit. A practitioner's own videos, courses and links.
   Self-contained so the public page and the profile editor share one store. */
(function(root, factory){
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.FA_MYLAB = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function(){
const GROUPS = [
  { id: "youtube", title: "YouTube videos" },
  { id: "course", title: "My courses & trainings" },
  { id: "link", title: "Other links" }
];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function esc(s){ return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function httpUrl(raw){
  const s = String(raw || "").trim();
  if (!s || s.length > 500 || /\s/.test(s) || !/^https?:\/\//i.test(s)) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (u.username || u.password || !u.hostname) return "";
    return u.href;
  } catch (e) { return ""; }
}
function kindOf(kind){ return GROUPS.some(g => g.id === kind) ? kind : ""; }
function toolkitPath(slug){ return "/p/" + String(slug || "").trim().toLowerCase() + "/toolkit"; }
function toolkitUrl(slug){ return "https://fasciapp.app" + toolkitPath(slug); }
function resourceUrl(slug, id){
  const base = toolkitUrl(slug);
  return id ? base + "?r=" + encodeURIComponent(id) : base;
}
function sb(){ return window.faSb || null; }
async function actor(){
  const session = window.DB && DB.session ? await DB.session().catch(() => null) : null;
  const id = (session && session.user_id) || "";
  if (id && window.faAdopt) faAdopt(session);
  const on = !!id || !!(window.faSignedIn && faSignedIn());
  return { client: sb(), id, on };
}
function toast(msg){ if (window.showToast) showToast(msg); }

let root = null;
function close(){ if (root) { root.remove(); root = null; } }
function shell(html, label){
  close();
  root = document.createElement("div");
  root.id = "myLabRoot";
  root.className = "ptPop";
  root.innerHTML = '<div class="ptPopDim" data-mlx></div><div class="ptPopBox" role="dialog" aria-modal="true" aria-label="' + esc(label) + '">' + html + "</div>";
  document.body.appendChild(root);
  root.addEventListener("click", e => { if (e.target.closest("[data-mlx]")) close(); });
  return root;
}
function top(title){
  return '<div class="ptPopTop"><b>' + esc(title) + '</b><button type="button" class="ptPopX" data-mlx aria-label="Close">✕</button></div>';
}

async function youtubeMeta(url){
  const clean = httpUrl(url);
  if (!clean || !/youtu\.be|youtube\.com|youtube-nocookie\.com/i.test(clean)) return null;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
  try {
    const res = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(clean), ctrl ? { signal: ctrl.signal } : {});
    if (!res.ok) return null;
    const data = await res.json();
    return {
      title: String(data.title || "").trim().slice(0, 140),
      thumb: httpUrl(data.thumbnail_url || "")
    };
  } catch (e) { return null; }
  finally { if (timer) clearTimeout(timer); }
}

async function mine(){
  const act = await actor();
  if (!act.client || !act.id) return [];
  const r = await act.client.from("practitioner_lab_resources").select("id,kind,url,title,description,thumb,visible_to_clients,sort_order,created_at").eq("user_id", act.id).order("sort_order", { ascending: true }).order("created_at", { ascending: true });
  if (r.error) throw new Error(r.error.message);
  return r.data || [];
}
async function visibleRows(userId){
  const client = sb();
  if (!client || !userId) return [];
  const r = await client.from("practitioner_lab_resources").select("id,kind,url,title,description,thumb,sort_order").eq("user_id", userId).eq("visible_to_clients", true).order("sort_order", { ascending: true });
  if (r.error) return [];
  return r.data || [];
}
async function visibleCount(userId){
  const client = sb();
  if (!client || !userId) return 0;
  const r = await client.from("practitioner_lab_resources").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("visible_to_clients", true);
  if (r.error) return 0;
  return r.count || 0;
}

function listingTile(n){
  n = Number(n) || 0;
  if (n < 1) return "";
  return '<button type="button" class="myLabTile" data-open-lab><span class="myLabMark" aria-hidden="true">▣</span><span><b>My Toolkit</b><small>' + n + (n === 1 ? " resource" : " resources") + " for clients</small></span></button>";
}
async function mountListing(slot, person){
  if (!slot || !person || !person.user_id || person.consent === false) { if (slot) slot.innerHTML = ""; return; }
  const n = await visibleCount(person.user_id);
  if (!slot.isConnected) return;
  slot.innerHTML = listingTile(n);
  const btn = slot.querySelector("[data-open-lab]");
  if (btn) btn.onclick = () => openPublic(person.slug || person.id);
}

function groupRows(rows){
  return GROUPS.map(g => ({ ...g, rows: (rows || []).filter(r => r.kind === g.id) }));
}
const ICON_RULES = [
  ["calendar", /\b(?:calendars?|trainings?|courses?|workshops?)\b/],
  ["call", /\b(?:video[-\s]?calls?|sessions?|online|zoom|private|1\s*[:\-]\s*1|1\s+on\s+1|one[-\s](?:to|on)[-\s]one)\b/],
  ["play", /\b(?:youtube|videos?)\b|\byoutu\.be\b/],
  ["book", /\b(?:e[-\s]?books?|audio[-\s]?books?|pdfs?|books?)\b/],
  ["breath", /\b(?:breathwork|breathing|breathe|breaths?)\b/],
  ["lotus", /\b(?:meditations?|meditating|meditate)\b/],
  ["audio", /\b(?:podcasts?|audio)\b/],
  ["globe", /\b(?:websites?|web\s*sites?)\b/],
  ["link", /\blinks?\b/]
];
const ICON_PATHS = {
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17M8 3.5v3.5M16 3.5v3.5"/><g fill="#5FC9C3" stroke="none"><circle cx="8" cy="13.2" r=".85"/><circle cx="12" cy="13.2" r=".85"/><circle cx="16" cy="13.2" r=".85"/><circle cx="8" cy="16.6" r=".85"/><circle cx="12" cy="16.6" r=".85"/></g>',
  call: '<rect x="2.5" y="7" width="12" height="10" rx="2"/><path class="t" d="m14.5 10.3 6-3v9.4l-6-3z"/>',
  play: '<circle cx="12" cy="12" r="8"/><path class="t" d="M10.2 8.8v6.4l5.5-3.2z"/>',
  book: '<path d="M12 7c-2.2-1.3-4.4-1.7-7.5-1.2v12.2c3.1-.5 5.3-.1 7.5 1.2 2.2-1.3 4.4-1.7 7.5-1.2V5.8c-3.1-.5-5.3-.1-7.5 1.2z"/><path class="t" d="M12 7v12.2"/>',
  breath: '<path d="M3 8.2c2.2-1.5 3.5 1.1 5.8-.2 2-1.1 3.4.9 5.6-.2 1.6-.8 3 .5 4.6-.3"/><path d="M3 12.6c2.2-1.5 3.5 1.1 5.8-.2 2-1.1 3.4.9 5.6-.2 1.6-.8 3 .5 4.6-.3"/><path class="t" d="M5.5 17c1.7-1.1 2.7.8 4.4-.2 1.5-.8 2.5.6 4.2-.2"/>',
  lotus: '<path d="M12 19c0-3.2 1.5-5.6 1.5-5.6S12 10 12 5c0 5-1.5 8.4-1.5 8.4S12 15.8 12 19z"/><path d="M10.6 14.6C8.2 13.6 5.8 11.4 5.6 8.8c2.2 1 4 2.8 5.2 5.6"/><path d="M13.4 14.6c2.4-1 4.8-3.2 5-5.8-2.2 1-4 2.8-5.2 5.6"/><path class="t" d="M8.8 12.4C6.8 10.6 6.2 8 7.2 6.2c1.4 1.6 2.2 3.6 1.8 6"/><path d="M15.2 12.4c2-1.8 2.6-4.4 1.6-6.2-1.4 1.6-2.2 3.6-1.8 6"/>',
  audio: '<path d="M4.8 13V12a7.2 7.2 0 0 1 14.4 0v1"/><rect x="3.2" y="13" width="3.8" height="6.2" rx="1.3"/><rect class="t" x="17" y="13" width="3.8" height="6.2" rx="1.3"/>',
  globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16"/><path class="t" d="M12 4c2.3 2.2 3.5 5 3.5 8s-1.2 5.8-3.5 8c-2.3-2.2-3.5-5-3.5-8s1.2-5.8 3.5-8z"/>',
  link: '<path d="M9.6 14.4a3.2 3.2 0 0 0 4.5.4l2-2a3.2 3.2 0 0 0-4.5-4.5l-1.2 1.1"/><path class="t" d="M14.4 9.6a3.2 3.2 0 0 0-4.5-.4l-2 2a3.2 3.2 0 0 0 4.5 4.5l1.2-1.1"/>',
  grad: '<path d="m2.8 10 9.2-5 9.2 5-9.2 5z"/><path d="M7 12.2v3.6c1.5 1.3 3.1 2 5 2s3.5-.7 5-2v-3.6"/><path class="t" d="M20.5 10.4V16"/>'
};
function iconKind(row){
  row = row || {};
  const text = (String(row.title || "") + " " + String(row.description || "")).toLowerCase();
  for (let i = 0; i < ICON_RULES.length; i++) if (ICON_RULES[i][1].test(text)) return ICON_RULES[i][0];
  if (row.kind === "youtube") return "play";
  if (row.kind === "course") return "grad";
  return "link";
}
function iconSvg(kind){
  return '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON_PATHS[kind] || ICON_PATHS.link) + "</svg>";
}
function thumbHtml(r){
  const thumb = httpUrl(r && r.thumb || "");
  if (thumb) return '<img class="myLabThumb" src="' + esc(thumb) + '" alt="">';
  return '<span class="myLabThumb ph" aria-hidden="true">' + iconSvg(iconKind(r)) + "</span>";
}
function rowCard(r, editor, person){
  const art = thumbHtml(r);
  const link = httpUrl(r.url);
  const save = !editor && person && typeof window !== "undefined" && window.FA_KEEP ? FA_KEEP.heart({
    kind: "toolkit", ref: String(r.id || ""), title: r.title, line: r.description || "", url: link, source: "from " + personTitle(person)
  }) : "";
  if (editor) {
    return '<article class="myLabRow" data-id="' + esc(r.id) + '">' + art
      + '<div class="myLabTx"><b>' + esc(r.title) + "</b><small>" + esc(r.description || link) + "</small></div>"
      + '<label class="myLabVis"><input type="checkbox" data-vis="' + esc(r.id) + '"' + (r.visible_to_clients ? " checked" : "") + "> Visible to clients</label>"
      + '<div class="myLabActs"><button type="button" class="toolkitShare sm" data-share-edit="' + esc(r.id) + '" aria-label="Share ' + esc(r.title) + '">' + SHARE_ICON + '</button><button type="button" data-edit="' + esc(r.id) + '">Edit</button><button type="button" data-del="' + esc(r.id) + '">Delete</button></div></article>';
  }
  return '<article class="myLabRow" id="labres-' + esc(r.id) + '">' + art
    + '<div class="myLabTx"><b>' + esc(r.title) + "</b>" + (r.description ? "<small>" + esc(r.description) + "</small>" : "") + "</div>"
    + '<div class="myLabActs">' + save + '<a class="gold" href="' + esc(link) + '" target="_blank" rel="noopener">Open</a><button type="button" class="toolkitShare sm" data-share-res="' + esc(r.id) + '" aria-label="Share ' + esc(r.title) + '">' + SHARE_ICON + "</button></div></article>";
}

const HINT = "Switch on at least one item to share";
const SHARE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="12" r="2.2"/><circle cx="17" cy="6.5" r="2.2"/><circle cx="17" cy="17.5" r="2.2"/><path d="M8.1 11.1 14.8 7.7M8.1 12.9l6.7 3.4"/></svg>';
function whatsappLink(url, title){
  return "https://wa.me/?text=" + encodeURIComponent(String(title || "My Toolkit") + " " + url);
}
function mailLink(url, title){
  const subject = String(title || "My Toolkit");
  return "mailto:?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(subject + "\n" + url);
}
async function copyText(url){
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(url); toast("Link copied"); return; }
  } catch (e) {}
  try {
    const t = document.createElement("textarea");
    t.value = url;
    document.body.appendChild(t);
    t.select();
    document.execCommand("copy");
    t.remove();
    toast("Link copied");
  } catch (e) { toast("Could not copy that link"); }
}
async function nativeShare(url, title, line){
  if (typeof navigator !== "undefined" && navigator.share) {
    try { await navigator.share({ title: title, text: line || title, url: url }); return; }
    catch (e) { if (e && e.name === "AbortError") return; }
  }
  await copyText(url);
}
function shareSheet(url, title, line){
  const old = document.getElementById("myLabShare");
  if (old) old.remove();
  const d = document.createElement("div");
  d.id = "myLabShare";
  d.className = "ptPop";
  d.innerHTML = '<div class="ptPopDim" data-sx></div><div class="ptPopBox" role="dialog" aria-modal="true" aria-label="Share my Toolkit">'
    + '<div class="ptPopTop"><b>Share my Toolkit</b><button type="button" class="ptPopX" data-sx aria-label="Close">✕</button></div>'
    + '<p class="plusH">' + esc(title) + "</p>" + (line ? '<p class="plusUse">' + esc(line) + "</p>" : "")
    + '<button type="button" class="gold tkSend" data-app>Share in FasciApp</button>'
    + '<div class="ptLink"><b>' + esc(url.replace(/^https:\/\//, "")) + '</b><button type="button" data-copy>Copy link</button></div>'
    + '<div class="ccChannels"><button type="button" data-wa>WhatsApp</button><button type="button" data-mail>Email</button><button type="button" class="gold" data-native>Share</button></div>'
    + '<div class="labQr"><canvas width="180" height="180" aria-label="QR code"></canvas></div></div>';
  document.body.appendChild(d);
  const cv = d.querySelector("canvas");
  if (cv && window.FA_QR) { try { FA_QR.draw(cv, url); } catch (e) {} }
  d.addEventListener("click", async e => {
    if (e.target.closest("[data-sx]")) { d.remove(); return; }
    if (e.target.closest("[data-app]")) {
      d.remove();
      if (window.faShareInApp) { window.faShareInApp({ title: title, line: line, url: url }); return; }
      const go = () => window.FA_INBOX && FA_INBOX.sendToolkit({ title: title, url: url });
      if (window.FA_INBOX) go();
      else if (typeof loadInbox === "function") loadInbox().then(go).catch(() => toast("Could not open messages"));
      else toast("Could not open messages");
      return;
    }
    if (e.target.closest("[data-copy]")) { await copyText(url); return; }
    if (e.target.closest("[data-wa]")) { window.open(whatsappLink(url, title), "_blank", "noopener"); return; }
    if (e.target.closest("[data-mail]")) { location.href = mailLink(url, title); return; }
    if (e.target.closest("[data-native]")) { await nativeShare(url, title, line); }
  });
}
async function practitionerSlug(){
  try {
    if (window.DB && DB.mine) {
      const p = await DB.mine();
      if (p && p.slug) return p.slug;
    }
  } catch (e) {}
  return "";
}
async function shareToolkit(){
  let rows = [];
  try { rows = await mine(); } catch (e) { rows = []; }
  if (!rows.some(r => r.visible_to_clients)) { toast(HINT); return; }
  const slug = await practitionerSlug();
  if (!slug) { toast("Publish your listing first"); return; }
  shareSheet(toolkitUrl(slug), "My Toolkit", "Videos, courses and links");
}
async function shareResource(row){
  if (!row || !row.visible_to_clients) { toast("Switch this item on to share it."); return; }
  const slug = await practitionerSlug();
  if (!slug) { toast("Publish your listing first"); return; }
  shareSheet(resourceUrl(slug, row.id), row.title, row.description || "");
}

async function openEditor(){
  if (typeof document === "undefined") return;
  const act = await actor();
  if (!act.on) {
    shell(top("My Toolkit") + '<p class="plusUse">My Toolkit is part of your practitioner profile. Sign in to add videos, courses and links.</p><button type="button" class="gold" id="myLabAuth">Create a free account</button>', "My Toolkit");
    const b = root.querySelector("#myLabAuth");
    if (b) b.onclick = () => { if (window.faAuthFor) faAuthFor(false, "lab"); };
    return;
  }
  let rows = [];
  try { rows = await mine(); } catch (e) { toast("Could not load My Toolkit"); return; }
  paintEditor(rows);
}
function paintEditor(rows){
  const body = groupRows(rows).map(g => {
    const items = g.rows.length ? g.rows.map(r => rowCard(r, true)).join("") : '<p class="plusFine">Nothing here yet.</p>';
    return '<h3 class="lsec">' + esc(g.title) + "</h3>" + items;
  }).join("");
  shell(top("My Toolkit") + '<button type="button" class="gold big1" id="myToolkitShare">Share my Toolkit</button><p class="plusUse">What you mark “Visible to clients” appears on your public Toolkit page.</p><button type="button" class="gold" id="myLabAdd">+ Add resource</button>' + body, "My Toolkit");
  const share = root.querySelector("#myToolkitShare");
  if (share) share.onclick = () => shareToolkit();
  const add = root.querySelector("#myLabAdd");
  if (add) add.onclick = () => openForm(null, rows);
  root.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => openForm(rows.find(r => r.id === b.getAttribute("data-edit")), rows));
  root.querySelectorAll("[data-del]").forEach(b => b.onclick = () => removeRow(b.getAttribute("data-del")));
  root.querySelectorAll("[data-vis]").forEach(b => b.onchange = () => setVisible(b.getAttribute("data-vis"), b.checked));
  root.querySelectorAll("[data-share-edit]").forEach(b => b.onclick = () => shareResource(rows.find(r => r.id === b.getAttribute("data-share-edit"))));
}
function formHtml(row){
  const kind = row && row.kind || "youtube";
  const opt = (id, label) => '<option value="' + id + '"' + (kind === id ? " selected" : "") + ">" + label + "</option>";
  return top(row ? "Edit resource" : "Add resource")
    + '<label class="plusNote">Type<select id="mlKind">' + opt("youtube", "YouTube video") + opt("course", "Course or training") + opt("link", "Other link") + "</select></label>"
    + '<label class="plusNote">Link<input id="mlUrl" inputmode="url" placeholder="https://" value="' + esc(row && row.url || "") + '"></label>'
    + '<p class="plusFine" id="mlFetch">A YouTube link fills in the title and thumbnail.</p>'
    + '<label class="plusNote">Title<input id="mlTitle" maxlength="140" value="' + esc(row && row.title || "") + '"></label>'
    + '<label class="plusNote">Short description<textarea id="mlDesc" maxlength="280" rows="3">' + esc(row && row.description || "") + "</textarea></label>"
    + '<label class="myLabVis"><input type="checkbox" id="mlVis"' + (row && row.visible_to_clients ? " checked" : "") + "> Visible to clients</label>"
    + (row && httpUrl(row.thumb) ? '<img class="myLabThumb lg" id="mlThumb" alt="" src="' + esc(httpUrl(row.thumb)) + '">' : '<img class="myLabThumb lg" id="mlThumb" alt="" hidden>')
    + '<button type="button" class="gold" id="mlSave">Save</button>';
}
function openForm(row, rows){
  shell(formHtml(row), row ? "Edit resource" : "Add resource");
  let thumb = row && row.thumb || "";
  const url = root.querySelector("#mlUrl");
  const title = root.querySelector("#mlTitle");
  const kind = root.querySelector("#mlKind");
  const preview = root.querySelector("#mlThumb");
  async function pull(){
    if (!kind || kind.value !== "youtube") return;
    const meta = await youtubeMeta(url.value);
    if (!meta || !root) return;
    if (meta.title && title && !title.value.trim()) title.value = meta.title;
    if (meta.thumb) {
      thumb = meta.thumb;
      if (preview) { preview.src = meta.thumb; preview.hidden = false; }
    }
  }
  if (url) url.addEventListener("change", pull);
  const save = root.querySelector("#mlSave");
  if (save) save.onclick = async () => {
    const clean = httpUrl(url.value);
    const name = title.value.trim().slice(0, 140);
    if (!kindOf(kind.value) || !clean || !name) { toast("Add a type, an https link, and a title"); return; }
    if (kind.value === "youtube" && !thumb) {
      const meta = await youtubeMeta(clean);
      if (meta) { if (!title.value.trim() && meta.title) title.value = meta.title; thumb = meta.thumb || thumb; }
    }
    const payload = {
      kind: kind.value,
      url: clean,
      title: title.value.trim().slice(0, 140),
      description: root.querySelector("#mlDesc").value.trim().slice(0, 280),
      thumb: httpUrl(thumb) || null,
      visible_to_clients: !!root.querySelector("#mlVis").checked,
      updated_at: new Date().toISOString()
    };
    const act = await actor();
    if (!act.client || !act.id) { toast("Sign in to save"); return; }
    let r;
    if (row) r = await act.client.from("practitioner_lab_resources").update(payload).eq("id", row.id).eq("user_id", act.id);
    else {
      const same = (rows || []).filter(x => x.kind === payload.kind);
      const order = same.reduce((n, x) => Math.max(n, Number(x.sort_order) || 0), 0) + 1;
      r = await act.client.from("practitioner_lab_resources").insert({ ...payload, user_id: act.id, sort_order: order });
    }
    if (r.error) { toast("Could not save that resource"); return; }
    toast("Saved");
    openEditor();
  };
}
async function setVisible(id, on){
  const act = await actor();
  if (!act.client || !act.id) return;
  const r = await act.client.from("practitioner_lab_resources").update({ visible_to_clients: !!on, updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", act.id);
  if (r.error) toast("Could not update that");
}
async function removeRow(id){
  if (typeof confirm === "function" && !confirm("Delete this resource?")) return;
  const act = await actor();
  if (!act.client || !act.id) return;
  const r = await act.client.from("practitioner_lab_resources").delete().eq("id", id).eq("user_id", act.id);
  if (r.error) { toast("Could not delete that"); return; }
  openEditor();
}
async function loadPerson(key){
  const id = String(key || "").trim();
  const asUuid = UUID_RE.test(id);
  if (!asUuid && window.DB && DB.bySlug) {
    try { const p = await DB.bySlug(id.toLowerCase()); if (p) return p; } catch (e) {}
  }
  const client = sb();
  if (!client) return null;
  const cols = "id,user_id,name,practice_name,city,country,photo,slug,consent,whatsapp";
  let q = client.from("practitioners").select(cols).eq("consent", true).eq("admin_hidden", false);
  q = asUuid ? q.eq("id", id) : q.eq("slug", id.toLowerCase());
  const r = await q.maybeSingle();
  return r.data || null;
}
function personTitle(p){ return String((p && (p.practice_name || p.name)) || "Practitioner"); }
function personPlace(p){ return [p && p.city, p && p.country].filter(Boolean).join(", "); }

async function openPublic(key, focusId){
  if (typeof document === "undefined") return;
  const person = await loadPerson(key);
  if (!person || person.consent === false) {
    shell(top("My Toolkit") + '<p class="plusUse">That Toolkit page isn’t available.</p>', "My Toolkit");
    return;
  }
  const rows = await visibleRows(person.user_id);
  const photo = person.photo ? (String(person.photo).indexOf("http") === 0 ? person.photo : person.photo) : "";
  const head = '<header class="myLabHead">'
    + (photo ? '<img src="' + esc(photo) + '" alt="">' : '<span class="myLabAv">' + esc(String(person.name || "?").trim().slice(0, 1).toUpperCase()) + "</span>")
    + '<div><b>' + esc(personTitle(person)) + "</b><small>" + esc(personPlace(person)) + "</small></div>"
    + '<button type="button" class="gold" id="myLabContact">Contact</button>'
    + '<button type="button" class="outline" id="myLabShare">Share my Toolkit</button></header>';
  const body = rows.length ? groupRows(rows).filter(g => g.rows.length).map(g => '<h3 class="lsec">' + esc(g.title) + "</h3>" + g.rows.map(r => rowCard(r, false, person)).join("")).join("") : '<p class="plusUse">Nothing shared here yet.</p>';
  const pageTitle = personTitle(person) + "'s Toolkit";
  shell(top(pageTitle) + head + body, pageTitle);
  const contact = root.querySelector("#myLabContact");
  if (contact) contact.onclick = () => {
    const slug = person.slug;
    close();
    if (slug && window.faOpenSlug) faOpenSlug(slug);
    else if (window.faOpenPract) faOpenPract(person.id);
  };
  const share = root.querySelector("#myLabShare");
  if (share) share.onclick = () => {
    if (!rows.length) { toast(HINT); return; }
    shareSheet(toolkitUrl(person.slug), personTitle(person) + "'s Toolkit", "Videos, courses and links");
  };
  root.querySelectorAll("[data-share-res]").forEach(b => b.onclick = () => {
    const row = rows.find(r => r.id === b.getAttribute("data-share-res"));
    if (row) shareSheet(resourceUrl(person.slug, row.id), row.title, row.description || "");
  });
  if (focusId) {
    const el = root.querySelector("#labres-" + CSS.escape(focusId));
    if (el) { el.classList.add("myLabHit"); el.scrollIntoView({ block: "center" }); }
  }
}

return { GROUPS, HINT, httpUrl, kindOf, iconKind, thumbHtml, toolkitPath, toolkitUrl, labPath: toolkitPath, labUrl: toolkitUrl, resourceUrl, whatsappLink, mailLink, listingTile, youtubeMeta, openEditor, openPublic, mountListing, visibleCount, shareToolkit };
});
