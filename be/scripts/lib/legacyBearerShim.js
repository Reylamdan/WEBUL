// ADAPTER TES (hanya untuk skrip pengujian lama yang masih membuat token "Bearer" sendiri).
//
// Backend sekarang HANYA menerima cookie sesi HttpOnly (JWT ber-sid + baris admin_sessions + CSRF).
// Skrip lama mengirim header "Authorization: Bearer <jwt>". Adapter ini membungkus fetch untuk request ke
// server uji lokal: JWT dipertahankan klaimnya (sub, role, exp, issuer), ditambah sid + baris sesi di Supabase
// palsu, lalu dikirim sebagai Cookie + X-CSRF-Token + Origin. Dengan begitu:
//   - token kedaluwarsa tetap TOKEN_EXPIRED, role bukan admin tetap 403, admin nonaktif/tak ada tetap 401,
//   - token sampah ("abc.def.ghi") diteruskan apa adanya -> 401.
// Adapter TIDAK ada di kode produksi dan tidak melonggarkan pemeriksaan backend sedikit pun.
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");

if (!globalThis.__legacyBearerShim) {
  globalThis.__legacyBearerShim = true;
  const realFetch = globalThis.fetch;
  const COOKIE = "lia_admin_session";

  const upgrade = async (token) => {
    const decoded = jwt.decode(token);
    if (!decoded || typeof decoded.sub !== "string" || !decoded.exp) return null;
    const supabase = require("../../src/config/supabase");
    const sid = crypto.randomUUID();
    const { error } = await supabase.from("admin_sessions").insert({
      id: sid,
      admin_id: decoded.sub,
      admin_version: 0,
      expires_at: new Date(Math.max(decoded.exp, Math.floor(Date.now() / 1000) + 3600) * 1000).toISOString(),
    });
    if (error) return null;
    const payload = { ...decoded, sid };
    delete payload.iat;
    const signed = jwt.sign(payload, process.env.JWT_SECRET, { algorithm: "HS256" });
    const csrf = crypto.createHmac("sha256", process.env.JWT_SECRET).update(`csrf:${sid}`).digest("base64url");
    return { signed, csrf };
  };

  globalThis.fetch = async (url, init = {}) => {
    const target = String(url && url.url ? url.url : url);
    if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(target)) return realFetch(url, init);

    const headers = new Headers(init.headers || {});
    const m = /^Bearer\s+(\S+)$/i.exec(headers.get("authorization") || "");
    if (!m) return realFetch(url, init);

    // Bukan JWT admin (mis. API key penyedia terjemahan ke server tiruan): biarkan apa adanya.
    const decoded = jwt.decode(m[1]);
    if (!decoded || typeof decoded !== "object") return realFetch(url, init);

    // Token yang tanda tangannya SALAH (palsu) tidak boleh "dinaikkan" jadi valid: kirim apa adanya sebagai cookie.
    try {
      jwt.verify(m[1], process.env.JWT_SECRET, { algorithms: ["HS256"], ignoreExpiration: true });
    } catch {
      headers.delete("authorization");
      headers.set("cookie", `${COOKIE}=${m[1]}`);
      headers.set("origin", "http://localhost:3000");
      return realFetch(url, { ...init, headers });
    }

    headers.delete("authorization");
    const up = await upgrade(m[1]);
    headers.set("cookie", `${COOKIE}=${up ? up.signed : m[1]}`);
    if (up) headers.set("x-csrf-token", up.csrf);
    headers.set("origin", "http://localhost:3000");
    return realFetch(url, { ...init, headers });
  };
}
