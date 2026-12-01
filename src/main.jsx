import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

// Fora do Tauri (navegador comum, só em dev): dados falsos pra ver as telas.
const foraDoTauri = import.meta.env.DEV && !("__TAURI_INTERNALS__" in window);
const pronto = foraDoTauri ? import("./dev/mock.js") : Promise.resolve();

pronto.then(() => {
  ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
