// Copia o instalador gerado pelo `tauri build` pra pasta principal do projeto,
// pra não precisar procurar dentro de src-tauri/target. Fica só o da versão atual:
// cópias de versões antigas na pasta principal são apagadas (o original continua em target).
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const conf = JSON.parse(readFileSync(join(raiz, "src-tauri", "tauri.conf.json"), "utf8"));
const nome = `${conf.productName}_${conf.version}_x64-setup.exe`;
const origem = join(raiz, "src-tauri", "target", "release", "bundle", "nsis", nome);

if (!existsSync(origem)) {
  console.error(`Instalador não encontrado: ${origem}`);
  console.error('Rode "npm run instalador" (ou "Gerar instalador.bat") pra gerar.');
  process.exit(1);
}

const eInstalador = (arquivo) =>
  arquivo.startsWith(`${conf.productName}_`) && arquivo.endsWith("_x64-setup.exe");

for (const arquivo of readdirSync(raiz)) {
  if (eInstalador(arquivo) && arquivo !== nome) {
    rmSync(join(raiz, arquivo));
    console.log(`Removida a cópia antiga: ${arquivo}`);
  }
}
copyFileSync(origem, join(raiz, nome));
console.log(`Instalador pronto na pasta principal: ${nome}`);
