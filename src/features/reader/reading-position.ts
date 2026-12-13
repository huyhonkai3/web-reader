import { normalizeOffset } from "../reading-progress/reading-progress";

function rectAt(node: Text, range: Range, offset: number): DOMRect {
  range.setStart(node, offset);
  range.collapse(true);

  const rect = range.getBoundingClientRect();

  if (rect.height > 0 || node.length === 0) {
    return rect;
  }

  // Range thu gọn có thể rỗng trên dòng trống hoặc sau LF cuối tệp.
  const index = Math.min(offset, node.length - 1);

  if (node.data[index] !== "\n") {
    return rect;
  }

  // Đo chính ký tự LF để giữ đúng dòng mà không đổi offset đã lưu.
  range.setStart(node, index);
  range.setEnd(node, index + 1);

  return range.getBoundingClientRect();
}

// Tìm offset của dòng nhìn thấy đầu tiên bằng phép đo Range trên một text node.
export function measureOffset(node: Text, top: number): number | null {
  const range = document.createRange();

  if (rectAt(node, range, 0).bottom > top) {
    return 0;
  }

  if (rectAt(node, range, node.length).bottom <= top) {
    return null;
  }

  let low = 0;
  let high = node.length;

  // Tìm nhị phân để tránh duyệt toàn bộ văn bản mỗi lần cuộn.
  while (low < high) {
    const middle = Math.floor((low + high) / 2);

    if (rectAt(node, range, middle).bottom > top) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }

  return normalizeOffset(node.data, low);
}

export function restoreOffset(node: Text, offset: number, inset: number): void {
  const top = offset === 0
    ? 0
    : window.scrollY + rectAt(node, document.createRange(), offset).top - inset;

  window.scrollTo({ top, left: 0, behavior: "instant" });
}
