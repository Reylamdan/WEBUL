const jwt = require("jsonwebtoken");
const env = require("../config/env");

const JWT_ALGORITHM = "HS256";
const JWT_ISSUER = "universitas-lia-api";

// Token hanya berisi ID admin (sub), role, dan ID sesi (sid). Tidak ada email atau data pribadi lain.
// sid menunjuk baris admin_sessions: token tanpa sid yang aktif di database TIDAK berlaku.
const signAdminToken = (admin, sessionId) =>
  jwt.sign({ role: "admin", sid: sessionId }, env.jwtSecret, {
    algorithm: JWT_ALGORITHM,
    expiresIn: env.session.ttlSeconds,
    issuer: JWT_ISSUER,
    subject: admin.id,
  });

// Algoritma dikunci ke HS256 supaya token berjenis lain (misalnya "none") ditolak.
const verifyAdminToken = (token, options = {}) =>
  jwt.verify(token, env.jwtSecret, {
    algorithms: [JWT_ALGORITHM],
    issuer: JWT_ISSUER,
    ...options,
  });

module.exports = { signAdminToken, verifyAdminToken };
