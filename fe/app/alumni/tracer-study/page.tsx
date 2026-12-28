import { AlumniHero } from "@/components/alumni";
import { TracerStudyView } from "@/components/alumni/tracer-study";

export const metadata = {
  title: "Tracer Study - Universitas LIA",
  description: "Isi form tracer study alumni Universitas LIA",
};

export default function TracerStudyPage() {
  return (
    <main>
      <AlumniHero
        breadcrumb={[
          { label: "Beranda", href: "/" },
          { label: "Alumni", href: "/alumni" },
          { label: "Tracer Study" },
        ]}
        subtitle="Pantau statistik lulusan dan isi kuesioner tracer study untuk membantu Universitas LIA terus meningkatkan kualitas pendidikan dan layanan alumni."
        title="Tracer Study Alumni"
      />

      <TracerStudyView />
    </main>
  );
}