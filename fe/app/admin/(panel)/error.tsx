"use client";

import { LoadError } from "@/components/admin/load-error";

export default function AdminError({ retry }: { retry: () => void }) {
  return <LoadError retry={retry} />;
}
