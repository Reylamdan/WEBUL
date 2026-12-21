// Mengurai tautan YouTube menjadi ID video (11 karakter). Hanya host YouTube yang dikenal dan hanya https
// yang diterima, jadi blok video tidak bisa dipakai untuk menanam alamat sembarang.
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

const parseYouTubeId = (value) => {
  if (typeof value !== "string" || value.length > 300 || /\s/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace(/^(?:www|m)\./, "");
    let id = null;
    if (host === "youtu.be") {
      id = url.pathname.slice(1).split("/")[0];
    } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (url.pathname === "/watch") {
        id = url.searchParams.get("v");
      } else {
        const match = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/);
        id = match ? match[1] : null;
      }
    }
    return id && YOUTUBE_ID.test(id) ? id : null;
  } catch {
    return null;
  }
};

const toCanonicalYouTubeUrl = (id) => `https://www.youtube.com/watch?v=${id}`;

module.exports = { parseYouTubeId, toCanonicalYouTubeUrl };
