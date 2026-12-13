import { storeRequest } from "../../shared/browser-storage/reader-db";

export type Bookmark = {
  offset: number;
  createdAt: number | null;
  version: number | null;
};

export type BookmarkChange = { bookmark: Bookmark; added: boolean };

export function bookmarkRange(id: string) {
  return IDBKeyRange.bound([id], [id, []], false, true);
}

export function parseBookmark(value: unknown): Bookmark | undefined {
  if (!value || typeof value !== "object") return;
  const row = value as Record<string, unknown>;
  if (typeof row.offset !== "number") return;

  const time = row.createdAt;
  return {
    offset: row.offset,
    createdAt: typeof time === "number" && Number.isFinite(time) && time >= 0 &&
      time <= 8.64e15 ? time : null,
    version: typeof row.version === "number" ? row.version : null,
  };
}

// Khóa ghép được tra và ghi trong cùng giao dịch, kể cả khi hai tab thêm đồng thời.
export async function addBookmarkRecords(
  store: IDBObjectStore,
  id: string,
  bookmarks: readonly Bookmark[],
): Promise<BookmarkChange[]> {
  const changes: BookmarkChange[] = [];
  for (const bookmark of bookmarks) {
    const previous: unknown = await storeRequest(store.get([id, bookmark.offset]));
    if (previous !== undefined) {
      changes.push({ bookmark: parseBookmark(previous) ?? bookmark, added: false });
      continue;
    }
    await storeRequest(store.add({ ...bookmark, id }));
    changes.push({ bookmark, added: true });
  }
  return changes;
}
