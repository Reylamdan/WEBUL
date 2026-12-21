import type { Metadata } from "next";
import { Open_Sans } from "next/font/google";
import "./admin.css";

// Open Sans dipakai di seluruh area admin (termasuk halaman login).
const openSans = Open_Sans({
  variable: "--font-open-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Admin Dashboard — Universitas LIA",
  description: "Panel Administrasi Terpadu Sistem Informasi Universitas LIA",
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className={`admin-app ${openSans.variable}`}>
      {children}
    </div>
  );
}
