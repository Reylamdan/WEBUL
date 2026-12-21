import type { NextConfig } from "next";

// Alamat backend yang dipanggil oleh SERVER Next.js (bukan browser). Tidak diawali NEXT_PUBLIC_, jadi tidak
// masuk bundle browser. Bila kosong, memakai NEXT_PUBLIC_API_URL (cukup untuk development).
// Normalisasi: buang slash akhir dan "/api" yang mungkin ikut tertulis, agar tidak jadi "/api/api/...".
const backendOrigin = (process.env.BACKEND_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "")
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

const nextConfig: NextConfig = {
  /* config options here */
  // Foto dan video dikirim dari Cloudinary. Host-nya diizinkan untuk komponen next/image.
  images: {
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Hanya jalur autentikasi dan admin yang diteruskan ke backend lewat origin frontend, supaya cookie sesi
  // HttpOnly berada di origin ini. API publik TIDAK diekspos lewat origin frontend.
  async rewrites() {
    if (!backendOrigin) return [];
    return [
      { source: "/api/auth/:path*", destination: `${backendOrigin}/api/auth/:path*` },
      { source: "/api/admin/:path*", destination: `${backendOrigin}/api/admin/:path*` },
    ];
  },
};

export default nextConfig;
