import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { criarApi } from "./api";
import "./estilo.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App api={criarApi("/api")} />
  </StrictMode>,
);
