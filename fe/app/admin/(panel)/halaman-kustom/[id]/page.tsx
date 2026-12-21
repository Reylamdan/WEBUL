import { PageEditor } from "@/components/admin/halaman-kustom/page-editor";

export const metadata = { title: "Editor Halaman — Admin Universitas LIA" };

// ID halaman tidak diketahui saat build, dan root layout memakai usePathname(); rute ini dirender saat
// request (diizinkan memblokir), sama seperti /halaman/[slug]. Lihat catatan di app/halaman/[slug]/page.tsx.
export const instant = false;

export default async function AdminCustomPageEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PageEditor pageId={id} />;
}
