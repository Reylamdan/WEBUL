"use client";

import { TextCursorInput, Images, Film, Handshake } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { AdminIcon } from "@/components/admin/admin-icons";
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

  function switchTab(next: Tab) {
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
        <Link
          className="aa-btn"
          href="/"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none" }}
          target="_blank"
        >
          <span>Lihat Beranda</span>
          <AdminIcon name="external" size={14} />
        </Link>
      </header>


      <div className="aa-tabs" role="tablist">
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
          ✓ {notice} <span style={{ opacity: 0.6, fontSize: 12, marginLeft: 8 }}>(klik untuk menutup)</span>
        </p>
      )}

      {tab === "content" && <ContentTab onNotice={setNotice} />}
      {tab === "photos" && <PhotosTab onNotice={setNotice} />}
      {tab === "videos" && <VideosTab onNotice={setNotice} />}
      {tab === "partners" && <PartnersTab onNotice={setNotice} />}
    </div>
  );
}
