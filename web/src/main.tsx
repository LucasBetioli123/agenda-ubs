import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { criarApi } from "./api";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/atkinson-hyperlegible-mono";
import "./estilo.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App api={criarApi("/api")} />
  </StrictMode>,
);
