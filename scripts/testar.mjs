// `npm test`: roda os testes do Rust e os do front, sempre os dois (uma falha num não esconde o outro).
// Sai com erro se qualquer um falhar.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const rodadas = [
  ["Rust", "cargo", ["test", "--manifest-path", join(raiz, "src-tauri", "Cargo.toml")]],
  [
    "Front",
    process.execPath,
    ["--test", join(raiz, "src", "som", "tempo.test.js"), join(raiz, "src", "som", "fila.test.js"), join(raiz, "src", "som", "abertura.test.js"), join(raiz, "src", "som", "efeitos.test.js"), join(raiz, "src", "som", "portraits.test.js"), join(raiz, "src", "som", "vagas.test.js"), join(raiz, "src", "busca", "procura.test.js"), join(raiz, "src", "busca", "acoes.test.js"), join(raiz, "src", "pastas.test.js"), join(raiz, "src", "rpgInfo.test.js"), join(raiz, "src", "pacote.test.js"), join(raiz, "src", "introVoo.test.js"), join(raiz, "src", "ficha", "numeros.test.js"), join(raiz, "src", "ficha", "estado.test.js"), join(raiz, "src", "ficha", "combate.test.js"), join(raiz, "src", "ficha", "campos.test.js"), join(raiz, "src", "ficha", "dados.test.js"), join(raiz, "src", "ficha", "gravarNaFicha.test.js"), join(raiz, "src", "ficha", "editarCabecalho.test.js"), join(raiz, "src", "ficha", "moldes.test.js"), join(raiz, "src", "ficha", "pdfAberto.test.js"), join(raiz, "src", "ficha", "efeitos.test.js")].concat(
      // testes/ fica fora do git (.git/info/exclude): só roda onde a pasta existe
      [join(raiz, "testes", "app", "config.test.js")].filter(existsSync),
    ),
  ],
];

const falharam = rodadas
  .filter(([, comando, args]) => spawnSync(comando, args, { cwd: raiz, stdio: "inherit" }).status !== 0)
  .map(([nome]) => nome);

if (falharam.length) {
  console.error(`\nFalhou: ${falharam.join(" e ")}.`);
  process.exit(1);
}
