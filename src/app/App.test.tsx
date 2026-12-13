import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { App } from "./App";

it("hiển thị màn hình mở tệp cùng bộ chọn một tệp TXT", () => {
  const markup = renderToStaticMarkup(<App />);

  expect(markup).toMatch(/<h1\b[^>]*>Reader Web<\/h1>/);
  expect(markup).toContain("Reader Web lưu bản sao TXT");
  expect(markup).toContain('type="file"');
  expect(markup).toContain('accept=".txt"');
  expect(markup).not.toContain(" multiple");
  expect(markup).toMatch(/<button\b[^>]*>Mở tệp TXT<\/button>/);
  expect(markup).not.toContain(" disabled");
});
