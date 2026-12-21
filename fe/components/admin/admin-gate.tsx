"use client";

import { useEffect, useMemo, useRef } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { getGateName, openGate, useGate } from "@/lib/admin-gate";
import "./admin-gate.css";

function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour < 11) return "Selamat pagi";
  if (hour < 15) return "Selamat siang";
  if (hour < 18) return "Selamat sore";
  return "Selamat malam";
}

/**
 * Transisi setelah login:
 *  1. layar sapaan menutup halaman (logo di tengah + garis progres) selagi halaman tujuan dimuat;
 *  2. begitu halaman siap, logo meluncur ke posisi logo di sidebar, sapaan memudar,
 *     lalu sidebar, topbar, dan isi halaman masuk bergantian (lihat admin-gate.css).
 */
export function AdminGate() {
  const gate = useGate();
  const pathname = usePathname();
  const logoRef = useRef<HTMLImageElement>(null);
  const greeting = useMemo(() => (gate === "idle" ? "" : greetingForNow()), [gate]);

  // Begitu halaman tujuan tampil di belakang layar sapaan, mulai membukanya.
  useEffect(() => {
    if (gate !== "closed" || pathname === "/admin/login") return;
    const timer = window.setTimeout(openGate, 650);
    return () => window.clearTimeout(timer);
  }, [gate, pathname]);

  // Logo meluncur ke logo sidebar (bila sidebar terlihat; di HP atau sidebar diciutkan cukup memudar).
  useEffect(() => {
    if (gate !== "open") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    let tries = 0;
    const fly = () => {
      const logo = logoRef.current;
      if (!logo) return;
      const target = document.querySelector<HTMLElement>(".admin-brand-logo");
      const to = target?.getBoundingClientRect();
      if (!to || to.width === 0 || to.right <= 0) {
        if (tries++ < 12) frame = requestAnimationFrame(fly);
        return;
      }
      const from = logo.getBoundingClientRect();
      const scale = to.width / from.width;
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      logo.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
    };
    frame = requestAnimationFrame(fly);
    return () => cancelAnimationFrame(frame);
  }, [gate]);

  if (gate === "idle") return null;

  const name = getGateName();

  return (
    <div aria-hidden="true" className={`admin-portal is-${gate}`}>
      <div className="admin-portal-bg" />
      <div className="admin-portal-center">
        <Image
          alt=""
          className="admin-portal-logo"
          height={48}
          priority
          ref={logoRef}
          src="/Logo-Universitas-LIA-scaled.png"
          width={214}
        />
        <p className="admin-portal-greeting">
          {greeting}
          {name ? `, ${name}` : ""}
        </p>
        <span className="admin-portal-progress" />
      </div>
    </div>
  );
}
