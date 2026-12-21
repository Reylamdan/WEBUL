"use client";

import { useEffect, useState } from "react";
import { fetchCurrentAdmin } from "@/lib/admin-auth";
import { OwnPasswordForm } from "./own-password-form";

// Email diambil dari sesi server (bukan dari storage browser) untuk pengecekan "memuat bagian email".
export function OwnPasswordFormLoader() {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    fetchCurrentAdmin().then((c) => setEmail(c.admin.email)).catch(() => setEmail(""));
  }, []);
  if (email === null) return <p className="aa-page-info">Memuat...</p>;
  return <OwnPasswordForm email={email} />;
}
