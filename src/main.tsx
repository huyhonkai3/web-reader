import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app/App";

import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/global.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Không tìm thấy phần tử gốc của Reader Web.");
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
