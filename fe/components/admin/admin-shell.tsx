"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ApiError } from "@/lib/api";
import {
  fetchCurrentAdmin,
  installSessionExpiryWatcher,
  notifySessionExpired,
  onSessionExpired,
  setAdminCsrfToken,
  type AdminProfile,
} from "@/lib/admin-auth";
import { canAccessPath, getHomePath } from "@/lib/admin-access";
import { AdminHeader } from "./admin-header";
import { AdminSidebar } from "./admin-sidebar";
import { AdminFooter } from "./admin-footer";
import { AdminGate } from "./admin-gate";

// Cek ulang sesi ke server secara berkala dan saat tab kembali aktif (sesi bisa dicabut dari tempat lain).
const RECHECK_MS = 60_000;

/**
 * Shell admin. Sesi SUDAH diverifikasi server (layout (panel) + proxy.ts) sebelum komponen ini dirender;
 * profil admin dan token CSRF datang dari server sebagai props. Tidak ada token di sessionStorage/localStorage.
 * Pengalihan di sini hanya untuk kenyamanan UI; penegak akses sebenarnya adalah server dan backend.
 */
export function AdminShell({
  admin: initialAdmin,
  csrfToken,
  children,
}: {
  admin: AdminProfile;
  csrfToken: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Sidebar desktop bisa diciutkan menjadi hanya ikon; pilihan diingat per browser.
  const [collapsed, setCollapsed] = useState(false);
  const [admin, setAdmin] = useState<AdminProfile>(initialAdmin);
  // Dipasang sebelum anak-anak dirender agar request pertama yang mengubah data sudah membawa token CSRF.
  useState(() => setAdminCsrfToken(csrfToken));

  useEffect(() => {
    setAdminCsrfToken(csrfToken);
  }, [csrfToken]);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem("lia-admin-sidebar") === "collapsed");
    } catch {
      /* penyimpanan browser tidak tersedia: abaikan */
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("lia-admin-sidebar", next ? "collapsed" : "expanded");
      } catch {
        /* abaikan */
      }
      return next;
    });
  };

  // Close sidebar on window resize to desktop
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Sesi berakhir (401 dari server mana pun) -> kembali ke login. Navigasi penuh agar semua state memori hilang.
  useEffect(() => {
    const uninstall = installSessionExpiryWatcher();
    const off = onSessionExpired(() => {
      window.location.href = "/admin/login?reason=expired";
    });
    return () => {
      off();
      uninstall();
    };
  }, []);

  // Verifikasi ulang berkala + saat tab aktif lagi. Role/modul bisa berubah di server sejak login.
  useEffect(() => {
    let cancelled = false;

    const recheck = async () => {
      try {
        const current = await fetchCurrentAdmin();
        if (cancelled) return;
        if (current.admin.id !== initialAdmin.id) {
          notifySessionExpired();
          return;
        }
        setAdmin(current.admin);
      } catch (error) {
        // 401 sudah ditangani watcher. Gangguan jaringan sementara diabaikan (percobaan berikutnya menyusul).
        if (error instanceof ApiError && error.status === 403) notifySessionExpired();
      }
    };

    const timer = window.setInterval(recheck, RECHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void recheck();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initialAdmin.id]);

  const allowed = pathname !== "/admin" && canAccessPath(admin, pathname);

  // Role tidak boleh membuka halaman di luar modulnya: alihkan ke halaman awal role tersebut.
  useEffect(() => {
    if (!allowed) router.replace(getHomePath(admin));
  }, [allowed, admin, router]);

  // Halaman bukan hak role ini (sedang dialihkan): jangan tampilkan menu maupun isi halaman.
  if (!allowed) {
    return <AdminGate />;
  }

  return (
    <>
      <AdminGate />

      <div className={`admin-root-layout${collapsed ? " is-collapsed" : ""}`}>
        {/* Sidebar Navigation */}
        <AdminSidebar
          admin={admin}
          collapsed={collapsed}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onToggleCollapsed={toggleCollapsed}
        />

        {/* Main Content Area */}
        <div className="admin-main-wrapper">
          <AdminHeader admin={admin} onToggleSidebar={() => setSidebarOpen((prev) => !prev)} />

          <main className="admin-main-content">
            <div className="admin-content-container">{children}</div>
          </main>

          <AdminFooter />
        </div>
      </div>
    </>
  );
}
