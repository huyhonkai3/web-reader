export type StoreName = "stories" | "sources" | "progress" | "bookmarks" | "legacyCleanup";

export type StoreErrorCode = "blocked" | "quota" | "abort" | "unsupported" |
  "invalid" | "gone" | "upgrade-blocked" | "storage";

export class StoreError extends Error {
  constructor(public readonly code: StoreErrorCode) {
    super(code);
  }
}

export function getStoreError(error: unknown): StoreErrorCode {
  if (error instanceof StoreError) return error.code;
  if (!(error instanceof DOMException)) return "storage";

  switch (error.name) {
    case "SecurityError":
    case "NotAllowedError": return "blocked";
    case "VersionError": return "unsupported";
    case "QuotaExceededError": return "quota";
    case "AbortError": return "abort";
    default: return "storage";
  }
}

export function storeRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openReaderDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("reader-web", 1);
    let blocked = false;

    request.onupgradeneeded = () => {
      const db = request.result;
      const stories = db.createObjectStore("stories", { keyPath: "id" });
      stories.createIndex("recent", ["lastOpenedAt", "id"]);
      stories.createIndex("name", "displayName");
      db.createObjectStore("sources", { keyPath: "id" });
      db.createObjectStore("progress", { keyPath: "id" });
      db.createObjectStore("bookmarks", { keyPath: ["id", "offset"] });
      db.createObjectStore("legacyCleanup", { keyPath: "id" });
    };

    request.onblocked = () => {
      blocked = true;
      reject(new StoreError("upgrade-blocked"));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();

      if (blocked) {
        db.close();
        return;
      }

      resolve(db);
    };
  });
}

// Chỉ trả thành công sau commit. Callback chỉ chờ request thuộc transaction này.
export async function withReaderDb<T>(
  stores: StoreName[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  const db = await openReaderDb();

  try {
    signal?.throwIfAborted();
    const tx = db.transaction(stores, mode);
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new StoreError("abort"));
    });
    // Abort có thể đến khi callback đang đợi request đầu tiên.
    void complete.catch(() => undefined);

    function abort() {
      try {
        tx.abort();
      } catch {
        // Giao dịch đã kết thúc.
      }
    }

    signal?.addEventListener("abort", abort, { once: true });

    try {
      const result = await work(tx);
      await complete;
      return result;
    } catch (error) {
      abort();
      await complete.catch(() => undefined);
      throw error;
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  } finally {
    db.close();
  }
}
