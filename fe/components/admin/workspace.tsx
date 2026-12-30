"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { RotateCcw, Newspaper, Megaphone, CalendarDays, Files, ArrowUpRight, List, Rows3, PanelLeft, Maximize2, Minimize2 } from "lucide-react";
import { getAllowedNavGroups, canAccessPath } from "@/lib/admin-access";
import type { AdminProfile } from "@/lib/admin-auth";

export function CampusLines() {
  return (
    <svg className="lia-lines" viewBox="0 0 400 160" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <circle cx="286" cy="92" r="78" stroke="none" fill="currentColor" opacity=".09"/>
      <path d="M0 152H400M30 146H380M55 146V92H138M57 98H138M266 92H354V146M266 98H354M128 145V139H276V145M133 139V134H271V139M138 134V77H266V134M131 76H273V69H131ZM121 69L202 27L283 69ZM142 64L202 34L262 64ZM202 27V5L227 11L202 16"/>
      <circle cx="202" cy="52" r="7"/><path d="M202 47V52L206 54"/>
      {Array.from({length:6},(_,i)=><path key={i} transform={"translate("+(144+i*21)+" 77)"} d="M0 0H11V5H0ZM2 5V51H9V5M0 51H11V57H0Z"/>)}
      {[67,86,105,283,302,321].map(x=><path key={x} transform={"translate("+x+" 106)"} d="M0 0H10V14H0ZM0 21H10V35H0Z"/>)}
      <path d="M38 146V116M366 146V117"/><ellipse cx="38" cy="115" rx="10" ry="23"/><ellipse cx="366" cy="115" rx="10" ry="23"/>
    </svg>
  );
}

export function Launchpad({ admin }: { admin: AdminProfile }) {
  const tasks = [
    ["kehidupan-kampus/berita-terkini", "Tulis berita", "Tambahkan cerita dan foto kegiatan kampus."],
    ["kehidupan-kampus/pengumuman", "Buat pengumuman", "Sampaikan informasi penting untuk mahasiswa."],
    ["pmb/biaya-kuliah", "Ubah biaya kuliah", "Perbarui biaya tiap program studi."],
    ["pmb/periode-pendaftaran", "Buka jadwal pendaftaran", "Atur tanggal mulai dan akhir pendaftaran."],
    ["alumni/tracer-study", "Lihat jawaban alumni", "Periksa hasil Tracer Study dan unduh laporannya."],
    ["beranda", "Ganti foto beranda", "Pilih foto yang tampil di halaman depan."],
  ].map(([path, label, detail]) => ({ href: "/admin/" + path, label, detail }))
    .filter(task => canAccessPath(admin, task.href));
  if (!tasks.length) {
    for (const item of getAllowedNavGroups(admin).flatMap(group => group.items).slice(0, 4)) {
      tasks.push({ ...item, detail: "Buka bagian ini untuk melihat dan mengelola isinya." });
    }
  }
  return (
    <section className="ul-launch">
      <div className="lia-welcome">
        <small>Universitas LIA</small>
        <h1>Selamat datang, {admin.name}</h1>
        <CampusLines />
      </div>
      <h2>Mau ubah apa?</h2>
      <nav aria-label="Pilihan tugas">
        {tasks.map(item => {
          const Icon = item.href.endsWith("/berita-terkini") ? Newspaper : item.href.endsWith("/pengumuman") ? Megaphone : item.href.endsWith("/agenda-acara") ? CalendarDays : Files;
          return <a key={item.href} href={item.href === "/admin/beranda" ? "#foto-beranda" : item.href}><Icon size={18} /><span>{item.label}<small>{item.detail}</small></span><ArrowUpRight size={15}/></a>;
        })}
      </nav>
    </section>
  );
}

export function Register({ title, summary, children }: { title: string; summary?: string; children: ReactNode }) {
  const [compact, setCompact] = useState(false);
  return (
    <section className="ul-register" data-compact={compact} aria-label={title}>
      <div className="ul-register-head">
        <div><strong>{title}</strong>{summary && <small className="ul-summary">{summary}</small>}</div>
        <button type="button" aria-pressed={compact} onClick={() => setCompact(!compact)}>
          {compact ? <List size={16}/> : <Rows3 size={16}/>} Ringkas
        </button>
      </div>
      {children}
    </section>
  );
}

export function Contents({ title }: { title: string }) {
  const anchor = useRef<HTMLElement>(null);
  const [sections, setSections] = useState<HTMLElement[]>([]);
  useEffect(() => {
    const page = anchor.current?.closest(".aa-page");
    if (!page) return;
    const refresh = () => {
      const nodes = Array.from(page.querySelectorAll<HTMLElement>("h2, .aa-section-title"))
        .filter(node => !node.closest(".aa-modal, [role=dialog], [contenteditable], .cms-footer-preview") && node.textContent?.trim());
      setSections(nodes);
    };
    refresh();
    const observer = new MutationObserver(changes => {
      if (changes.some(change => !anchor.current?.contains(change.target))) refresh();
    });
    observer.observe(page, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);
  return (
    <nav className="ul-contents" ref={anchor} hidden={sections.length < 2} aria-label={title}>
      <strong><PanelLeft size={15}/>{title}</strong>
      {sections.map((section, index) =>
        <button key={index} type="button" onClick={() => {
          section.tabIndex = -1;
          section.focus({ preventScroll: true });
          section.scrollIntoView({ block: "start" });
        }}>{section.textContent?.replace(/^\d+\.\s*/, "")}</button>
      )}
    </nav>
  );
}

export function FocusMode() {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActive(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  return <button type="button" className="aa-btn ul-focus" aria-pressed={active} onClick={() => setActive(!active)}>
    {active ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}
    {active ? "Keluar dari fokus" : "Fokus"}
  </button>;
}

export function FilterReset({ onReset }: { onReset: () => void }) {
  return (
    <button type="button" className="lia-reset" onClick={onReset}>
      <RotateCcw size={14} /> Hapus semua filter
    </button>
  );
}

export function ListLoading({ label }: { label: string }) {
  return (
    <section className="lia-loading" role="status">
      <span>{label}</span>
      {[1,2,3,4].map(row => (
        <div key={row} aria-hidden="true"><i /><i /><i /><i /></div>
      ))}
    </section>
  );
}
