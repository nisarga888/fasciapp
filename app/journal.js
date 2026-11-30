/* Daily Journal. One plain note per day (mood "journal"), edited in place.
   Older notes for that day stay stored and show inside the same card.
   Body weather is a separate mood "weather" row, one per day. */
(function(root, factory){
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.FA_JOURNAL = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function(){
const TAGS = {
  journal: "Journal",
  anxious: "Anxious",
  tired: "Tired",
  pain: "In pain",
  sleep: "Can’t sleep",
  tense: "Angry/tense",
  overwhelmed: "Overwhelmed",
  evening: "Evening wind-down"
};
const PROMPTS = [
  "What can rest here until tomorrow?",
  "What felt kind in the last day, even if it was small?",
  "Where did you notice your breath today?",
  "What would you like to set down before the day ends?",
  "One thing you do not have to solve tonight.",
  "What would a softer next hour look like?",
  "Name one thing your body asked for today."
];
const WEATHERS = [
  { id: "sunny", label: "Sunny", sub: "light", tint: "#E6C15A" },
  { id: "partly", label: "Partly cloudy", sub: "mixed", tint: "#E4D2A0" },
  { id: "foggy", label: "Foggy", sub: "heavy", tint: "#7DCEA0" },
  { id: "windy", label: "Windy", sub: "restless", tint: "#5FC9C3" },
  { id: "stormy", label: "Stormy", sub: "tense", tint: "#6C93E8" },
  { id: "frozen", label: "Frozen", sub: "stiff", tint: "#D5E4E6" }
];
const WEATHER_BY = {};
WEATHERS.forEach(w => { WEATHER_BY[w.id] = w; });
const WEIGHT = { sunny: 0, partly: 1, windy: 2, foggy: 3, frozen: 4, stormy: 5 };
const AREAS = {
  head: { label: "Head", front: [50, 14], back: [50, 14] },
  neck: { label: "Neck", front: [50, 25], back: [50, 25] },
  shoulder: { label: "Shoulder", front: [28, 33], front2: [72, 33], back: [28, 33], back2: [72, 33] },
  chest: { label: "Chest", front: [50, 41] },
  belly: { label: "Belly", front: [50, 53] },
  "upper-back": { label: "Upper back", back: [50, 41] },
  "lower-back": { label: "Lower back", back: [50, 53] },
  arm: { label: "Arm", front: [15, 46], front2: [85, 46], back: [15, 46], back2: [85, 46] },
  hip: { label: "Hip", front: [50, 64], back: [50, 64] },
  leg: { label: "Leg", front: [39, 80], front2: [61, 80], back: [39, 80], back2: [61, 80] }
};
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const INTENSITY = ["gentle", "noticeable", "strong"];
const DISCLAIMER = "A gentle pattern from your check-ins — not a diagnosis or medical advice.";

function localDay(date){
  const d = date || new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return d.getFullYear() + "-" + m + "-" + day;
}
function parseDay(day){
  const parts = String(day || "").split("-").map(Number);
  return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
}
function addDays(day, n){
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return localDay(d);
}
function promptFor(day){
  const dt = parseDay(day || localDay());
  const start = new Date(dt.getFullYear(), 0, 0);
  const n = Math.floor((dt - start) / 86400000);
  return PROMPTS[((n % PROMPTS.length) + PROMPTS.length) % PROMPTS.length];
}
function pretty(day){
  const dt = parseDay(day);
  try { return dt.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }); }
  catch (e) { return day; }
}
function esc(s){ return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function tagOf(mood){ return TAGS[mood] || "Note"; }
function noteDay(row){
  return (row && (row.day || String(row.created_at || "").slice(0, 10))) || "";
}
function normalize(entry){
  if (!entry || !WEATHER_BY[entry.w]) return null;
  const areas = [];
  const list = Array.isArray(entry.areas) ? entry.areas : [];
  list.forEach(id => { if (AREAS[id] && areas.indexOf(id) < 0) areas.push(id); });
  let intensity = Number(entry.intensity);
  if (!isFinite(intensity)) intensity = 1;
  intensity = Math.max(0, Math.min(2, Math.round(intensity)));
  const note = String(entry.note || "").replace(/\s+/g, " ").trim().slice(0, 140);
  return { w: entry.w, areas, intensity, note, day: entry.day || "" };
}
function parseWeather(body){
  let o = body;
  if (typeof body === "string") {
    try { o = JSON.parse(body); } catch (e) { return null; }
  }
  return normalize(o);
}
function encodeWeather(entry){
  const n = normalize(entry);
  if (!n) return "";
  return JSON.stringify({ w: n.w, areas: n.areas, intensity: n.intensity, note: n.note });
}
function weekDays(day){
  const wd = parseDay(day).getDay();
  const mondayOffset = wd === 0 ? -6 : 1 - wd;
  const start = addDays(day, mondayOffset);
  const out = [];
  for (let i = 0; i < 7; i++) out.push(addDays(start, i));
  return out;
}
function rangeLabel(days){
  const a = parseDay(days[0]);
  const b = parseDay(days[days.length - 1]);
  if (a.getMonth() === b.getMonth()) return a.getDate() + "–" + b.getDate() + " " + MONTHS_SHORT[a.getMonth()];
  return a.getDate() + " " + MONTHS_SHORT[a.getMonth()] + "–" + b.getDate() + " " + MONTHS_SHORT[b.getMonth()];
}
function monthGrid(year, monthIndex){
  const first = new Date(year, monthIndex, 1);
  const startPad = (first.getDay() + 6) % 7;
  const count = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startPad; i++) cells.push("");
  for (let d = 1; d <= count; d++) cells.push(localDay(new Date(year, monthIndex, d)));
  while (cells.length % 7) cells.push("");
  return cells;
}
function emptyThanks(){ return { line1: "", line2: "", line3: "", thoughts: "" }; }
function cleanGratitude(entry){
  const line = s => String(s || "").replace(/\s+/g, " ").trim().slice(0, 160);
  return { line1: line(entry && entry.line1), line2: line(entry && entry.line2), line3: line(entry && entry.line3), thoughts: String(entry && entry.thoughts || "").trim().slice(0, 2000) };
}
function filledGratitude(entry){
  const e = entry || emptyThanks();
  return !!(e.line1 || e.line2 || e.line3 || e.thoughts);
}
function gratitudeMonth(year, monthIndex){
  const first = new Date(year, monthIndex, 1);
  const pad = first.getDay();
  const count = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < pad; i++) cells.push("");
  for (let d = 1; d <= count; d++) cells.push(localDay(new Date(year, monthIndex, d)));
  while (cells.length % 7) cells.push("");
  return cells;
}
function streakCount(days, today){
  const has = {};
  (days || []).forEach(d => { if (d) has[d] = true; });
  let cursor = today;
  if (!has[cursor]) {
    const prev = addDays(today, -1);
    if (!has[prev]) return 0;
    cursor = prev;
  }
  let n = 0;
  while (has[cursor] && n < 400) {
    n += 1;
    cursor = addDays(cursor, -1);
  }
  return n;
}
function streakLabel(n){ return n === 1 ? "1-day streak" : n + "-day streak"; }
function topCount(keys){
  const m = {};
  keys.forEach(k => { if (k) m[k] = (m[k] || 0) + 1; });
  let best = null;
  Object.keys(m).forEach(k => { if (!best || m[k] > best.n) best = { k, n: m[k] }; });
  return best;
}
function practiceFor(area, weather){
  if (weather === "foggy" || weather === "frozen" || area === "belly") {
    return { id: "longer", title: "Longer exhale", hint: "A longer exhale can be a quiet place to land." };
  }
  if (weather === "windy") {
    return { id: "box", title: "Box breathing", hint: "An even box breath can give a restless moment a simple rhythm." };
  }
  return { id: "coherent", title: "Coherent breathing", hint: "A short coherent breath can be a soft way to arrive." };
}
function insightFor(entries){
  const softPractice = practiceFor("", "");
  const soft = {
    ready: false,
    lead: "A pattern can take a little time.",
    text: "A few more check-ins, and a gentle pattern can show up here. Nothing needs fixing today.",
    summary: "",
    practice: softPractice,
    disclaimer: DISCLAIMER
  };
  const list = (entries || []).map(e => {
    const n = normalize(e);
    return n ? { w: n.w, areas: n.areas, intensity: n.intensity, note: n.note, day: e.day || n.day } : null;
  }).filter(e => e && e.day);
  if (list.length < 4) return soft;
  const by = [[], [], [], [], [], [], []];
  list.forEach(e => by[parseDay(e.day).getDay()].push(e));
  let best = null;
  for (let i = 0; i < 7; i++) {
    if (by[i].length < 2) continue;
    const areaKeys = [];
    by[i].forEach(e => e.areas.forEach(a => areaKeys.push(a)));
    const area = topCount(areaKeys);
    const weather = topCount(by[i].map(e => e.w));
    const areaOk = area && area.n >= 2 ? area : null;
    const weatherOk = weather && weather.n >= 2 ? weather : null;
    if (!areaOk && !weatherOk) continue;
    const score = Math.max(areaOk ? areaOk.n : 0, weatherOk ? weatherOk.n : 0);
    if (!best || score > best.score || (score === best.score && by[i].length > best.count)) {
      best = { i, score, count: by[i].length, area: areaOk, weather: weatherOk };
    }
  }
  if (!best) return soft;
  const plural = WEEKDAYS[best.i] + "s";
  let lead = "";
  let focusArea = "";
  let focusWeather = "";
  if (best.area && (!best.weather || best.area.n >= best.weather.n)) {
    focusArea = best.area.k;
    lead = "On " + plural + ", your check-ins mention the " + AREAS[focusArea].label.toLowerCase() + " most often.";
  } else {
    focusWeather = best.weather.k;
    lead = "On " + plural + ", " + WEATHER_BY[focusWeather].label.toLowerCase() + " shows up most often.";
  }
  const practice = practiceFor(focusArea, focusWeather || (best.weather && best.weather.k) || "");
  const avgs = [];
  for (let i = 0; i < 7; i++) {
    if (!by[i].length) continue;
    const avg = by[i].reduce((sum, e) => sum + (WEIGHT[e.w] || 0), 0) / by[i].length;
    const wtop = topCount(by[i].map(e => e.w));
    avgs.push({ i, avg, weather: wtop.k });
  }
  let summary = "";
  if (avgs.length >= 2) {
    avgs.sort((a, b) => b.avg - a.avg);
    const heavy = avgs[0];
    const light = avgs[avgs.length - 1];
    if (heavy.i !== light.i && heavy.avg - light.avg >= 1) {
      summary = WEATHER_BY[heavy.weather].label + " " + WEEKDAYS[heavy.i] + "s have felt the heaviest. " + WEEKDAYS[light.i] + " felt the lightest.";
    }
  }
  return { ready: true, lead, text: practice.hint, summary, practice, disclaimer: DISCLAIMER };
}
function joinAnd(list){
  if (!list.length) return "";
  if (list.length === 1) return list[0];
  if (list.length === 2) return list[0] + " and " + list[1];
  return list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
}
function recallLine(entry){
  const n = normalize(entry);
  if (!n) return "";
  const place = joinAnd(n.areas.map(id => AREAS[id].label.toLowerCase()));
  const feel = WEATHER_BY[n.w].label + (place ? " · " + place : "") + ", " + INTENSITY[n.intensity] + ".";
  return feel;
}
function mergeDay(notes, day){
  const rows = (notes || []).filter(r => r && noteDay(r) === day && r.mood !== "weather" && String(r.body || "").trim());
  rows.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const latest = rows.find(r => r.mood === "journal") || null;
  const extras = rows.filter(r => r !== latest).slice().reverse();
  const merged = rows.slice().reverse();
  const line = r => ({ mood: r.mood, body: String(r.body).trim() });
  return { text: latest ? String(latest.body).trim() : "", extras: extras.map(line), merged: merged.map(line) };
}
function dayInsight(entry){
  const n = entry && entry.w ? normalize(entry) : null;
  if (!n) return null;
  const area = n.areas.indexOf("belly") >= 0 ? "belly" : ((n.areas && n.areas[0]) || "");
  const practice = practiceFor(area, n.w);
  return { line: recallLine(n) + (n.note ? " " + n.note : ""), practice };
}
function icon(id){
  const s = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
  if (id === "sunny") return '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="5" ' + s + '/><path d="M16 5v3M16 24v3M5 16h3M24 16h3M8 8l2 2M22 22l2 2M24 8l-2 2M10 22l-2 2" ' + s + "/></svg>";
  if (id === "partly") return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M12 11a4 4 0 0 1 7.5-2" ' + s + '/><path d="M11 8V6M8 10H6M9 14l-1.5 1.5" ' + s + '/><path d="M12 22h10a4 4 0 0 0 0-8 5 5 0 0 0-9.5 1.5A3.5 3.5 0 0 0 12 22z" ' + s + "/></svg>";
  if (id === "foggy") return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10 14h12a4 4 0 0 0 0-8 5 5 0 0 0-9.6 1.6A3.5 3.5 0 0 0 10 14z" ' + s + '/><path d="M8 18h16M8 22h12M10 26h10" ' + s + "/></svg>";
  if (id === "windy") return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 12h14a3 3 0 1 0-3-3M6 17h18a3 3 0 1 1-3 3M8 22h8" ' + s + "/></svg>";
  if (id === "stormy") return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10 16h12a4 4 0 0 0 .4-8 5 5 0 0 0-9.6 1.2A3.5 3.5 0 0 0 10 16z" ' + s + '/><path d="M17 16l-4 7h4l-2 6 7-9h-4l2-4z" ' + s + "/></svg>";
  return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 5v22M5 16h22M8.2 8.2l15.6 15.6M23.8 8.2L8.2 23.8" ' + s + "/></svg>";
}
function silhouette(side){
  const seam = side === "back" ? '<line x1="40" y1="42" x2="40" y2="108" stroke="#C99E67" stroke-width="1" stroke-dasharray="2 2.5" opacity=".85"/>' : "";
  return '<svg viewBox="0 0 80 160" aria-hidden="true"><g fill="#123f46" stroke="#2a7580" stroke-width="1.15" stroke-linejoin="round">'
    + '<ellipse cx="40" cy="22" rx="11" ry="13"/>'
    + '<path d="M34 33h12v9H34z" stroke="none"/>'
    + '<path d="M24 46c-8 4-12 14-12 26 0 8 3 14 8 15 2-8 4-18 8-24 2 2 4 3 6 3-2 8-4 16-4 24 8 4 16 4 20 0 0-8-2-16-4-24 2 0 4-1 6-3 4 6 6 16 8 24 5-1 8-7 8-15 0-12-4-22-12-26-4 8-10 12-16 12s-12-4-16-12z"/>'
    + '<path d="M30 104c-2 16-4 32-2 48 2 3 6 3 8 0 2-10 3-24 4-32 1 8 2 22 4 32 2 3 6 3 8 0 2-16 0-32-2-48-6 4-14 4-20 0z"/>'
    + "</g>" + seam + "</svg>";
}

