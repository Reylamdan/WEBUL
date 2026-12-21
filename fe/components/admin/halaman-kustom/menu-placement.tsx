"use client";

import { useMemo } from "react";
import { cmsAdminApi, type CmsMenuItem } from "@/lib/cms-admin-api";
import { isManagedMenu, locationOf, parentOptions, parseLocation, siblingsAt } from "./menu-tree";

// Pemilih "Letakkan di menu navbar" untuk sebuah halaman: tampil/tidak, di bawah menu mana, dan urutannya.
// Dipakai di dialog Buat Halaman dan Pengaturan Halaman.

export interface MenuPlacement {
  enabled: boolean;
  label: string; // teks di menu (kosong = pakai judul halaman)
  location: string; // "top" | `item:<id>` | `static:<id>`
  beforeId: string | null;
}

export const EMPTY_PLACEMENT: MenuPlacement = { enabled: false, label: "", location: "top", beforeId: null };

export function placementFromItem(item: CmsMenuItem | null): MenuPlacement {
  if (!item) return EMPTY_PLACEMENT;
  return { enabled: true, label: item.label, location: locationOf(item), beforeId: null };
}

export function MenuPlacementPicker({
  items,
  loading,
  value,
  onChange,
  pageTitle,
  currentItemId = null,
}: {
  items: CmsMenuItem[];
  loading: boolean;
  value: MenuPlacement;
  onChange: (next: MenuPlacement) => void;
  pageTitle: string;
  currentItemId?: string | null; // item menu halaman ini (bila sudah ada), agar tidak muncul sebagai pilihan induk/posisi
}) {
  const managed = isManagedMenu(items);
  const options = useMemo(() => parentOptions(items, currentItemId), [items, currentItemId]);
  const siblings = useMemo(() => siblingsAt(items, value.location, currentItemId), [items, value.location, currentItemId]);

  // Lokasi tersimpan yang sudah tidak valid (mis. induk dihapus) kembali ke tingkat atas.
  const locationValid = options.some((option) => option.value === value.location);
  const location = locationValid ? value.location : "top";

  const groups = options.reduce<Record<string, typeof options>>((acc, option) => {
    const key = option.group ?? "";
    (acc[key] = acc[key] ?? []).push(option);
    return acc;
  }, {});

  return (
    <fieldset className="cms-fieldset">
      <legend>Letakkan di menu navbar</legend>
      <label className="cms-check">
        <input checked={value.enabled} onChange={(e) => onChange({ ...value, enabled: e.target.checked })} type="checkbox" /> Tampilkan halaman ini
        di menu website
      </label>

      {value.enabled && (
        <>
          {loading ? (
            <p className="aa-hint">Memuat daftar menu...</p>
          ) : (
            <>
              <label className="aa-field">
                <span>Teks di menu</span>
                <input maxLength={80} onChange={(e) => onChange({ ...value, label: e.target.value })} placeholder={pageTitle.slice(0, 80) || "Sama dengan judul halaman"} value={value.label} />
              </label>
              <label className="aa-field">
                <span>Masuk ke menu</span>
                <select onChange={(e) => onChange({ ...value, location: e.target.value, beforeId: null })} value={location}>
                  {Object.entries(groups).map(([group, entries]) =>
                    group ? (
                      <optgroup key={group} label={group}>
                        {entries.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </optgroup>
                    ) : (
                      entries.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))
                    ),
                  )}
                </select>
                <small className="aa-hint">
                  Pilih menu induknya, mis. <strong>Profil</strong> agar halaman muncul di dropdown Profil.
                </small>
              </label>
              <label className="aa-field">
                <span>Urutan</span>
                <select onChange={(e) => onChange({ ...value, beforeId: e.target.value || null })} value={value.beforeId ?? ""}>
                  <option value="">Paling akhir</option>
                  {siblings.map((sibling) => (
                    <option key={sibling.id} value={sibling.id}>
                      Sebelum: {sibling.label}
                    </option>
                  ))}
                </select>
                <small className="aa-hint">Urutan bisa diatur lagi kapan saja di Menu Navigasi.</small>
              </label>
              {!managed && (
                <p className="aa-hint">
                  Ingin menaruh halaman di sub-menu bawaan lain, atau mengatur ulang seluruh navbar? Aktifkan &quot;Kelola seluruh navbar&quot; di
                  halaman Menu Navigasi.
                </p>
              )}
            </>
          )}
          <p className="aa-hint">Halaman baru tampil di menu setelah halamannya diterbitkan.</p>
        </>
      )}
    </fieldset>
  );
}

// Menerapkan pilihan penempatan ke backend: membuat, mengubah, atau menghapus item menu halaman ini.
export async function applyPagePlacement({
  pageId,
  pageTitle,
  placement,
  existing,
}: {
  pageId: string;
  pageTitle: string;
  placement: MenuPlacement;
  existing: CmsMenuItem | null;
}): Promise<void> {
  if (!placement.enabled) {
    if (existing) await cmsAdminApi.deleteMenuItem(existing.id);
    return;
  }
  const label = (placement.label.trim() || pageTitle).slice(0, 80);
  const { parentId, staticParentId } = parseLocation(placement.location);
  if (existing) {
    const moved = locationOf(existing) !== placement.location;
    await cmsAdminApi.updateMenuItem(existing.id, {
      ...(label !== existing.label ? { label } : {}),
      ...(moved ? { parentId, staticParentId } : {}),
      ...(moved || placement.beforeId ? { beforeId: placement.beforeId } : {}),
      // minimal satu field harus terkirim agar backend menerima permintaan
      isVisible: true,
    });
    return;
  }
  await cmsAdminApi.createMenuItem({ label, pageId, parentId, staticParentId, beforeId: placement.beforeId });
}

// Lokasi yang sudah tidak ada (mis. induknya dihapus) dikembalikan ke tingkat atas sebelum dikirim.
export function normalizePlacement(items: CmsMenuItem[], placement: MenuPlacement, currentItemId: string | null = null): MenuPlacement {
  const valid = parentOptions(items, currentItemId).some((option) => option.value === placement.location);
  return valid ? placement : { ...placement, location: "top", beforeId: null };
}
