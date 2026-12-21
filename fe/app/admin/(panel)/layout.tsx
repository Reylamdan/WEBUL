import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin";
import { AdminGate } from "@/components/admin/admin-gate";
import { getVerifiedAdmin } from "@/lib/admin-server";

// Semua halaman admin KECUALI /admin/login ada di grup rute ini. Sesi diverifikasi di SERVER (cookie HttpOnly
// diteruskan ke backend). Bila tidak valid, children TIDAK dirender sama sekali: pengguna dialihkan ke login.
// (Halaman login berada di luar grup ini, jadi tidak ada pengecualian berdasarkan path yang bisa dilewati.)
export default function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<AdminGate />}>
      <AdminAuthBoundary>{children}</AdminAuthBoundary>
    </Suspense>
  );
}

async function AdminAuthBoundary({ children }: { children: React.ReactNode }) {
  const verified = await getVerifiedAdmin();
  if (!verified) redirect("/admin/login");

  return (
    <AdminShell admin={verified.admin} csrfToken={verified.csrfToken}>
      {children}
    </AdminShell>
  );
}
