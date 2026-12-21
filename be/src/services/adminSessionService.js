const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const supabase = require("../config/supabase");
const env = require("../config/env");
const { throwDbError } = require("../utils/dbError");
const { signAdminToken } = require("../utils/token");

// Token CSRF diturunkan (HMAC) dari id sesi: unik per sesi, tidak perlu disimpan, hilang bersama sesi.
const csrfTokenFor = (sessionId) =>
  crypto.createHmac("sha256", env.jwtSecret).update(`csrf:${sessionId}`).digest("base64url");

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Membuat sesi baru: baris di database + JWT yang menunjuknya.
const createSession = async (admin, userAgent) => {
  const sessionId = crypto.randomUUID();
  const token = signAdminToken(admin, sessionId);
  const { exp } = jwt.decode(token);

  const { error } = await supabase.from("admin_sessions").insert({
    id: sessionId,
    admin_id: admin.id,
    admin_version: admin.session_version ?? 0,
    expires_at: new Date(exp * 1000).toISOString(),
    user_agent: typeof userAgent === "string" ? userAgent.slice(0, 255) : null,
  });
  if (error) throwDbError("createSession", error);

  return { sessionId, token, expiresAt: new Date(exp * 1000).toISOString(), csrfToken: csrfTokenFor(sessionId) };
};

const getSessionById = async (sessionId) => {
  const { data, error } = await supabase
    .from("admin_sessions")
    .select("id, admin_id, admin_version, expires_at, revoked_at")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throwDbError("getSessionById", error);
  return data;
};

const revokeSession = async (sessionId, reason) => {
  const { error } = await supabase
    .from("admin_sessions")
    .update({ revoked_at: new Date().toISOString(), revoked_reason: reason })
    .eq("id", sessionId)
    .is("revoked_at", null);
  if (error) throwDbError("revokeSession", error);
};

const revokeAllForAdmin = async (adminId, reason) => {
  const { error } = await supabase
    .from("admin_sessions")
    .update({ revoked_at: new Date().toISOString(), revoked_reason: reason })
    .eq("admin_id", adminId)
    .is("revoked_at", null);
  if (error) throwDbError("revokeAllForAdmin", error);
};

module.exports = { csrfTokenFor, safeEqual, createSession, getSessionById, revokeSession, revokeAllForAdmin };
