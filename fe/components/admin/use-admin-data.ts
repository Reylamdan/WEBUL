import { useApi } from "@/lib/use-api";

export function useAdminData<T>(key: string, fetcher: () => Promise<T>) {
  const result = useApi(key, fetcher);
  if (result.error || (!result.loading && result.data === undefined)) {
    throw new Error("Data tidak dapat dimuat.");
  }
  return result;
}

export function useAdminList<T extends { items: unknown[] }>(key: string, fetcher: () => Promise<T>) {
  const result = useAdminData(key, fetcher);
  if (!result.loading && (!Array.isArray(result.data?.items) ||
      result.data.items.some(item => !item || typeof item !== "object"))) {
    throw new Error("Daftar tidak lengkap.");
  }
  return result;
}
