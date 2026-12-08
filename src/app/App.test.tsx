import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { App } from "./App";

it("hiển thị khung mở tệp và khóa hành động chưa triển khai", () => {
  const markup = renderToStaticMarkup(<App />);

  expect(markup).toMatch(/<main\b/);
  expect(markup).toMatch(/<h1\b[^>]*>Reader Web<\/h1>/);
  expect(markup).toContain("Mở truyện từ tệp TXT trên máy.");
  expect(markup).toMatch(/<button\b[^>]*\bdisabled=""[^>]*>Mở tệp TXT<\/button>/);
});
