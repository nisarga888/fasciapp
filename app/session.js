/* The one profile session. Every screen asks faProfileSession, then reads and writes as that user. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.faProfileSession = api.faProfileSession;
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
    return {
      user_id: user.id,
      id: user.id,
      email: user.email || "",
      news_optin: !!(user.user_metadata && user.user_metadata.news_optin),
      account_type: user.user_metadata && user.user_metadata.account_type === "client" ? "client" : "",
      access_token: (session && session.access_token) || ""
    };
  }
  return { faProfileSession, storedRefresh };
});
