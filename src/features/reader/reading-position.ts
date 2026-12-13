import { isValidOffset, normalizeOffset } from "../reading-progress/reading-progress";

export type ReadingViewport = { top: number; bottom: number };

function rectAt(node: Text, range: Range, offset: number): DOMRect {
  range.setStart(node, offset);
  range.collapse(true);

  const rect = range.getBoundingClientRect();

  if (rect.height > 0 || node.length === 0) {
    return rect;
  }

  // Range thu gọn có thể rỗng trên dòng trống hoặc sau LF cuối tệp.
  const index = Math.min(offset, node.length - 1);

  range.setStart(node, index);
  range.setEnd(node, index + 1);
  return range.getBoundingClientRect();
}

// Tìm dòng đầu thấy được, ưu tiên vùng quanh lần đo trước khi cuộn gần.
export function measureOffset(
  node: Text,
  viewport: ReadingViewport,
  previousOffset: number,
): number | null {
  const range = document.createRange();
  const { top, bottom } = viewport;
  const isBelowTop = (offset: number) => rectAt(node, range, offset).bottom > top;
  let low = previousOffset;
  let high = previousOffset;
  let step = 256;

  if (isBelowTop(previousOffset)) {
    while (low > 0) {
      const candidate = Math.max(0, high - step);
      if (!isBelowTop(candidate)) {
        low = candidate + 1;
        break;
      }
      low = high = candidate;
      step *= 2;
    }
  } else {
    while (high < node.length) {
      high = Math.min(node.length, low + step);
      low += 1;
      if (isBelowTop(high)) break;
      low = high;
      step *= 2;
    }
  }

  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (isBelowTop(middle)) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }

  const line = rectAt(node, range, low);
  if (line.bottom <= top || line.top >= bottom) return null;

  const text = node.data;
  if (/\s/.test(text[low] ?? " ")) {
    const nextCharacter = /\S/g;
    nextCharacter.lastIndex = low;
    const next = nextCharacter.exec(text);
    if (!next) return null;

    // Khoảng trống có thể chiếm cả khung nhìn. Chỉ đổi neo khi còn thấy chữ.
    const nextLine = rectAt(node, range, next.index);
    if (nextLine.top >= bottom) return null;
    if (nextLine.top > line.top + 1) low = next.index;
  }

  return normalizeOffset(text, low);
}

// Đặt ký tự đích dưới vùng ghim và xác nhận nó còn thấy sau giới hạn cuộn.
export function restoreOffset(
  node: Text,
  offset: number,
  viewport: ReadingViewport,
  keepVisible = false,
): boolean {
  if (!isValidOffset(node.data, offset) || viewport.top >= viewport.bottom) return false;

  const range = document.createRange();
  const rect = rectAt(node, range, offset);
  const isVisible = (line: DOMRect) =>
    line.height > 0 && line.top >= viewport.top - 1 &&
    line.top + Math.min(line.height, viewport.bottom - viewport.top) <= viewport.bottom + 1;
  if (keepVisible && isVisible(rect)) return true;

  const inset = Math.min(4, Math.max(0, viewport.bottom - viewport.top - rect.height));
  const fitsAtStart = offset === 0 && rect.bottom + window.scrollY <= viewport.bottom;
  const top = fitsAtStart ? 0 : window.scrollY + rect.top - viewport.top - inset;
  if (Math.abs(top - window.scrollY) < 0.5) return isVisible(rect);

  window.scrollTo({ top, left: 0, behavior: "instant" });

  return isVisible(rectAt(node, range, offset));
}
