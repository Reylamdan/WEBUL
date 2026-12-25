import { OwnPasswordFormLoader } from "@/components/admin/pengaturan/own-password-loader";

export const metadata = { title: "Ubah Password Saya — Admin Universitas LIA" };

export default function OwnPasswordPage() {
  return (
    <section className="aa-page" data-module="password">
      <header className="aa-header">
        <div>
          <h1 className="aa-title">Ubah Password Saya</h1>
          <p className="aa-subtitle">
            Masukkan password lama untuk memverifikasi identitas Anda. Password lama tidak pernah ditampilkan.
          </p>
        </div>
      </header>
      <div className="ul-password"><OwnPasswordFormLoader /></div>
    </section>
  );
}