async function actor(){
  const client = (typeof window !== "undefined" && window.faSb) || null;
  let session = null;
  try {
    session = (typeof window !== "undefined" && window.faProfileSession) ? await window.faProfileSession(client) : null;
  } catch (e) { session = null; }
  const id = (session && session.user_id) || "";
  if (id && typeof window !== "undefined" && window.faAdopt) window.faAdopt(session);
  return { client, id };
}

async function loadAll(){
  const byDay = {};
  const act = await actor();
  const notes = [];
  if (act.client && act.id) {
    try {
      const rows = await act.client.from("mood_notes").select("id,body,day,mood,created_at").eq("user_id", act.id).order("created_at", { ascending: false }).limit(200);
      if (!rows.error) {
        (rows.data || []).forEach(r => {
          const d = noteDay(r);
          if (!d || !r.body) return;
          if (r.mood === "weather") {
            const parsed = parseWeather(r.body);
            if (parsed) byDay[d] = parsed;
          } else notes.push({ id: r.id, mood: r.mood, body: r.body, day: d, created_at: r.created_at || "" });
        });
      }
    } catch (e) {}
  }
  return { byDay, notes, on: !!act.id };
}
async function save(day, body){
  body = String(body || "").trim().slice(0, 500);
  if (!body) return { ok: false, error: "Write a note first." };
  const act = await actor();
  if (!act.client || !act.id) return { ok: false, error: "Still connecting your account. Please try once more." };
  const found = await act.client.from("mood_notes").select("id,day,created_at").eq("user_id", act.id).eq("mood", "journal").order("created_at", { ascending: false }).limit(80);
  if (found.error) return { ok: false, error: found.error.message };
  const row = (found.data || []).find(r => noteDay(r) === day);
  if (row) {
    let r = await act.client.from("mood_notes").update({ body, day }).eq("id", row.id).eq("user_id", act.id);
    if (r.error && /duplicate|unique/i.test(r.error.message || "")) r = await act.client.from("mood_notes").update({ body }).eq("id", row.id).eq("user_id", act.id);
    return r.error ? { ok: false, error: r.error.message } : { ok: true, id: row.id };
  }
  let r = await act.client.from("mood_notes").insert({ user_id: act.id, mood: "journal", body, day }).select("id");
  if (r.error && /duplicate|unique/i.test(r.error.message || "")) {
    const again = await act.client.from("mood_notes").select("id").eq("user_id", act.id).eq("mood", "journal").eq("day", day).order("created_at", { ascending: false }).limit(1);
    const id = again.data && again.data[0] && again.data[0].id;
    if (id) {
      const u = await act.client.from("mood_notes").update({ body }).eq("id", id).eq("user_id", act.id);
      return u.error ? { ok: false, error: u.error.message } : { ok: true, id };
    }
  }
  const id = r.data && r.data[0] && r.data[0].id;
  return r.error ? { ok: false, error: r.error.message } : { ok: true, id: id || "" };
}
async function saveWeather(day, entry){
  const clean = normalize(entry);
  if (!clean) return { ok: false, error: "Choose the feeling that fits today." };
  const act = await actor();
  if (!act.client || !act.id) return { ok: false, error: "Still connecting your account. Please try once more." };
  const body = encodeWeather(clean);
  try {
    const existing = await act.client.from("mood_notes").select("id").eq("user_id", act.id).eq("mood", "weather").eq("day", day).order("created_at", { ascending: false }).limit(1);
    if (existing.error) return { ok: false, error: existing.error.message };
    const row = existing.data && existing.data[0];
    if (row) {
      const r = await act.client.from("mood_notes").update({ body }).eq("id", row.id).eq("user_id", act.id);
      return r.error ? { ok: false, error: r.error.message } : { ok: true };
    }
    let r = await act.client.from("mood_notes").insert({ user_id: act.id, mood: "weather", body, day });
    if (r.error && /duplicate|unique/i.test(r.error.message || "")) {
      const again = await act.client.from("mood_notes").select("id").eq("user_id", act.id).eq("mood", "weather").eq("day", day).order("created_at", { ascending: false }).limit(1);
      const id = again.data && again.data[0] && again.data[0].id;
      if (id) r = await act.client.from("mood_notes").update({ body }).eq("id", id).eq("user_id", act.id);
    }
    return r.error ? { ok: false, error: r.error.message } : { ok: true };
  } catch (e) {
    return { ok: false, error: "Try again." };
  }
}

