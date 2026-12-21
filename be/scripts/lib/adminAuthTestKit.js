// Helper tes: membuat sesi admin SUNGGUHAN (baris admin_sessions + JWT ber-sid) di Supabase palsu,
// dan membentuk header Cookie/CSRF yang sama seperti browser. Dipakai tes lama maupun baru.
const crypto = require("node:crypto");
const path = require("node:path");

const load = (rel) => require(path.join(__dirname, "../../src", rel));

// Menyisipkan sesi aktif untuk admin yang sudah ada di db.admins. Mengembalikan { token, cookie, csrf, sessionId }.
const issueSession = (db, adminId) => {
  const { signAdminToken } = load("utils/token");
  const { csrfTokenFor } = load("services/adminSessionService");
  const env = load("config/env");
  const admin = (db.admins || []).find((a) => a.id === adminId);
  const sessionId = crypto.randomUUID();
  const token = signAdminToken({ id: adminId }, sessionId);
  db.admin_sessions = db.admin_sessions || [];
  db.admin_sessions.push({
    id: sessionId,
    admin_id: adminId,
    admin_version: admin ? admin.session_version ?? 0 : 0,
    expires_at: new Date(Date.now() + 3600e3).toISOString(),
    revoked_at: null,
  });
  return {
    token,
    sessionId,
    csrf: csrfTokenFor(sessionId),
    cookie: `${env.session.cookieName}=${token}`,
  };
};

// Header untuk request ber-sesi (cookie + CSRF). Origin sengaja ikut agar mirip browser.
const authHeaders = (session, extra = {}) => ({
  Cookie: session.cookie,
  "X-CSRF-Token": session.csrf,
  Origin: "http://localhost:3000",
  ...extra,
});

module.exports = { issueSession, authHeaders };
