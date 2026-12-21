import Image from "next/image";

// Latar: segitiga dari bentuk logo Universitas LIA, sangat tipis dan terpotong di sudut layar.
function LoginBackdrop() {
  return (
    <svg
      aria-hidden="true"
      className="admin-login-bg"
      focusable="false"
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 1440 900"
    >
      <g fill="none" stroke="#005b8c" strokeLinejoin="round" strokeWidth="1.5">
        <polygon className="bg-a" points="-80,980 360,150 800,980" />
        <polygon className="bg-b" points="40,980 360,380 680,980" />
        <polygon className="bg-c" points="1000,-60 1300,520 1700,-60" />
      </g>
      <polygon className="bg-fill" fill="#005b8c" points="1180,-60 1420,380 1600,-60" />
      <polygon className="bg-fill" fill="#005b8c" points="-60,980 180,560 420,980" />
    </svg>
  );
}

export function AdminLoginHeader() {
  return (
    <header className="admin-login-branding">
      <LoginBackdrop />
      <Image
        alt="Universitas LIA"
        className="admin-login-logo"
        height={48}
        priority
        src="/Logo-Universitas-LIA-scaled.png"
        width={214}
      />
      <span className="admin-login-brand-label">Panel Administrasi</span>
    </header>
  );
}