const GKEY = "fa_gratitude_v1:";
function thanksMissing(error){
  const msg = String((error && (error.message || error.code || error.details)) || error || "");
  return /gratitude_entries|schema cache|does not exist|42P01|PGRST205|PGRST204/i.test(msg);
}
function thanksLocal(id){
  try { return JSON.parse(localStorage.getItem(GKEY + (id || "anon")) || "{}"); } catch (e) { return {}; }
}
function writeThanksLocal(id, day, entry){
  try {
    const map = thanksLocal(id);
    if (filledGratitude(entry)) map[day] = entry; else delete map[day];
    localStorage.setItem(GKEY + (id || "anon"), JSON.stringify(map));
  } catch (e) {}
}
async function loadThanks(){
  const act = await actor();
  const local = thanksLocal(act.id);
  if (!act.client || !act.id) return { map: local, on: false, missing: false };
  try {
    const rows = await act.client.from("gratitude_entries").select("day,line1,line2,line3,thoughts").eq("user_id", act.id).order("day", { ascending: false }).limit(400);
    if (rows.error) return { map: local, on: true, missing: thanksMissing(rows.error) };
    const map = {};
    (rows.data || []).forEach(r => {
      const day = String(r.day || "").slice(0, 10);
      const entry = cleanGratitude(r);
      if (day && filledGratitude(entry)) map[day] = entry;
    });
    return { map, on: true, missing: false };
  } catch (e) {
    return { map: local, on: true, missing: true };
  }
}
async function saveThanks(day, entry){
  const clean = cleanGratitude(entry);
  const act = await actor();
  writeThanksLocal(act.id, day, clean);
  if (!act.client || !act.id) return { ok: false, error: "account" };
  try {
    if (!filledGratitude(clean)) {
      const r = await act.client.from("gratitude_entries").delete().eq("user_id", act.id).eq("day", day);
      if (r.error) return thanksMissing(r.error) ? { ok: true, where: "phone" } : { ok: false };
      return { ok: true, where: "saved" };
    }
    const r = await act.client.from("gratitude_entries").upsert({
      user_id: act.id, day, line1: clean.line1, line2: clean.line2, line3: clean.line3, thoughts: clean.thoughts, updated_at: new Date().toISOString()
    }, { onConflict: "user_id,day" });
    if (r.error) return thanksMissing(r.error) ? { ok: true, where: "phone" } : { ok: false };
    return { ok: true, where: "saved" };
  } catch (e) {
    return { ok: true, where: "phone" };
  }
}
const GJ_CLOUD = '<svg class="gjCloud" viewBox="0 0 24 16" aria-hidden="true"><path d="M6.2 13.2h11.2a3.6 3.6 0 0 0 .3-7.2 4.6 4.6 0 0 0-8.8 1.1 3 3 0 0 0-2.7 6.1z"/></svg>';
function gjAccent(day){ return "a" + (parseDay(day).getDate() % 3); }
function shortWhen(day){
  const d = parseDay(day);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()] + " " + d.getDate() + " " + MONTHS_SHORT[d.getMonth()];
}
function thoughtPeek(text){
  const lines = String(text || "").split(/\n/).map(s => s.trim()).filter(Boolean);
  if (!lines.length) return "";
  return lines.slice(0, 3).join("\n");
}
function thanksHtml(state){
  const today = localDay();
  const cur = cleanGratitude((state.gmap && state.gmap[state.day]) || emptyThanks());
  const mode = state.gview || "write";
  const savedDays = Object.keys(state.gmap || {}).filter(d => filledGratitude(state.gmap[d]));
  const n = streakCount(savedDays, today);
  const pill = n > 0 ? '<span class="gjPill">' + n + "-day streak</span>" : "";
  const cells = gratitudeMonth(state.gy, state.gm);
  const now = parseDay(today);
  const atCap = state.gy > now.getFullYear() || (state.gy === now.getFullYear() && state.gm >= now.getMonth());
  const grid = cells.map(d => {
    if (!d) return '<span class="gjDay blank"></span>';
    const num = parseDay(d).getDate();
    const future = parseDay(d) > now;
    const gold = d === today ? " isToday" : "";
    const pick = d === state.day && mode === "preview" ? " isPick" : "";
    const has = filledGratitude(state.gmap[d]);
    const tint = has ? " has " + gjAccent(d) : "";
    const cloud = has ? GJ_CLOUD : "";
    if (future) return '<span class="gjDay soon"><b>' + num + "</b></span>";
    return '<button type="button" class="gjDay' + gold + pick + tint + '" data-gj-day="' + d + '"><b>' + num + "</b>" + cloud + "</button>";
  }).join("");
  const listed = cells.filter(d => d && filledGratitude(state.gmap[d])).sort().reverse();
  const list = listed.length ? '<div class="gjList">' + listed.map(d => {
    const entry = cleanGratitude(state.gmap[d]);
    const bits = [entry.line1, entry.line2, entry.line3].filter(Boolean).join(" · ");
    const thought = String(entry.thoughts || "").split("\n").map(s => s.trim()).filter(Boolean)[0] || "";
    const summary = [bits, thought].filter(Boolean).join(" — ");
    return '<button type="button" class="gjRow ' + gjAccent(d) + '" data-gj-day="' + d + '"><b>' + esc(shortWhen(d)) + "</b><small>" + esc(summary) + "</small></button>";
  }).join("") + "</div>" : "";
  const dow = ["S", "M", "T", "W", "T", "F", "S"].map(l => "<span>" + l + "</span>").join("");
  const month = '<div class="gjMonth"><button type="button" data-gj-month="-1" aria-label="Previous month">‹</button><b>' + esc(MONTHS[state.gm] + " " + state.gy) + '</b><button type="button" data-gj-month="1" aria-label="Next month"' + (atCap ? " disabled" : "") + ">›</button></div>"
    + '<div class="gjDow">' + dow + '</div><div class="gjGrid">' + grid + "</div>" + list;
  let body = "";
  if (mode === "write") {
    const lines = [1, 2, 3].map(i => {
      const key = "line" + i;
      return '<label class="gjCard g' + i + '"><span>' + i + '</span><input data-gj="' + key + '" maxlength="160" enterkeyhint="next" autocomplete="off" placeholder="Something small is enough" value="' + esc(cur[key]) + '"></label>';
    }).join("");
    body = '<button type="button" class="gjBack" data-gj-cal>Month</button>'
      + "<h2>Three things I'm grateful for.</h2>"
      + lines
      + '<label class="gjThoughts"><span>Daily thoughts / insights <small>Optional</small></span><textarea data-gj="thoughts" maxlength="2000" rows="4" placeholder="A few lines, if you want">' + esc(cur.thoughts) + "</textarea></label>"
      + '<button type="button" class="gjSave" data-gj-save>' + (state.on ? "Save today" : "Create a free account to save") + "</button>"
      + '<p class="gjSaved" id="gjMsg"></p>';
  } else {
    const entry = cleanGratitude(state.gmap[state.day] || emptyThanks());
    const bits = [1, 2, 3].filter(i => entry["line" + i]).map(i => "<p><b>" + i + "</b> " + esc(entry["line" + i]) + "</p>").join("");
    const peek = thoughtPeek(entry.thoughts);
    const card = mode === "preview" ? '<article class="gjPeek"><div class="gjPeekTop"><b>' + esc(pretty(state.day)) + '</b><button type="button" data-gj-shut aria-label="Close preview">✕</button></div>' + bits + (peek ? "<p>" + esc(peek) + "</p>" : "") + '<button type="button" class="gjSave" data-gj-edit>Edit</button></article>' : "";
    body = card + month + '<p class="gjSaved" id="gjMsg">' + esc(state.gnote || "") + "</p>";
  }
  return '<div class="ptPopDim" data-jx></div><div class="ptPopBox gjSheet" role="dialog" aria-modal="true" aria-label="Gratitude Journal">'
    + '<button type="button" class="ptPopX gjX" data-jx aria-label="Close">✕</button>'
    + '<div class="gjPage"><div class="gjTop"><p class="gjDate">' + esc(pretty(mode === "write" ? state.day : localDay())) + "</p>" + pill + "</div>"
    + body
    + '<button type="button" class="gjOld" data-gj-old>Body weather and earlier notes</button>'
    + "</div></div>";
}
function readThanks(root, state){
  if (!root.querySelector("[data-gj]")) return;
  const entry = emptyThanks();
  root.querySelectorAll("[data-gj]").forEach(el => {
    const key = el.getAttribute("data-gj");
    if (entry[key] !== undefined) entry[key] = el.value;
  });
  state.gmap[state.day] = cleanGratitude(entry);
}
async function onSaveThanks(state, root){
  if (state.preview) { const el = root.querySelector("#gjMsg"); if (el) el.textContent = "Preview only. Nothing is saved."; return; }
  readThanks(root, state);
  const entry = state.gmap[state.day];
  const say = text => { const el = root.querySelector("#gjMsg"); if (el) el.textContent = text || ""; };
  if (!filledGratitude(entry)) { say("Write one thing first."); return; }
  if (!state.on) { root.remove(); if (window.faAuthFor) window.faAuthFor(true, "lab"); return; }
  const btn = root.querySelector("[data-gj-save]");
  if (btn) btn.disabled = true;
  const res = await saveThanks(state.day, entry);
  if (btn) btn.disabled = false;
  if (!res.ok) { say("Could not save. Try again."); return; }
  state.gview = "month";
  state.gnote = res.where === "phone" ? "Saved on this phone" : "Saved";
  const saved = parseDay(state.day);
  state.gy = saved.getFullYear();
  state.gm = saved.getMonth();
  paint(root, state);
}
function entriesOf(byDay){
  return Object.keys(byDay).map(day => ({ day, w: byDay[day].w, areas: byDay[day].areas, intensity: byDay[day].intensity, note: byDay[day].note }));
}
function capture(root, state){
  const note = root.querySelector("#wxNote");
  const range = root.querySelector("#wxIntensity");
  const dayNote = root.querySelector("#dayNote");
  if (note) state.draft.note = note.value;
  if (range) state.draft.intensity = Number(range.value);
  if (dayNote) state.dayNote = dayNote.value;
}
function setMsg(root, text){
  const el = root.querySelector("#wxMsg");
  if (el) el.textContent = text || "";
}
function paintScale(root, n){
  root.querySelectorAll("[data-scale]").forEach(el => el.classList.toggle("on", Number(el.getAttribute("data-scale")) === n));
}

