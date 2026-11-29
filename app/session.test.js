const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { faProfileSession } = require("./session.js");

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
  assert.equal(refreshed, false);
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
