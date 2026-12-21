"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AdminIcon } from "./admin-icons";

export function AdminFooter() {
  const [currentYear, setCurrentYear] = useState<number | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setCurrentYear(new Date().getFullYear());
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <footer className="admin-footer">
      <div className="admin-footer-content">
        <p className="admin-footer-copyright">
          &copy; {currentYear ?? ""} Universitas LIA &middot; Panel Administrasi
        </p>
        <div className="admin-footer-links">
          <Link className="admin-footer-link" href="/" target="_blank">
            <span>Website Publik</span>
            <AdminIcon name="external" size={12} />
          </Link>
        </div>
      </div>
    </footer>
  );
}