function stripHtml(days, byDay, today, draft){
  const letters = ["M", "T", "W", "T", "F", "S", "S"];
  return '<div class="wxStrip">' + days.map((d, i) => {
    const saved = byDay[d];
    const show = saved || (draft && d === today && draft.w ? draft : null);
    const meta = show && WEATHER_BY[show.w];
    const glyph = meta ? '<span class="wxMini" style="color:' + meta.tint + '">' + icon(show.w) + "</span>" : '<span class="wxMini"><i class="wxEmpty"></i></span>';
    return '<button type="button" class="wxDay' + (d === today ? " isToday" : "") + '" data-wx-week><b>' + letters[i] + "</b>" + glyph + "</button>";
  }).join("") + "</div>";
}
function spots(side, selected){
  return Object.keys(AREAS).map(id => {
    const area = AREAS[id];
    const pts = [];
    if (area[side]) pts.push(area[side]);
    if (area[side + "2"]) pts.push(area[side + "2"]);
    return pts.map((p, i) => {
      const on = selected.indexOf(id) >= 0;
      const extra = i > 0 ? ' tabindex="-1" aria-hidden="true"' : ' aria-label="' + esc(area.label) + '"';
      return '<button type="button" class="wxSpot' + (on ? " on" : "") + '" data-area="' + id + '" style="left:' + p[0] + "%;top:" + p[1] + '%" aria-pressed="' + (on ? "true" : "false") + '"' + extra + "></button>";
    }).join("");
  }).join("");
}
function figureHtml(side, selected){
  const label = side === "front" ? "Front" : "Back";
  return '<div class="wxFig"><div class="wxStage">' + silhouette(side) + spots(side, selected) + '</div><span class="wxFigLbl">' + label.toUpperCase() + "</span></div>";
}
function insightBit(entry){
  const info = dayInsight(entry);
  if (!info) return "";
  return '<p class="wxDayIn">' + esc(info.line) + ' <button type="button" class="wxInLink" data-wx-practice="' + esc(info.practice.id) + '">Open ' + esc(info.practice.title) + "</button></p>";
}
function todayNoteHtml(state){
  const pack = mergeDay(state.notes, state.day);
  const extras = pack.extras.map(r => '<p class="wxKept"><small>' + esc(tagOf(r.mood)) + "</small>" + esc(r.body) + "</p>").join("");
  const action = state.on ? "data-day-save" : "data-wx-auth";
  const label = state.on ? "Save today’s note" : "Create a free account to save";
  return '<h3 class="lsec">Today</h3><article class="card wxOne">'
    + '<label class="plusNote">A note for this day<textarea id="dayNote" maxlength="500" rows="3" placeholder="Leave a line about this day…">' + esc(state.dayNote || "") + "</textarea></label>"
    + '<button type="button" class="gold" ' + action + ">" + label + "</button>"
    + '<p class="ptPopErr" id="dayMsg"></p>'
    + extras
    + insightBit(state.byDay[state.day])
    + "</article>";
}
function pastHtml(state){
  const days = [];
  (state.notes || []).forEach(r => {
    const d = noteDay(r);
    if (d && d !== state.day && days.indexOf(d) < 0) days.push(d);
  });
  if (!days.length) return "";
  const blocks = days.map(d => {
    const pack = mergeDay(state.notes, d);
    const body = pack.merged.map(r => "<p><small>" + esc(tagOf(r.mood)) + "</small>" + esc(r.body) + "</p>").join("");
    return '<h3 class="lsec">' + esc(pretty(d)) + '</h3><article class="card wxOne">' + body + insightBit(state.byDay[d]) + "</article>";
  }).join("");
  return '<div id="journalPast" class="journalPast"><h3 class="lsec">Earlier notes</h3>' + blocks + "</div>";
}
function authLine(on){
  if (on) return "";
  return '<p class="plusFine">A free account keeps this check-in with you.</p><button type="button" class="ghost" data-wx-auth>Create a free account</button>';
}
function markup(state){
  if (state.view === "thanks") return thanksHtml(state);
  const n = streakCount(Object.keys(state.byDay), state.day);
  const back = state.view === "today" ? '<button type="button" class="gjHop" data-gj-back>Gratitude</button>' : '<button type="button" class="ptPopX wxBack" data-wx-back aria-label="Back">←</button>';
  const streak = n > 0 ? '<span class="wxStreak">' + esc(streakLabel(n)) + "</span>" : "";
  const title = state.view === "map" ? "Where do you feel it?" : state.view === "week" ? "This week" : state.view === "month" ? "This month" : "Daily Journal";
  const tools = (typeof window !== "undefined" && window.FA_KEEP) ? '<span class="sheetMarks">' + FA_KEEP.marks(FA_KEEP.preset("journal"), "inline") + "</span>" : "";
  return '<div class="ptPopDim" data-jx></div><div class="ptPopBox" role="dialog" aria-modal="true" aria-label="Daily Journal">'
    + '<div class="ptPopTop">' + back + "<b>" + esc(title) + "</b>" + streak + tools + '<button type="button" class="ptPopX" data-jx aria-label="Close">✕</button></div>'
    + viewHtml(state) + "</div>";
}
function viewHtml(state){
  if (state.view === "map") return mapHtml(state);
  if (state.view === "week") return weekHtml(state);
  if (state.view === "month") return monthHtml(state);
  return todayHtml(state);
}
function todayHtml(state){
  const d = parseDay(state.day);
  const eyebrow = "JOURNAL · " + WEEKDAYS[d.getDay()].toUpperCase() + " " + d.getDate() + " " + MONTHS[d.getMonth()].toUpperCase();
  const days = weekDays(state.day);
  const feelings = WEATHERS.map(w => {
    const on = state.draft.w === w.id;
    return '<button type="button" class="wxFeel" data-wx="' + w.id + '" aria-pressed="' + (on ? "true" : "false") + '"><span class="wxIc" style="color:' + w.tint + '">' + icon(w.id) + "</span><b>" + esc(w.label) + "</b><small>" + esc(w.sub) + "</small></button>";
  }).join("");
  return '<p class="plusEyebrow">' + esc(eyebrow) + "</p>"
    + '<h2 class="wxAsk">How’s your body weather today?</h2>'
    + '<p class="plusFine">A gentle check-in for how your body feels, in this moment.</p>'
    + '<div class="wxGrid">' + feelings + "</div>"
    + '<button type="button" class="gold" data-wx-continue>Continue to body map</button>'
    + '<p class="ptPopErr" id="wxMsg"></p>'
    + '<button type="button" class="wxWeekHead" data-wx-week><span>This week</span><span>' + esc(rangeLabel(days)) + "</span></button>"
    + stripHtml(days, state.byDay, state.day, state.draft)
    + authLine(state.on)
    + todayNoteHtml(state)
    + pastHtml(state);
}
function mapHtml(state){
  const weather = WEATHER_BY[state.draft.w];
  const chips = state.draft.areas.map(id => '<button type="button" class="wxChip" data-chip="' + id + '">' + esc(AREAS[id].label) + "</button>").join("");
  const intensity = Math.max(0, Math.min(2, Number(state.draft.intensity) || 0));
  const scale = INTENSITY.map((word, i) => '<span data-scale="' + i + '"' + (i === intensity ? ' class="on"' : "") + ">" + word.charAt(0).toUpperCase() + word.slice(1) + "</span>").join("");
  return '<div class="wxMapTop"><p class="plusFine">Tap the places that asked for your attention today.</p>'
    + (weather ? '<b class="wxNow">' + esc(weather.label) + "</b>" : "") + "</div>"
    + '<div class="wxFigs">' + figureHtml("front", state.draft.areas) + figureHtml("back", state.draft.areas) + "</div>"
    + '<div class="wxChips">' + chips + "</div>"
    + '<label class="wxSlide">How strong is the feeling?'
    + '<input id="wxIntensity" class="wxRange" type="range" min="0" max="2" step="1" value="' + intensity + '" aria-valuemin="0" aria-valuemax="2" aria-valuenow="' + intensity + '" aria-label="How strong is the feeling">'
    + '<span class="wxScale">' + scale + "</span></label>"
    + '<label class="plusNote">One line about your body today<input id="wxNote" maxlength="140" autocomplete="off" placeholder="A few words are enough" value="' + esc(state.draft.note || "") + '"></label>'
    + '<button type="button" class="gold" data-wx-save>Save today’s check-in</button>'
    + '<p class="ptPopErr" id="wxMsg"></p>'
    + authLine(state.on);
}
function weekHtml(state){
  const days = weekDays(state.day);
  const insight = insightFor(entriesOf(state.byDay));
  const summary = insight.summary ? '<p class="plusFine wxSummary">' + esc(insight.summary) + "</p>" : "";
  return '<p class="plusEyebrow">' + esc(rangeLabel(days) + " · a quiet look at your check-ins") + "</p>"
    + stripHtml(days, state.byDay, state.day, null)
    + '<article class="wxInsight"><p>' + esc(insight.lead) + "</p><p>" + esc(insight.text) + '</p><p class="plusFine">' + esc(insight.disclaimer) + "</p>"
    + '<button type="button" class="gold" data-wx-practice="' + esc(insight.practice.id) + '">Open ' + esc(insight.practice.title) + "</button></article>"
    + summary
    + '<button type="button" class="ghost" data-wx-open-month>See ' + esc(MONTHS[parseDay(state.day).getMonth()]) + "</button>";
}
function monthHtml(state){
  const cells = monthGrid(state.y, state.m);
  const today = parseDay(state.day);
  const atCap = state.y > today.getFullYear() || (state.y === today.getFullYear() && state.m >= today.getMonth());
  const grid = cells.map(d => {
    if (!d) return '<div class="wxCell"></div>';
    const entry = state.byDay[d];
    const dot = entry ? '<i class="wxDot" style="background:' + WEATHER_BY[entry.w].tint + '"></i>' : "";
    const num = parseDay(d).getDate();
    return '<div class="wxCell' + (d === state.day ? " isToday" : "") + '"><span>' + num + "</span>" + dot + "</div>";
  }).join("");
  const legend = WEATHERS.map(w => '<li><i class="wxDot" style="background:' + w.tint + '"></i>' + esc(w.label) + "</li>").join("");
  const entry = state.byDay[state.day];
  const head = WEEKDAYS[today.getDay()].toUpperCase() + " " + today.getDate() + " " + MONTHS[today.getMonth()].toUpperCase();
  const line = entry ? recallLine(Object.assign({ day: state.day }, entry)) : "No check-in for this day yet.";
  const quote = entry && entry.note ? '<p class="wxQuote">“' + esc(entry.note) + "”</p>" : "";
  return '<p class="plusFine">A month of body weather. Colours follow how you checked in, not a score.</p>'
    + '<div class="wxMonthNav"><button type="button" class="ptPopX" data-wx-month="-1" aria-label="Previous month">‹</button><b>' + esc(MONTHS[state.m] + " " + state.y) + '</b><button type="button" class="ptPopX"' + (atCap ? " disabled" : ' data-wx-month="1"') + ' aria-label="Next month">›</button></div>'
    + '<div class="wxDow"><span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span><span>SAT</span><span>SUN</span></div>'
    + '<div class="wxCal">' + grid + "</div>"
    + '<ul class="wxLegend">' + legend + "</ul>"
    + '<article class="wxRecall"><small>' + esc(head) + "</small><p>" + esc(line) + "</p>" + quote + "</article>";
}

