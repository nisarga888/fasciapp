const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

test("the inbox people list uses the public profiles chat can already message", () => {
  const src = fs.readFileSync(path.join(__dirname, "inbox.js"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html, /placeholder="Search people"/);
  assert.match(html, /id="msgAz"/);
  assert.match(app, /inbox\.js\?v=0\.23\.335/);
  assert.match(html, /id="msgPingBtn"/);
  assert.match(src, /Notification\.requestPermission\(done\)/);
  assert.match(src, /applicationServerKey:key/);
  assert.match(src, /push_subscriptions/);
  const sw = fs.readFileSync(path.join(__dirname, "sw.js"), "utf8");
  assert.match(sw, /addEventListener\("push"/);
  assert.match(sw, /addEventListener\("notificationclick"/);
  assert.match(sw, /SKIP_WAITING/);
  assert.match(html, /controllerchange/);
  assert.equal(html.includes('visibilityState==="hidden"'), false);
  assert.match(html, /id="chatBack"/);
  assert.match(app, /FA_SPACE\.syncStored/);
  assert.equal(/account_kinds|auth\.users|from\("messages"\)/.test(src), false);
  assert.match(src, /p\.consent!==false&&!p\.admin_hidden/);
  assert.match(src, /p\.user_id!==mine/);
  assert.match(src, /openChat\(b\.dataset\.c\)/);
  assert.match(src, /touch-action:none|touchstart/);
  const nodes = {};
  function node(id){
    if (!nodes[id]) nodes[id] = { id, hidden: true, innerHTML: "", value: "", textContent: "", classList: { contains(){ return false; } }, addEventListener(){}, querySelector(){ return null; }, focus(){}, children: [] };
    return nodes[id];
  }
  function $(sel){ return node(String(sel).replace(/^#/, "").split(/[ .]/)[0]); }
  const people = [
    { id: "1", user_id: "ada", name: "Ada Lovelace", photo: "ph/ada", consent: true },
    { id: "2", user_id: "zoe", name: "Zoe Quinn", photo: "", consent: true },
    { id: "3", user_id: "me", name: "Myself", photo: "ph/me", consent: true },
    { id: "4", user_id: "hid", name: "Hidden One", photo: "ph/h", consent: false },
    { id: "5", user_id: "adm", name: "Admin Hidden", photo: "ph/a", consent: true, admin_hidden: true },
    { id: "6", user_id: "bob", name: "", practice_name: "Bob Studio", photo: "", consent: true },
    { id: "7", user_id: "", name: "No Account", consent: true },
    { id: "8", user_id: "ada", name: "Zzz Duplicate", photo: "", consent: true },
    { id: "9", user_id: "anna", name: "Anna Berg", photo: "", consent: true, email: "anna@example.com" }
  ];
  const sandbox = {
    me: { user_id: "me" }, MSG_OK: true, msgs: [], chatWith: null, unsub: null, pendingChat: null, msgUid: null, lastPull: 0,
    all: () => people,
    azKey(p){ const c = x => String(x || "").replace(/^[^\p{L}]+/u, "").trim(); return c(p.name) || c(p.practice_name) || "\uffff"; },
    fold(s){ return String(s || "").toLowerCase(); },
    esc(s){ return String(s ?? ""); },
    av(p){ return "<i>" + p.name + "</i>"; },
    $, $$: () => [], show(){},
    document: { getElementById: id => node(id), hidden: false, querySelector(){ return { scrollTop: 0, getBoundingClientRect: () => ({ top: 0 }), scrollTo(){} }; } },
    localStorage: { getItem(){ return null; }, setItem(){} },
    DB: { async msgs(){ return []; }, onMsg(){ return () => {}; }, async markRead(){}, async sendMsg(){ return {}; } },
    setInterval(){}, window: {}
  };
  vm.runInNewContext(src, sandbox);
  const rows = sandbox.window.FA_INBOX.messagePeople();
  assert.deepEqual(rows.map(p => p.user_id), ["ada", "anna", "bob", "zoe"]);
  sandbox.window.FA_INBOX.renderInbox();
  const htmlOut = node("msgPeople").innerHTML;
  assert.match(htmlOut, /id="msgL-A"/);
  assert.match(htmlOut, />Ada Lovelace</);
  assert.match(htmlOut, />Anna Berg</);
  assert.match(htmlOut, />Bob Studio</);
  assert.match(htmlOut, />Zoe Quinn</);
  assert.equal(htmlOut.includes("Myself"), false);
  assert.equal(htmlOut.includes("Hidden One"), false);
  assert.equal(htmlOut.includes("Admin Hidden"), false);
  assert.equal(htmlOut.includes("anna@example.com"), false);
  assert.equal(htmlOut.includes("No Account"), false);
  assert.match(node("msgAz").innerHTML, /data-jump="A"/);
  assert.match(node("msgAz").innerHTML, /data-jump="Z"/);
  node("msgFind").value = "ann";
  sandbox.window.FA_INBOX.renderInbox();
  assert.match(node("msgPeople").innerHTML, />Anna Berg</);
  assert.equal(node("msgPeople").innerHTML.includes("Ada Lovelace"), false);
  assert.equal(node("convs").hidden, true);
  const merged = sandbox.window.FA_INBOX.mergePeople(
    [{ user_id: "ada", name: "Ada Lovelace", photo: "" }],
    [{ id: "hypero", name: "hypero", photo: "", kind: "client" }, { id: "ada", name: "Ada again" }, { id: "me", name: "Myself" }],
    "me"
  );
  assert.equal(merged.map(p => p.user_id).join(","), "ada,hypero");
  assert.equal(merged.find(p => p.user_id === "hypero").kind, "client");
  const card = sandbox.window.FA_INBOX.toolkitNote("Morning stretch\nhttps://fasciapp.app/p/nisarga/toolkit?r=abc");
  assert.equal(card.title, "Morning stretch");
  assert.equal(sandbox.window.FA_INBOX.toolkitText(card.title, card.url), "Morning stretch\nhttps://fasciapp.app/p/nisarga/toolkit?r=abc");
  assert.equal(sandbox.window.FA_INBOX.toolkitNote("Hello\nthere"), null);
  assert.equal(sandbox.window.FA_INBOX.notePreview("Morning stretch\nhttps://fasciapp.app/p/nisarga/toolkit?r=abc"), "Morning stretch");
  const now = new Date().toISOString();
  assert.equal(sandbox.window.FA_INBOX.shouldPing({ id: "1", sender: "me", recipient: "ada", body: "Hi", created_at: now }, "me", "", false), false);
  assert.equal(sandbox.window.FA_INBOX.shouldPing({ id: "2", sender: "ada", recipient: "me", body: "Hi", created_at: now, read_at: now }, "me", "", false), false);
  assert.equal(sandbox.window.FA_INBOX.shouldPing({ id: "3", sender: "ada", recipient: "me", body: "Hi", created_at: now }, "me", "ada", true), false);
  assert.equal(sandbox.window.FA_INBOX.shouldPing({ id: "4", sender: "ada", recipient: "me", body: "Hi", created_at: now }, "me", "ada", false), true);
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130090000_message_clients.sql"), "utf8");
  assert.match(sql, /function public\.fa_message_clients\(\)/);
  assert.match(sql, /security definer/);
  assert.match(sql, /returns table \(id uuid, name text, photo text, kind text\)/);
  assert.match(sql, /kind = 'client'/);
  assert.match(sql, /admin_hidden/);
  assert.match(sql, /fea03ec6-5408-494d-8848-228c34f357de/);
  assert.equal(/returns table \([^)]*email/.test(sql), false);
  assert.match(sql, /grant execute on function public\.fa_message_clients\(\) to authenticated/);
});
