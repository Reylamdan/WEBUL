// Penyimpanan sementara di browser (IndexedDB) sampai backend tersedia.
function jalankan<T>(mode: IDBTransactionMode, aksi: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const buka = indexedDB.open("data-alumni", 1);
    buka.onupgradeneeded = () => buka.result.createObjectStore("kv");
    buka.onerror = () => reject(buka.error);
    buka.onsuccess = () => {
      const db = buka.result;
      const tx = db.transaction("kv", mode);
      const req = aksi(tx.objectStore("kv"));
      tx.oncomplete = () => { db.close(); resolve(req.result as T); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

export const muat = <T>() => jalankan<T[] | undefined>("readonly", (s) => s.get("alumni"));
export const simpan = <T>(data: T[]) => jalankan("readwrite", (s) => s.put(data, "alumni"));
export const hapus = () => jalankan("readwrite", (s) => s.delete("alumni"));
