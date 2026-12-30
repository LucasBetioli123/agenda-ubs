import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { criarApi } from "./api";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/atkinson-hyperlegible-mono";
import "./estilo.css";

// `npm run build:demo` troca a API por um servidor simulado, para a tela rodar sozinha no GitHub Pages
const props = import.meta.env.MODE === "demo" ? (await import("./demo")).iniciarDemo() : { api: criarApi("/api") };

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App {...props} />
  </StrictMode>,
);
