import { useCallback, useEffect, useRef, useState } from "react";

import { getStoreError } from "../../shared/browser-storage/reader-db";
import { cleanLegacy, readHistoryPage } from "./history-store";
import type { HistoryCursor, HistoryRow } from "./history-store";

export function historyError(error: unknown): string {
  switch (getStoreError(error)) {
    case "upgrade-blocked": return "Hãy đóng các tab Reader Web khác rồi thử lại.";
    case "unsupported": return "Kho có dữ liệu từ phiên bản mới hơn. Hãy mở phiên bản tương thích.";
    default: return "Chưa tải được lịch sử.";
  }
}

export function useHistory(visible: boolean) {
  const [items, setItems] = useState<HistoryRow[]>([]);
  const [next, setNext] = useState<HistoryCursor>();
  const [cleanup, setCleanup] = useState<string[]>([]);
  const [failed, setFailed] = useState("");
  const [loading, setLoading] = useState(true);
  const [focusTarget, focus] = useState<string>();
  const request = useRef(0);

  const clearFocus = useCallback(() => focus(undefined), []);

  const load = useCallback(async (after?: HistoryCursor, tryCleanup = false) => {
    const id = ++request.current;
    setLoading(true);
    setFailed("");

    try {
      let page = await readHistoryPage(after);
      if (tryCleanup && page.cleanup.length) {
        await Promise.allSettled(page.cleanup.map((row) => cleanLegacy(row.id)));
        page = await readHistoryPage(after);
      }
      if (id !== request.current) return;

      setItems((current) => after ? [...current, ...page.items] : page.items);
      setNext(page.next);
      if (!after) setCleanup(page.cleanup.filter((row) => row.action === "delete").map((row) => row.id));
      if (page.invalidRows) setFailed("Một số bản ghi lịch sử không hợp lệ.");
      if (after && page.items.length) focus(page.items[0].id);
    } catch (error) {
      if (id === request.current) setFailed(historyError(error));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) void load(undefined, true);
    return () => { ++request.current; };
  }, [visible, load]);

  return { items, next, cleanup, failed, loading, load, focusTarget, focus, clearFocus };
}
