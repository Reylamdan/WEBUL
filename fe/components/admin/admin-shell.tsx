"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ApiError } from "@/lib/api";
import {
  clearAdminSession,
  getAdminSession,
  updateStoredAdmin,
  verifyAdminSession,
  type AdminProfile,
} from "@/lib/admin-auth";
import { canAccessPath, getHomePath } from "@/lib/admin-access";
import { AdminHeader } from "./admin-header";
import { AdminSidebar } from "./admin-sidebar";
import { AdminFooter } from "./admin-footer";
import { AdminGate } from "./admin-gate";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Sidebar desktop bisa diciutkan menjadi hanya ikon; pilihan diingat per browser.
  const [collapsed, setCollapsed] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(true);
  // Profil admin dibaca dari sesi setelah mount (sessionStorage tidak ada di server).
  const [admin, setAdmin] = useState<AdminProfile | null>(null);

  const verifiedRef = useRef(false);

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

  useEffect(() => {
    if (pathname === "/admin/login") return;

    const session = getAdminSession();
    if (!session) {
      setIsAuthorized(false);
      router.replace("/admin/login");
      return;
    }

    setIsAuthorized(true);
    setAdmin(session.admin);

    // Role tidak boleh membuka halaman di luar modulnya: alihkan ke halaman awal role tersebut.
    // (Backend tetap menolak 403; ini supaya admin tidak melihat halaman yang tidak bisa dipakai.)
    if (pathname === "/admin" || !canAccessPath(session.admin, pathname)) {
      router.replace(getHomePath(session.admin));
      return;
    }

    // Verifikasi sesi ke backend di background (cukup sekali per session load)
    if (!verifiedRef.current) {
      verifiedRef.current = true;
      verifyAdminSession(session.token)
        .then((admin) => {
          if (
            admin.id !== session.admin.id ||
            admin.email.toLowerCase() !== session.admin.email.toLowerCase()
          ) {
            clearAdminSession();
            router.replace("/admin/login");
            return;
          }
          // Role/modul bisa berubah di server sejak login: pakai yang terbaru.
          updateStoredAdmin(admin);
          setAdmin(admin);
          if (!canAccessPath(admin, pathname)) {
            router.replace(getHomePath(admin));
          }
        })
        .catch((error: unknown) => {
          if (
            error instanceof ApiError &&
            (error.status === 401 || error.status === 403)
          ) {
            clearAdminSession();
            router.replace("/admin/login");
            return;
          }
          // Role/modul bisa berubah di server sejak login: pakai yang terbaru.
          updateStoredAdmin(admin);
          setAdmin(admin);
          if (!canAccessPath(admin, pathname)) {
            router.replace(getHomePath(admin));
          }
        });
    }
  }, [pathname, router]);

    if (pathname === "/admin/login") {
    return (
      <>
        <AdminGate />
        {children}
      </>
    );
  }

  // Jika tidak ada session / belum login, jangan render layout admin (langsung redirect)
  if (isAuthorized === false) {
    return <AdminGate />;
  }

  // Sesi belum terbaca, atau halaman ini bukan hak role admin ini (sedang dialihkan):
  // jangan tampilkan menu maupun isi halaman.
  if (!admin || pathname === "/admin" || !canAccessPath(admin, pathname)) {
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