import { StoreError, storeRequest, withReaderDb } from "../../shared/browser-storage/reader-db";
import { requireStory } from "../history/history-store";
import type { StoryKey } from "../history/history-store";
import { isValidOffset } from "../reading-progress/reading-progress";
import { addBookmarkRecords, bookmarkRange, parseBookmark } from "./bookmark-records";
import type { Bookmark } from "./bookmark-records";

export function readBookmarks(key: StoryKey, signal?: AbortSignal) {
  return withReaderDb(["stories", "bookmarks"], "readonly", async (tx) => {
    await requireStory(tx, key);
    const rows: unknown[] = await storeRequest(tx.objectStore("bookmarks").getAll(bookmarkRange(key.id)));
    return rows.map(parseBookmark).filter((bookmark) => bookmark !== undefined);
  }, signal);
}

export function addBookmarks(key: StoryKey, text: string, bookmarks: readonly Bookmark[]) {
  if (bookmarks.some((bookmark) => !isValidOffset(text, bookmark.offset))) {
    return Promise.reject(new StoreError("invalid"));
  }

  return withReaderDb(["stories", "bookmarks"], "readwrite", async (tx) => {
    const story = await requireStory(tx, key);
    const store = tx.objectStore("bookmarks");
    const changes = await addBookmarkRecords(store, key.id, bookmarks);
    if (changes.some((change) => change.added)) {
      story.bookmarkCount = await storeRequest(store.count(bookmarkRange(key.id)));
      await storeRequest(tx.objectStore("stories").put(story));
    }
    return changes;
  });
}

export function deleteBookmark(key: StoryKey, offset: number) {
  return withReaderDb(["stories", "bookmarks"], "readwrite", async (tx) => {
    const story = await requireStory(tx, key);
    const store = tx.objectStore("bookmarks");
    const bookmark = parseBookmark(await storeRequest(store.get([key.id, offset])));
    if (!bookmark) return;
    if (bookmark.version !== null && bookmark.version > 1) throw new StoreError("unsupported");

    await storeRequest(store.delete([key.id, offset]));
    story.bookmarkCount = await storeRequest(store.count(bookmarkRange(key.id)));
    await storeRequest(tx.objectStore("stories").put(story));
  });
}
