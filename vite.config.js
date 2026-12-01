import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import process from "node:process";
import fs from "node:fs";
import path from "node:path";
const host = process.env.TAURI_DEV_HOST;

/**
 * Arquivos de apoio do leitor de PDF (fontes padrão, mapas de caracteres, decodificadores),
 * servidos localmente em /pdfjs/: o HUB não usa a internet.
 * Em dev, servidos direto do node_modules; no build, copiados pro dist/.
 */
function pdfjsLocal() {
  const origem = path.resolve("node_modules/pdfjs-dist");
  const pastas = ["cmaps", "standard_fonts", "wasm", "iccs"];
  return {
    name: "pdfjs-local",
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? "").split("?")[0]).replace(/^\/+/, "");
        const [pasta] = rel.split("/");
        const arquivo = path.resolve(origem, rel);
        if (!pastas.includes(pasta) || !arquivo.startsWith(origem + path.sep) || !fs.existsSync(arquivo)) {
          return next();
        }
        fs.createReadStream(arquivo).pipe(res);
      });
    },
    writeBundle(opcoes) {
      for (const pasta of pastas) {
        fs.cpSync(path.join(origem, pasta), path.join(opcoes.dir, "pdfjs", pasta), { recursive: true });
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react(), pdfjsLocal()],

  // app de desktop: o JS carrega do disco, então bundle grande não pesa
  build: { chunkSizeWarningLimit: 2000 },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || "127.0.0.1",
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
