/* The one profile session. Every screen asks faProfileSession, then reads and writes as that user. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) {
    root.faProfileSession = api.faProfileSession;
    root.faAccounts = api.readAccounts;
    root.faSaveAccount = api.saveAccount;
    root.faDropAccount = api.dropAccount;
    root.faApplySaved = api.applySavedSession;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function storedRefresh(storage) {
    try {
      const raw = storage && storage.getItem("fasciapp-auth");
      const saved = raw ? JSON.parse(raw) : null;
      return (saved && (saved.refresh_token || (saved.currentSession && saved.currentSession.refresh_token))) || "";
    } catch (e) { return ""; }
  }
  async function faProfileSession(client, storage) {
    if (!client || !client.auth || !client.auth.getSession) return null;
    const box = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    const early = box ? storedRefresh(box) : "";
    let data = null;
    try {
      const res = await client.auth.getSession();
      data = res && res.data;
    } catch (e) { data = null; }
    let session = data && data.session;
    let user = session && session.user;
    if (!user || !user.id) {
      const token = (box && storedRefresh(box)) || early;
      if (token && client.auth.refreshSession) {
        try {
          const ref = await client.auth.refreshSession({ refresh_token: token });
          session = ref && ref.data && ref.data.session;
          user = session && session.user;
        } catch (e) {}
      }
    }
    if (!user || !user.id) return null;
    const meta = user.user_metadata || {};
    return {
      user_id: user.id,
      id: user.id,
      email: user.email || "",
      name: String(meta.full_name || meta.name || "").slice(0, 80),
      news_optin: !!meta.news_optin,
      account_type: meta.account_type === "practitioner" ? "practitioner" : (meta.account_type === "client" ? "client" : ""),
      access_token: (session && session.access_token) || "",
      refresh_token: (session && session.refresh_token) || ""
    };
  }
  const BOOK = "fa_accounts_v1";
  function readAccounts(storage) {
    try {
      const raw = storage && storage.getItem(BOOK);
      const all = raw ? JSON.parse(raw) : {};
      return all && typeof all === "object" && !Array.isArray(all) ? all : {};
    } catch (e) { return {}; }
  }
  function writeAccounts(all, storage) {
    try { if (storage) storage.setItem(BOOK, JSON.stringify(all)); } catch (e) {}
  }
  function saveAccount(row, storage) {
    if (!row || !row.user_id || !row.refresh_token) return null;
    const all = readAccounts(storage);
    const kept = {
      user_id: String(row.user_id),
      email: String(row.email || "").slice(0, 120),
      name: String(row.name || "").slice(0, 80),
      kind: row.kind === "client" || row.account_type === "client" ? "client" : "practitioner",
      access_token: String(row.access_token || ""),
      refresh_token: String(row.refresh_token)
    };
    all[kept.user_id] = kept;
    writeAccounts(all, storage);
    return kept;
  }
  function dropAccount(userId, storage) {
    const all = readAccounts(storage);
    delete all[String(userId || "")];
    writeAccounts(all, storage);
    return all;
  }
  async function applySavedSession(client, row) {
    if (!row || !row.refresh_token || !client || !client.auth || !client.auth.setSession) return { ok: false, expired: true };
    let res;
    try {
      res = await client.auth.setSession({ access_token: String(row.access_token || ""), refresh_token: String(row.refresh_token) });
    } catch (e) { return { ok: false, expired: true }; }
    const session = res && res.data && res.data.session;
    if (!res || res.error || !session) return { ok: false, expired: true };
    return { ok: true, session: session };
  }
  return { faProfileSession, storedRefresh, readAccounts, saveAccount, dropAccount, applySavedSession, BOOK };
});
