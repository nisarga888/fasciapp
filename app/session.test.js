const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { faProfileSession, saveAccount, readAccounts, dropAccount, applySavedSession } = require("./session.js");

function storage(raw) {
  return { getItem: () => raw };
}
function client(session, refresh) {
  return {
    auth: {
      getSession: async () => ({ data: { session } }),
      refreshSession: refresh || (async () => ({ data: { session: null } }))
    }
  };
}
const user = { id: "user-1", email: "a@fasciapp.app", user_metadata: { news_optin: true } };

test("a live profile session is returned without a refresh", async () => {
  let refreshed = false;
  const s = await faProfileSession(client({ user, access_token: "tok" }, async () => { refreshed = true; return { data: { session: null } }; }), storage(null));
  assert.equal(s.user_id, "user-1");
  assert.equal(s.id, "user-1");
  assert.equal(s.email, "a@fasciapp.app");
  assert.equal(s.news_optin, true);
  assert.equal(s.access_token, "tok");
  assert.equal(s.refresh_token, "");
  assert.equal(s.name, "");
  assert.equal(refreshed, false);
});

test("saved sessions keep a refresh token for each account and never a password", async () => {
  const mem = { data: {}, getItem: k => mem.data[k] || null, setItem: (k, v) => { mem.data[k] = v; } };
  const admin = "fea03ec6-5408-494d-8848-228c34f357de";
  const clientId = "dbdb10ef-565e-44da-9e68-f916ca6bdece";
  saveAccount({ user_id: admin, email: "nisarga8@gmail.com", name: "Nisarga", kind: "practitioner", access_token: "a1", refresh_token: "r1", password: "nope" }, mem);
  saveAccount({ user_id: clientId, email: "hypero@interia.pl", name: "Eryk Dobosz", account_type: "client", access_token: "a2", refresh_token: "r2" }, mem);
  const all = readAccounts(mem);
  assert.equal(all[admin].refresh_token, "r1");
  assert.equal(all[clientId].kind, "client");
  assert.equal(all[admin].password, undefined);
  assert.equal(JSON.stringify(all).includes("nope"), false);
  dropAccount(admin, mem);
  assert.equal(readAccounts(mem)[admin], undefined);
  assert.equal(readAccounts(mem)[clientId].email, "hypero@interia.pl");
  let sent = null;
  const ok = await applySavedSession({ auth: { setSession: async (body) => { sent = body; return { data: { session: { user: { id: clientId } } } }; } } }, readAccounts(mem)[clientId]);
  assert.equal(ok.ok, true);
  assert.equal(sent.refresh_token, "r2");
  assert.equal(sent.password, undefined);
  const expired = await applySavedSession({ auth: { setSession: async () => ({ data: { session: null }, error: { message: "refresh token expired" } }) } }, { refresh_token: "old", access_token: "old" });
  assert.equal(expired.ok, false);
  assert.equal(expired.expired, true);
});

test("a stored refresh token restores the profile session when getSession is empty", async () => {
  const s = await faProfileSession(client(null, async ({ refresh_token }) => {
    assert.equal(refresh_token, "refresh-1");
    return { data: { session: { user, access_token: "new" } } };
  }), storage(JSON.stringify({ refresh_token: "refresh-1" })));
  assert.equal(s.user_id, "user-1");
  assert.equal(s.access_token, "new");
});

test("no stored session stays signed out", async () => {
  const s = await faProfileSession(client(null), storage(null));
  assert.equal(s, null);
});

test("screens use the profile session helper for auth", () => {
  const read = name => fs.readFileSync(path.join(__dirname, name), "utf8");
  const data = read("data.js");
  const journal = read("journal.js");
  const mood = read("lab-plus.js");
  const toolkit = read("my-lab.js");
  const notes = read("notes.js");
  const mer = read("mer-sessions.js");
  const assess = read("assessment.html");
  const results = read("assessment-results.html");
  const app = read("app.js");
  assert.match(data, /faProfileSession\(sb\)/);
  assert.equal(data.includes("refreshSession"), false);
  assert.match(journal, /faProfileSession/);
  assert.equal(journal.includes("getSession"), false);
  assert.equal(journal.includes("refreshSession"), false);
  assert.match(mood, /DB\.session\(\)/);
  assert.match(toolkit, /DB\.session\(\)/);
  assert.match(notes, /faProfileSession/);
  assert.equal(notes.includes("getSession"), false);
  assert.match(mer, /faProfileSession/);
  assert.equal(mer.includes("getSession"), false);
  assert.match(assess, /faProfileSession\(sb\)/);
  assert.equal(assess.includes("refreshSession"), false);
  assert.equal(assess.includes("getSession"), false);
  assert.match(results, /faProfileSession\(sb\)/);
  assert.equal(results.includes("refreshSession"), false);
  assert.equal(results.includes("getSession"), false);
  assert.match(app, /DB\.session\(\)/);
  assert.match(read("index.html"), /session\.js\?v=/);
});

test("a signed-out contact tap explains sign-up and returns to that profile", () => {
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const gate = app.slice(app.indexOf("async function showGate"), app.indexOf("function hideGate"));
  assert.match(gate, /memberNow\(\)/);
  assert.match(app, /function memberNow\(\)[\s\S]{0,400}faProfileSession\(sb\)/);
  assert.match(gate, /Sign up to see contact details/);
  assert.match(app, /It's free and takes under a minute\. This keeps practitioners safe from spam\./);
  assert.match(app, /Sign up free to see contact details/);
  assert.match(app, /data-gate="phone"/);
  assert.match(app, /backToPract\(nw,pc\)/);
  assert.match(app, /faOpenContact/);
  assert.match(html, /id="gateH">Sign up to see contact details/);
  assert.match(html, /Sign up free/);
  assert.match(html, /I already have an account – Log in/);
  assert.match(html, />Not now</);
  assert.equal(app.includes("captchaToken"), false);
});
