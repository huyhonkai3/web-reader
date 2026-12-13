const segmenter = new Intl.Segmenter("vi", { granularity: "grapheme" });

export function getBookmarkPreview(text: string, offset: number): string {
  let excerpt = "";
  let count = 0;

  // Dừng ở ranh giới cụm ký tự để giữ dấu tiếng Việt và emoji ghép.
  for (const { segment } of segmenter.segment(text.slice(offset))) {
    if (count === 80) return excerpt.replace(/\s+/g, " ").trimEnd();
    excerpt += segment;
    count += 1;
  }
  return excerpt.replace(/\s+/g, " ").trim() || "Cuối văn bản";
}
