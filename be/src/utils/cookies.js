const env = require("../config/env");

// Parser Cookie minimal (tanpa dependensi tambahan). Nama duplikat: nilai pertama dipakai.
const parseCookies = (header) => {
  const out = Object.create(null);
  if (typeof header !== "string" || !header) return out;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    const name = part.slice(0, index).trim();
    if (name in out) continue;
    let value = part.slice(index + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      out[name] = decodeURIComponent(value);
    } catch {
      out[name] = value;
    }
  }
  return out;
};

const baseOptions = () => ({
  httpOnly: true, // tidak terbaca JavaScript
  secure: env.session.cookieSecure,
  sameSite: env.session.cookieSameSite,
  path: "/",
});

const getSessionToken = (req) => parseCookies(req.headers.cookie)[env.session.cookieName] || null;

const setSessionCookie = (res, token) =>
  res.cookie(env.session.cookieName, token, { ...baseOptions(), maxAge: env.session.ttlSeconds * 1000 });

const clearSessionCookie = (res) => res.clearCookie(env.session.cookieName, baseOptions());

module.exports = { parseCookies, getSessionToken, setSessionCookie, clearSessionCookie };