function paint(root, state){
  const box = root.querySelector(".ptPopBox");
  const top = box ? box.scrollTop : 0;
  root.innerHTML = markup(state);
  const next = root.querySelector(".ptPopBox");
  if (next && top) next.scrollTop = top;
}
function onInput(e, state){
  if (e.target.id === "wxNote") state.draft.note = String(e.target.value || "").slice(0, 140);
  if (e.target.id === "dayNote") state.dayNote = String(e.target.value || "").slice(0, 500);
  if (e.target.id === "wxIntensity") {
    state.draft.intensity = Number(e.target.value);
    paintScale(e.currentTarget, state.draft.intensity);
    e.target.setAttribute("aria-valuenow", String(state.draft.intensity));
  }
}
function stashDrafts(state){
  try {
    if (state.draft && state.draft.w) sessionStorage.setItem("faWeatherDraft", JSON.stringify({ day: state.day, entry: state.draft }));
  } catch (e) {}
  try {
    if (String(state.dayNote || "").trim()) sessionStorage.setItem("faJournalDraft", JSON.stringify({ day: state.day, body: state.dayNote }));
  } catch (e) {}
}
async function onSaveDay(state, root){
  if (state.preview) { const msg = root.querySelector("#dayMsg"); if (msg) msg.textContent = "Preview only. Nothing is saved."; return; }
  capture(root, state);
  const body = String(state.dayNote || "").trim();
  const msg = root.querySelector("#dayMsg");
  const say = text => { if (msg) msg.textContent = text || ""; };
  if (!body) { say("Write a note first."); return; }
  if (!state.on) { stashDrafts(state); root.remove(); if (window.faAuthFor) window.faAuthFor(true, "lab"); return; }
  const btn = root.querySelector("[data-day-save]");
  if (btn) btn.disabled = true;
  say("Saving…");
  const res = await save(state.day, body);
  if (btn) btn.disabled = false;
  if (!res.ok) { say("Could not save. " + (res.error || "Try again.")); if (window.showToast) showToast("Could not save that note"); return; }
  state.dayNote = body;
  let touched = false;
  state.notes = state.notes.map(r => {
    if (res.id && r.id === res.id) { touched = true; return Object.assign({}, r, { body, day: state.day, mood: "journal" }); }
    return r;
  });
  if (!touched) state.notes.unshift({ id: res.id || "", mood: "journal", body, day: state.day, created_at: new Date().toISOString() });
  say("Saved");
  if (window.showToast) showToast("Saved");
}
async function onSave(state, root){
  if (state.preview) { setMsg(root, "Preview only. Nothing is saved."); return; }
  capture(root, state);
  const clean = normalize(state.draft);
  if (!clean) { setMsg(root, "Choose the feeling that fits today."); return; }
  state.draft = { w: clean.w, areas: clean.areas.slice(), intensity: clean.intensity, note: clean.note };
  if (!state.on) { stashDrafts(state); root.remove(); if (window.faAuthFor) window.faAuthFor(true, "lab"); return; }
  const btn = root.querySelector("[data-wx-save]");
  if (btn) btn.disabled = true;
  setMsg(root, "Saving…");
  const res = await saveWeather(state.day, state.draft);
  if (btn) btn.disabled = false;
  if (!res.ok) { setMsg(root, "Could not save. " + (res.error || "Try again.")); if (window.showToast) showToast("Could not save that check-in"); return; }
  state.byDay[state.day] = normalize(state.draft);
  setMsg(root, "Saved");
  if (window.showToast) showToast("Saved");
  const pill = root.querySelector(".wxStreak");
  const n = streakCount(Object.keys(state.byDay), state.day);
  if (n > 0 && !pill) {
    const title = root.querySelector(".ptPopTop b");
    if (title) title.insertAdjacentHTML("afterend", '<span class="wxStreak">' + esc(streakLabel(n)) + "</span>");
  } else if (pill && n > 0) pill.textContent = streakLabel(n);
}
function onClick(e, state){
  const root = e.currentTarget;
  if (e.target.closest("[data-jx]")) { root.remove(); return; }
  if (e.target.closest("[data-gj-save]")) { onSaveThanks(state, root); return; }
  if (e.target.closest("[data-gj-old]")) { readThanks(root, state); state.view = "today"; paint(root, state); return; }
  if (e.target.closest("[data-gj-back]")) { state.view = "thanks"; paint(root, state); return; }
  if (e.target.closest("[data-gj-cal]") || e.target.closest("[data-gj-shut]")) { readThanks(root, state); state.gview = "month"; state.gnote = ""; paint(root, state); return; }
  if (e.target.closest("[data-gj-edit]")) { state.gview = "write"; state.gnote = ""; paint(root, state); return; }
  const dayBtn = e.target.closest("[data-gj-day]");
  if (dayBtn) {
    readThanks(root, state);
    const picked = dayBtn.getAttribute("data-gj-day");
    state.day = picked;
    state.gnote = "";
    state.gview = picked !== localDay() && filledGratitude(state.gmap[picked]) ? "preview" : "write";
    paint(root, state);
    return;
  }
  const gjMonth = e.target.closest("[data-gj-month]");
  if (gjMonth && !gjMonth.disabled) {
    readThanks(root, state);
    const next = new Date(state.gy, state.gm + Number(gjMonth.getAttribute("data-gj-month")), 1);
    const today = parseDay(localDay());
    const cap = new Date(today.getFullYear(), today.getMonth(), 1);
    const floor = new Date(today.getFullYear(), today.getMonth() - 18, 1);
    if (next > cap || next < floor) return;
    state.gy = next.getFullYear();
    state.gm = next.getMonth();
    paint(root, state);
    return;
  }
  capture(root, state);
  const feel = e.target.closest("[data-wx]");
  if (feel) {
    state.draft.w = feel.getAttribute("data-wx");
    paint(root, state);
    return;
  }
  const area = e.target.closest("[data-area]");
  if (area) {
    const id = area.getAttribute("data-area");
    const i = state.draft.areas.indexOf(id);
    if (i >= 0) state.draft.areas.splice(i, 1);
    else state.draft.areas.push(id);
    paint(root, state);
    return;
  }
  const chip = e.target.closest("[data-chip]");
  if (chip) {
    state.draft.areas = state.draft.areas.filter(id => id !== chip.getAttribute("data-chip"));
    paint(root, state);
    return;
  }
  if (e.target.closest("[data-wx-continue]")) {
    if (!normalize(state.draft)) { setMsg(root, "Choose the feeling that fits today."); return; }
    state.view = "map";
    paint(root, state);
    return;
  }
  if (e.target.closest("[data-wx-back]")) {
    state.view = state.view === "month" ? "week" : "today";
    paint(root, state);
    return;
  }
  if (e.target.closest("[data-wx-week]")) {
    state.view = "week";
    paint(root, state);
    return;
  }
  if (e.target.closest("[data-wx-open-month]")) {
    const d = parseDay(state.day);
    state.y = d.getFullYear();
    state.m = d.getMonth();
    state.view = "month";
    paint(root, state);
    return;
  }
  const monthBtn = e.target.closest("[data-wx-month]");
  if (monthBtn) {
    const delta = Number(monthBtn.getAttribute("data-wx-month"));
    const next = new Date(state.y, state.m + delta, 1);
    const today = parseDay(state.day);
    const cap = new Date(today.getFullYear(), today.getMonth(), 1);
    const floor = new Date(today.getFullYear(), today.getMonth() - 18, 1);
    if (next > cap || next < floor) return;
    state.y = next.getFullYear();
    state.m = next.getMonth();
    paint(root, state);
    return;
  }
  if (e.target.closest("[data-wx-save]")) { onSave(state, root); return; }
  if (e.target.closest("[data-day-save]")) { onSaveDay(state, root); return; }
  const practice = e.target.closest("[data-wx-practice]");
  if (practice && window.FasciBreath && FasciBreath.openIntro) {
    const id = practice.getAttribute("data-wx-practice");
    root.remove();
    FasciBreath.openIntro(id);
    return;
  }
  if (e.target.closest("[data-wx-auth]")) {
    stashDrafts(state);
    root.remove();
    if (window.faAuthFor) window.faAuthFor(true, "lab");
  }
}
function previewPack(preview){
  const map = {};
  (preview.gratitude || []).forEach(r => {
    const day = String(r.day || "").slice(0, 10);
    const entry = cleanGratitude(r);
    if (day && filledGratitude(entry)) map[day] = entry;
  });
  const byDay = {};
  const notes = [];
  (preview.notes || []).forEach(r => {
    const d = String(r.day || String(r.created_at || "").slice(0, 10)).slice(0, 10);
    if (!d || !r.body) return;
    if (r.mood === "weather") {
      const parsed = parseWeather(r.body);
      if (parsed) byDay[d] = parsed;
    } else notes.push({ id: r.id || "", mood: r.mood || "journal", body: r.body, day: d, created_at: r.created_at || "" });
  });
  return { map, byDay, notes };
}
async function open(preview){
  if (typeof document === "undefined") return;
  const old = document.getElementById("journalRoot");
  if (old) old.remove();
  const day = localDay();
  const packed = preview ? previewPack(preview) : null;
  const data = packed ? { byDay: packed.byDay, notes: packed.notes, on: true } : await loadAll();
  const thanks = packed ? { map: packed.map } : await loadThanks();
  const todayEntry = data.byDay[day];
  const opened = parseDay(day);
  const state = {
    view: "thanks",
    day,
    draft: todayEntry ? { w: todayEntry.w, areas: todayEntry.areas.slice(), intensity: todayEntry.intensity, note: todayEntry.note } : { w: "", areas: [], intensity: 1, note: "" },
    byDay: data.byDay,
    notes: data.notes,
    dayNote: mergeDay(data.notes, day).text,
    on: data.on,
    y: opened.getFullYear(),
    m: opened.getMonth(),
    gmap: thanks.map || {},
    preview: !!preview,
    gview: filledGratitude((thanks.map || {})[day]) ? "month" : "write",
    gnote: "",
    gy: opened.getFullYear(),
    gm: opened.getMonth()
  };
  const root = document.createElement("div");
  root.id = "journalRoot";
  root.className = "ptPop wx";
  root.addEventListener("click", e => onClick(e, state));
  root.addEventListener("input", e => onInput(e, state));
  document.body.appendChild(root);
  paint(root, state);
}
async function afterAuth(){
  let raw = "";
  try { raw = sessionStorage.getItem("faJournalDraft") || ""; } catch (e) {}
  const act = await actor();
  if (raw && act.id) {
    try { sessionStorage.removeItem("faJournalDraft"); } catch (e) {}
    let d = null;
    try { d = JSON.parse(raw); } catch (e) {}
    if (d && d.day && d.body) {
      const res = await save(d.day, d.body);
      if (window.showToast) showToast(res.ok ? "Saved" : ("Could not save. " + (res.error || "Try again.")));
    }
  }
  let weatherRaw = "";
  try { weatherRaw = sessionStorage.getItem("faWeatherDraft") || ""; } catch (e) {}
  if (!weatherRaw || !act.id) return;
  try { sessionStorage.removeItem("faWeatherDraft"); } catch (e) {}
  let w = null;
  try { w = JSON.parse(weatherRaw); } catch (e) {}
  if (!w || !w.day || !w.entry) return;
  const res = await saveWeather(w.day, w.entry);
  if (window.showToast) showToast(res.ok ? "Saved" : "Could not save");
}
return {
  PROMPTS, TAGS, WEATHERS, AREAS, DISCLAIMER,
  localDay, promptFor, tagOf, open, previewPack, afterAuth,
  cleanGratitude, filledGratitude, gratitudeMonth, gratitudeHtml: thanksHtml,
  encodeWeather, parseWeather, streakCount, insightFor, practiceFor, weekDays, monthGrid, recallLine,
  mergeDay, dayInsight
};
});
