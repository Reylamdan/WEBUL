"use client";

import { TextCursorInput, Images, Film, Handshake } from "lucide-react";
import { useState, useEffect } from "react";
import { ContentTab } from "./content-tab";
import { PartnersTab } from "./partners-tab";
import { PhotosTab } from "./photos-tab";
import { VideosTab } from "./videos-tab";

type Tab = "content" | "photos" | "videos" | "partners";

const TABS: { id: Tab; label: string }[] = [
  { id: "content", label: "Teks & Tautan" },
  { id: "photos", label: "Foto" },
  { id: "videos", label: "Video" },
  { id: "partners", label: "Mitra" },
];

const tabIcons = { content: TextCursorInput, photos: Images, videos: Film, partners: Handshake };

export function BerandaAdmin() {
  const [tab, setTab] = useState<Tab>("content");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const openPhotos = () => {
      if (window.location.hash === "#foto-beranda") setTab("photos");
    };
    openPhotos();
    window.addEventListener("hashchange", openPhotos);
    return () => window.removeEventListener("hashchange", openPhotos);
  }, []);

  function switchTab(next: Tab) {
    if (window.location.hash === "#foto-beranda") window.history.replaceState(null, "", window.location.pathname);
    setTab(next);
    setNotice(null);
  }

  return (
    <div className="aa-page" data-module="beranda">
      <header className="aa-header">
        <div>
          <h2 className="aa-title">Editor beranda</h2>
          <p className="aa-subtitle">Atur teks, tautan, dan media yang tampil di halaman utama.</p>
        </div>
      </header>


      <div id="foto-beranda" className="aa-tabs" role="tablist">
        {TABS.map((item) => {
          const Icon = tabIcons[item.id];
          return (
          <button
            aria-selected={tab === item.id}
            className={`aa-tab${tab === item.id ? " is-active" : ""}`}
            key={item.id}
            onClick={() => switchTab(item.id)}
            role="tab"
            type="button"
          >
            <Icon size={17} />{item.label}
          </button>
          );
        })}
      </div>

      {notice && (
        <p className="aa-notice" onClick={() => setNotice(null)}>
          ✓ {notice} <span style={{ opacity: 0.6, fontSize: 14, marginLeft: 8 }}>(klik untuk menutup)</span>
        </p>
      )}

      {tab === "content" && <ContentTab onNotice={setNotice} />}
      {tab === "photos" && <PhotosTab onNotice={setNotice} />}
      {tab === "videos" && <VideosTab onNotice={setNotice} />}
      {tab === "partners" && <PartnersTab onNotice={setNotice} />}
    </div>
  );
}
