type EmptyProps = {
  filtered?: boolean;
  onReset?: () => void;
  onAdd?: () => void;
  label?: string;
  detail?: string;
  href?: string;
};

export function EmptyState({ filtered, onReset, onAdd, label = "Tambah data", detail, href }: EmptyProps) {
  return (
    <div className="aa-empty" role="status">
      <strong>{filtered ? "Hasil pencarian tidak ditemukan" : "Belum ada data"}</strong>
      <p>{filtered ? "Coba kata kunci lain atau hapus penyaring." : detail ?? "Tambahkan data pertama untuk bagian ini."}</p>
      {filtered ? (
        onReset && <button type="button" className="aa-btn" onClick={onReset}>Hapus penyaring</button>
      ) : href ? (
        <a className="aa-btn aa-btn-primary" href={href} target="_blank" rel="noopener noreferrer">{label}</a>
      ) : onAdd && (
        <button type="button" className="aa-btn aa-btn-primary" onClick={onAdd}>{label}</button>
      )}
    </div>
  );
}
