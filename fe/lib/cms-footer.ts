"use client";

import { useEffect, useState } from "react";
import { fetchCmsFooter } from "@/lib/cms-api";
import { DEFAULT_FOOTER_CONFIG, normalizeFooter, type FooterConfig } from "@/lib/cms-footer-types";

// Footer dimuat di browser setelah halaman tampil: footer bawaan langsung terlihat, lalu diganti bila admin
// sudah mengatur footer. Hasil disimpan di memori selama sesi supaya berpindah halaman tidak memicu
// pemuatan ulang dan footer tidak berkedip. Bila backend gagal dijangkau, footer bawaan tetap utuh.
const TTL_MS = 5 * 60 * 1000;

let cached: { config: FooterConfig; at: number } | null = null;
let inflight: Promise<FooterConfig | null> | null = null;

function isFresh() {
  return cached !== null && Date.now() - cached.at < TTL_MS;
}

function loadFooter(): Promise<FooterConfig | null> {
  if (!inflight) {
    inflight = fetchCmsFooter()
      .then((data) => {
        if (!data || typeof data.configured !== "boolean") return null;
        const config = data.configured && data.config ? normalizeFooter(data.config) : DEFAULT_FOOTER_CONFIG;
        cached = { config, at: Date.now() };
        return config;
      })
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useSiteFooter(): FooterConfig {
  const [config, setConfig] = useState<FooterConfig>(() => cached?.config ?? DEFAULT_FOOTER_CONFIG);

  useEffect(() => {
    if (isFresh()) return;
    let cancelled = false;
    loadFooter().then((next) => {
      if (!cancelled && next) setConfig(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return config;
}
