/* My Favourites. One list for every signed-in person.
   Rows live in public.user_favourites when that table is available.
   Until the migration is applied, the same list stays in localStorage
   for that account and the sheet says so. */
(function(root, factory){
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.FA_KEEP = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function(){
const LS = "faKeep:v1:";
const KINDS = { lab: 1, section: 1, mood: 1, journey: 1, gift: 1, toolkit: 1, web: 1, quote: 1, journal: 1 };
const PRESET = {
  journey: { kind: "journey", ref: "journey", title: "21-day Breath Journey", line: "21 gentle days", url: "https://fasciapp.app/lab/journey", source: "FasciApp Lab" },
  journal: { kind: "journal", ref: "journal", title: "Daily Journal", line: "A private check-in. This link opens the journal and does not include anyone’s entries.", url: "https://fasciapp.app/lab/journal", source: "FasciApp Lab" },
  quote: { kind: "quote", ref: "quote", title: "Quote of the week", line: "Fascia Lab", url: "https://fasciapp.app/lab/quote", source: "FasciApp Lab" },
  mood: { kind: "mood", ref: "mood", title: "Mood Shift", line: "How do you feel right now?", url: "https://fasciapp.app/lab/mood", source: "FasciApp Lab" }
};
const HEART = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
const SHARE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="12" r="2.2"/><circle cx="17" cy="6.5" r="2.2"/><circle cx="17" cy="17.5" r="2.2"/><path d="M8.1 11.1 14.8 7.7M8.1 12.9l6.7 3.4"/></svg>';
const ICONS = { lab: "✦", section: "✦", mood: "♡", journey: "☾", gift: "≋", toolkit: "▣", web: "↗", quote: "“", journal: "✎" };
const CLUSTERS = [
  { id: "gifts", title: "Breathe Now", line: "Twelve short breaths, all free", icon: "≋", url: "https://fasciapp.app/lab/breathing/gifts" },
  { id: "mood", title: "Mood Shift", line: "A gentle sheet for how you feel right now", icon: "♡", url: "https://fasciapp.app/lab/mood" },
  { id: "breath", title: "Breathing practices", line: "Coherent breathing, a longer exhale, box and 4-7-8", icon: "〜", url: "https://fasciapp.app/lab/breathing" },
  { id: "journey", title: "21-day Breath Journey", line: "21 gentle days. Day 1 is free", icon: "☾", url: "https://fasciapp.app/lab/journey" },
  { id: "books", title: "E-books / Reading", line: "Guides and books in the Lab", icon: "✎", url: "https://fasciapp.app/lab/books" },
  { id: "listen", title: "Listen", line: "Meditations and podcasts", icon: "♪", url: "https://fasciapp.app/lab/listen" },
  { id: "watch", title: "Watch", line: "Videos", icon: "▶", url: "https://fasciapp.app/lab/watch" },
  { id: "courses", title: "E-courses", line: "Online courses, at your own pace", icon: "✿", url: "https://fasciapp.app/lab/courses" },
  { id: "live", title: "Free live sessions", line: "Free online sessions", icon: "◷", url: "https://fasciapp.app/lab/live" },
  { id: "blog", title: "Blog", line: "Articles on body, breath and healing", icon: "✐", url: "https://fasciapp.app/lab/books/blog" },
  { id: "quote", title: "Quote of the week", line: "One line, a new one each Monday", icon: "“", url: "https://fasciapp.app/lab/quote" }
];
const GROUP_TITLE = { web: "Web links", toolkit: "From practitioners", journal: "Daily Journal", saved: "Saved" };

let remote = true;
let localMode = false;
const cache = new Set();
let rootEl = null;
let picked = null;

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
function isMissing(error){
  const msg = String((error && (error.message || error.details || error.code)) || error || "").toLowerCase();
  return /user_favourites|schema cache|could not find the table|does not exist|pgrst205|42p01/.test(msg);
}
function preset(id, extra){
  return Object.assign({}, PRESET[id] || {}, extra || {});
}
function keyOf(row){ return String(row && row.kind || "") + "\n" + String(row && row.ref || ""); }
function titleKey(title){
  const s = String(title || "").replace(/\s+/g, " ").trim();
  const rest = s.replace(/^[^\p{L}]+/u, "");
  return rest || s;
}
function byTitle(a, b){
  const opt = { sensitivity: "base", numeric: true };
  const c = titleKey(a && a.title).localeCompare(titleKey(b && b.title), undefined, opt);
  if (c) return c;
  return String((a && a.title) || "").localeCompare(String((b && b.title) || ""), undefined, opt);
}
function sorted(rows){ return (rows || []).slice().sort(byTitle); }
function clusterRow(c){
  return normalize({ kind: "section", ref: c.id, title: c.title, line: c.line, url: c.url, source: "FasciApp Lab" });
}
function clusters(){ return sorted(CLUSTERS.map(clusterRow).filter(Boolean)); }
function clusterOf(row){
  row = row || {};
  const kind = row.kind;
  const ref = String(row.ref || "");
  const title = String(row.title || "");
  const url = String(row.url || "");
  if (kind === "web") return "web";
  if (kind === "toolkit") return "toolkit";
  if (kind === "journal") return "journal";
  if (kind === "quote" || ref === "quote") return "quote";
  if (kind === "mood" || ref === "mood" || ref.indexOf("mood/") === 0) return "mood";
  if (kind === "journey" || ref === "journey" || /^day-\d+$/.test(ref)) return "journey";
  if (kind === "gift" || ref === "gifts" || ref.indexOf("breathing/gifts") === 0) return "gifts";
  if (ref === "blog" || ref === "books/blog" || /\/blog(?:$|\?)/.test(url)) return "blog";
  if (kind === "section" && ref === "breathing") return /gift|breathe now/i.test(title) ? "gifts" : "breath";
  if (ref === "breath" || ref === "breathing" || ref.indexOf("breathing/") === 0) return "breath";
  const head = ref.split("/")[0];
  if (head === "books" || ref === "books") return "books";
  if (head === "listen" || ref === "listen") return "listen";
  if (head === "watch" || ref === "watch") return "watch";
  if (head === "courses" || ref === "courses") return "courses";
  if (head === "live" || ref === "live") return "live";
  if (kind === "section" && CLUSTERS.some(c => c.id === ref)) return ref;
  return "saved";
}
function groupTitle(id){
  if (GROUP_TITLE[id]) return GROUP_TITLE[id];
  const c = CLUSTERS.find(x => x.id === id);
  return c ? c.title : "Saved";
}
function groupsOf(rows){
  const map = {};
  (rows || []).forEach((row, i) => {
    const id = clusterOf(row);
    if (!map[id]) map[id] = { id, title: groupTitle(id), items: [] };
    map[id].items.push({ row, i });
  });
  return Object.keys(map).map(id => {
    const g = map[id];
    g.items.sort((a, b) => byTitle(a.row, b.row));
    return g;
  }).sort(byTitle);
}
function normalize(item){
  item = item || {};
  const kind = String(item.kind || "").toLowerCase();
  if (!KINDS[kind]) return null;
  const url = httpUrl(item.url) || "";
  let ref = String(item.ref || "").trim().slice(0, 200);
  if (kind === "web") ref = url;
  if (!ref) return null;
  let title = String(item.title || "").trim().replace(/\s+/g, " ").slice(0, 160);
  if (!title && kind === "web") {
    try { title = new URL(url).hostname.replace(/^www\./, ""); } catch (e) { title = "Link"; }
  }
  if (!title) return null;
  let source = String(item.source || "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (kind === "web") source = "web";
  if (!source) source = "FasciApp Lab";
  if (kind === "toolkit" && source.indexOf("from ") !== 0) source = "from " + source;
  return {
    kind, ref, title,
    line: String(item.line || "").trim().replace(/\s+/g, " ").slice(0, 180),
    url, source
  };
}
function webItem(url, title){
  const clean = httpUrl(url);
  if (!clean) return null;
  return normalize({ kind: "web", ref: clean, title: title || "", url: clean, source: "web" });
}
function toast(msg){ if (typeof window !== "undefined" && window.showToast) window.showToast(msg); }
function remember(row){ if (row) cache.add(keyOf(row)); }
function forget(row){ if (row) cache.delete(keyOf(row)); }
function has(row){ const n = normalize(row); return !!(n && cache.has(keyOf(n))); }

function attrs(row){
  return ' data-keep-kind="' + esc(row.kind) + '" data-keep-ref="' + esc(row.ref) + '" data-keep-title="' + esc(row.title) + '" data-keep-line="' + esc(row.line || "") + '" data-keep-url="' + esc(row.url || "") + '" data-keep-source="' + esc(row.source) + '"';
}
function heart(item){
  const row = normalize(item);
  if (!row) return "";
  const on = cache.has(keyOf(row));
  return '<span role="button" tabindex="0" class="lheart' + (on ? " on" : "") + '" data-keep="1" aria-pressed="' + (on ? "true" : "false") + '" aria-label="Save to My Favourites"' + attrs(row) + ">" + HEART + "</span>";
}
function shareHtml(item){
  const row = normalize(item);
  if (!row) return "";
  if (item && item.shareKey && typeof window !== "undefined" && window.FA_LAB) return window.FA_LAB.shareBtn(item.shareKey, "Share " + row.title);
  return '<span role="button" tabindex="0" class="lshare" data-keep-share aria-label="Share ' + esc(row.title) + '"' + attrs(row) + ">" + SHARE + "</span>";
}
function marks(item, mode){
  const inner = shareHtml(item) + heart(item);
  if (!inner) return "";
  if (mode === "inline") return inner;
  return '<span class="labMarks">' + inner + "</span>";
}
function readEl(el){
  if (!el) return null;
  return normalize({
    kind: el.getAttribute("data-keep-kind"),
    ref: el.getAttribute("data-keep-ref"),
    title: el.getAttribute("data-keep-title"),
    line: el.getAttribute("data-keep-line"),
    url: el.getAttribute("data-keep-url"),
    source: el.getAttribute("data-keep-source")
  });
}
function modelOf(row){
  const link = row.url || "";
  return { title: row.title, line: row.line || row.source, url: link, label: link.replace(/^https:\/\//, ""), cover: "" };
}

function storage(){ try { return window.localStorage; } catch (e) { return null; } }
function readLocal(uid){
  const box = storage();
  if (!box || !uid) return [];
  try {
    const rows = JSON.parse(box.getItem(LS + uid) || "[]");
    return Array.isArray(rows) ? rows.map(normalize).filter(Boolean) : [];
  } catch (e) { return []; }
}
function writeLocal(uid, rows){
  const box = storage();
  if (!box || !uid) return;
  try { box.setItem(LS + uid, JSON.stringify((rows || []).slice(0, 200))); } catch (e) {}
}
async function actor(){
  const client = (typeof window !== "undefined" && window.faSb) || null;
  let session = null;
  try {
    if (client && window.faProfileSession) session = await window.faProfileSession(client);
  } catch (e) { session = null; }
  if (!(session && session.user_id) && typeof window !== "undefined" && window.DB && window.DB.session) {
    try { session = await window.DB.session(); } catch (e) { session = null; }
  }
  const id = (session && session.user_id) || "";
  if (id && window.faAdopt) window.faAdopt(session);
  const on = !!id || !!(typeof window !== "undefined" && window.faSignedIn && window.faSignedIn());
  return { client, id, on };
}
function fillCache(rows){
  cache.clear();
  (rows || []).forEach(remember);
  paint();
}
async function list(){
  const act = await actor();
  if (!act.id) return [];
  const local = readLocal(act.id);
  if (remote && act.client) {
    const r = await act.client.from("user_favourites").select("id,kind,ref,title,source,url,created_at").eq("user_id", act.id).order("created_at", { ascending: false });
    if (!r.error) {
      localMode = false;
      const rows = (r.data || []).map(normalize).filter(Boolean);
      const have = new Set(rows.map(keyOf));
      const extra = local.filter(x => !have.has(keyOf(x)));
      for (let i = 0; i < extra.length; i++) await insert(extra[i], true);
      if (extra.length) {
        const again = await act.client.from("user_favourites").select("id,kind,ref,title,source,url,created_at").eq("user_id", act.id).order("created_at", { ascending: false });
        if (!again.error) {
          writeLocal(act.id, []);
          const done = sorted((again.data || []).map(normalize).filter(Boolean));
          fillCache(done);
          return done;
        }
      } else if (local.length) writeLocal(act.id, []);
      const saved = sorted(rows);
      fillCache(saved);
      return saved;
    }
    if (!isMissing(r.error)) { const saved = sorted(local); fillCache(saved); return saved; }
    remote = false;
  }
  localMode = true;
  const saved = sorted(local);
  fillCache(saved);
  return saved;
}
async function insert(row, quiet){
  const act = await actor();
  if (!act.id) return false;
  if (remote && act.client) {
    const r = await act.client.from("user_favourites").insert({
      user_id: act.id, kind: row.kind, ref: row.ref, title: row.title, source: row.source, url: row.url || ""
    }).select("id");
    if (!r.error) { remember(row); return true; }
    if (/duplicate|unique/i.test((r.error && r.error.message) || "")) { remember(row); return true; }
    if (!isMissing(r.error)) { if (!quiet) toast("Could not save that"); return false; }
    remote = false;
  }
  localMode = true;
  const all = readLocal(act.id).filter(x => keyOf(x) !== keyOf(row));
  all.unshift(row);
  writeLocal(act.id, all);
  remember(row);
  return true;
}
async function removeRow(row){
  const act = await actor();
  if (!act.id) return false;
  if (remote && act.client) {
    const r = await act.client.from("user_favourites").delete().eq("user_id", act.id).eq("kind", row.kind).eq("ref", row.ref);
    if (!r.error) { forget(row); return true; }
    if (!isMissing(r.error)) { toast("Could not remove that"); return false; }
    remote = false;
  }
  localMode = true;
  writeLocal(act.id, readLocal(act.id).filter(x => keyOf(x) !== keyOf(row)));
  forget(row);
  return true;
}
function paint(){
  if (typeof document === "undefined") return;
  document.querySelectorAll("[data-keep]").forEach(el => {
    const row = readEl(el);
    const on = !!(row && cache.has(keyOf(row)));
    el.classList.toggle("on", on);
    el.setAttribute("aria-pressed", on ? "true" : "false");
  });
}
async function warm(){
  try { await list(); } catch (e) {}
}
async function promptSignIn(row){
  try { sessionStorage.setItem("faKeepDraft", JSON.stringify(row)); } catch (e) {}
  toast("Sign in to save to your Favourites");
  if (window.faAuthFor) window.faAuthFor(true, "lab");
  else if (window.show) window.show("auth");
}
async function save(item, el){
  const row = normalize(item);
  if (!row) { toast("Add a link starting with https://"); return false; }
  const act = await actor();
  if (!act.id) {
    if (act.on) { toast("Still connecting your account. Please try once more."); return false; }
    await promptSignIn(row);
    return false;
  }
  if (cache.has(keyOf(row))) {
    const ok = await removeRow(row);
    if (ok) { if (el) { el.classList.remove("on"); el.setAttribute("aria-pressed", "false"); } toast("Removed from your Favourites"); paint(); }
    return ok;
  }
  const ok = await insert(row);
  if (ok) { if (el) { el.classList.add("on"); el.setAttribute("aria-pressed", "true"); } toast("Saved to your Favourites"); paint(); }
  return ok;
}
async function afterAuth(){
  let raw = "";
  try { raw = sessionStorage.getItem("faKeepDraft") || ""; } catch (e) {}
  if (!raw) { warm(); return; }
  let row = null;
  try { row = normalize(JSON.parse(raw)); } catch (e) { row = null; }
  if (!row) return;
  const act = await actor();
  if (!act.id) return;
  const ok = await insert(row);
  if (!ok) return;
  try { sessionStorage.removeItem("faKeepDraft"); } catch (e) {}
  toast("Saved to your Favourites");
  paint();
}

function close(){ if (rootEl) { rootEl.remove(); rootEl = null; } picked = null; }
function shell(html, label){
  close();
  rootEl = document.createElement("div");
  rootEl.id = "favRoot";
  rootEl.className = "ptPop";
  rootEl.innerHTML = '<div class="ptPopDim" data-favx></div><div class="ptPopBox" role="dialog" aria-modal="true" aria-label="' + esc(label) + '">' + html + "</div>";
  document.body.appendChild(rootEl);
  rootEl.addEventListener("click", e => { if (e.target.closest("[data-favx]")) close(); });
  return rootEl;
}
function top(title){
  return '<div class="ptPopTop"><b>' + esc(title) + '</b><button type="button" class="ptPopX" data-favx aria-label="Close">✕</button></div>';
}
function choices(){ return clusters(); }
function showQuote(){
  if (window.show) window.show("learn");
  setTimeout(() => { const q = document.querySelector(".quoteCard"); if (q) q.scrollIntoView({ block: "center" }); }, 80);
}
function openSection(ref){
  ref = String(ref || "");
  if (ref === "mood") { if (window.FA_PLUS) window.FA_PLUS.openMood(""); return; }
  if (ref === "journey") { if (window.FA_PLUS) window.FA_PLUS.openJourney(); return; }
  if (ref === "quote") { showQuote(); return; }
  if (ref === "gifts" || ref === "breathing/gifts") { if (window.faLabArrive) window.faLabArrive("breathing", "gifts"); return; }
  if (ref === "breath" || ref === "breathing") {
    if (window.show) window.show("learn");
    setTimeout(() => { const tile = document.querySelector('[data-lt="breathing"]'); if (tile) tile.click(); }, 80);
    return;
  }
  if (ref === "blog" || ref === "books/blog") { if (window.faLabArrive) window.faLabArrive("books", "blog"); return; }
  const known = { books: "books", listen: "listen", watch: "watch", courses: "courses", live: "live" };
  const section = known[ref] || ref.split("/")[0];
  const slug = known[ref] ? "" : (ref.split("/")[1] || "");
  if (window.faLabArrive && section) window.faLabArrive(section, slug, { gift: ref.split("/")[2] || "" });
  else if (window.show) window.show("learn");
}
function openItem(row){
  close();
  if (!row) return;
  if (row.kind === "web" || row.kind === "toolkit") {
    if (row.url) window.open(row.url, "_blank", "noopener");
    return;
  }
  if (row.kind === "journal" && window.FA_JOURNAL) { window.FA_JOURNAL.open(); return; }
  if (row.kind === "mood" && window.FA_PLUS) { window.FA_PLUS.openMood(row.ref === "mood" ? "" : row.ref); return; }
  if (row.kind === "journey" && window.FA_PLUS) { window.FA_PLUS.openJourney(); return; }
  if (row.kind === "gift" && window.FA_GIFTS) {
    if (window.FA_GIFTS.pack && window.FA_GIFTS.pack(row.ref)) window.FA_GIFTS.openPack(row.ref);
    else window.FA_GIFTS.open(row.ref);
    return;
  }
  if (row.kind === "quote") { showQuote(); return; }
  if (row.kind === "section") { openSection(row.ref); return; }
  const parts = String(row.ref || "").split("/");
  if (window.faLabArrive) window.faLabArrive(parts[0], parts[1] || "", { gift: parts[2] || "" });
  else if (row.url) window.open(row.url, "_blank", "noopener");
}
async function open(){
  if (typeof document === "undefined") return;
  const act = await actor();
  if (!act.id) { await promptSignIn(preset("journal")); return; }
  let rows = [];
  try { rows = await list(); } catch (e) { rows = sorted(readLocal(act.id)); localMode = true; }
  const note = localMode ? '<p class="plusFine">Saved on this phone for now. They move to your account once the favourites table is live.</p>' : "";
  const cards = rows.length ? groupsOf(rows).map(g => '<details class="favGroup" open><summary>' + esc(g.title) + "</summary>" + g.items.map(({ row: r, i }) => {
    const icon = (CLUSTERS.find(c => c.id === r.ref) || {}).icon || ICONS[r.kind] || "✦";
    return '<article class="favRow"><span class="favIc" aria-hidden="true">' + esc(icon) + '</span><div class="myLabTx"><b>' + esc(r.title) + "</b><small>" + esc(r.source) + "</small></div><div class=\"myLabActs\"><button type=\"button\" data-open=\"" + i + "\">Open</button><button type=\"button\" data-remove=\"" + i + "\">Remove</button></div></article>";
  }).join("") + "</details>").join("") : '<p class="plusUse">Nothing saved yet. Add a link, or tap the heart on a Lab item.</p>';
  shell(top("My Favourites") + '<button type="button" class="gold" id="favAdd">+ Add a link</button>' + note + '<div class="favList">' + cards + "</div>", "My Favourites");
  const add = rootEl.querySelector("#favAdd");
  if (add) add.onclick = () => openAdd();
  rootEl.querySelectorAll("[data-open]").forEach(b => b.onclick = () => openItem(rows[Number(b.getAttribute("data-open"))]));
  rootEl.querySelectorAll("[data-remove]").forEach(b => b.onclick = async () => {
    const row = rows[Number(b.getAttribute("data-remove"))];
    if (!row) return;
    const ok = await removeRow(row);
    if (ok) { toast("Removed from your Favourites"); open(); }
  });
}
function openAdd(){
  if (typeof document === "undefined") return;
  const items = choices();
  const picks = items.map((r, i) => {
    const icon = (CLUSTERS.find(c => c.id === r.ref) || {}).icon || "✦";
    return '<button type="button" class="favCluster" data-pick="' + i + '"><span class="favIc" aria-hidden="true">' + esc(icon) + '</span><span><b>' + esc(r.title) + "</b><small>" + esc(r.line || r.source) + "</small></span></button>";
  }).join("");
  shell(top("Add a link") + '<label class="plusNote">Paste a web address<input id="favUrl" inputmode="url" placeholder="https://" autocomplete="off"></label><label class="plusNote">Title, if you want one<input id="favTitle" maxlength="160" autocomplete="off"></label><h3 class="lsec">Or pick from FasciApp</h3><div class="favPick">' + picks + '</div><button type="button" class="gold" id="favSaveLink">Add to Favourites</button>', "Add a link");
  rootEl.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => {
    picked = items[Number(b.getAttribute("data-pick"))] || null;
    rootEl.querySelectorAll("[data-pick]").forEach(x => x.classList.toggle("on", x === b));
  });
  const go = rootEl.querySelector("#favSaveLink");
  if (go) go.onclick = async () => {
    const typed = (rootEl.querySelector("#favUrl") || {}).value || "";
    const title = (rootEl.querySelector("#favTitle") || {}).value || "";
    const row = String(typed).trim() ? webItem(typed, title) : picked;
    if (!row) { toast(String(typed).trim() ? "Use a link starting with https://" : "Paste a link or pick a section"); return; }
    const ok = await save(row);
    if (ok) open();
  };
}

function shareItem(row){
  if (!row) return;
  if (window.faLabShare) window.faLabShare(modelOf(row));
}
function onClick(e){
  const heartEl = e.target.closest && e.target.closest("[data-keep]");
  const shareEl = e.target.closest && e.target.closest("[data-keep-share]");
  if (!heartEl && !shareEl) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  const row = readEl(heartEl || shareEl);
  if (heartEl) save(row, heartEl);
  else shareItem(row);
}
function onKey(e){
  const el = e.target.closest && e.target.closest(".lheart,[data-keep-share]");
  if (!el || (e.key !== "Enter" && e.key !== " ")) return;
  e.preventDefault();
  el.click();
}
function watch(){
  if (typeof document === "undefined" || !document.documentElement || typeof MutationObserver !== "function") return;
  let timer = 0;
  const mo = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => { timer = 0; paint(); }, 80);
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
}
if (typeof document !== "undefined") {
  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKey, true);
  const go = () => { watch(); warm(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go);
  else go();
}

return { httpUrl, isMissing, normalize, webItem, preset, heart, marks, has, keyOf, titleKey, byTitle, sorted, clusters, clusterOf, groupsOf, choices, save, list, open, openAdd, afterAuth, KINDS, CLUSTERS };
});
