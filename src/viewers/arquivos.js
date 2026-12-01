// Ler arquivos binários (imagem, PDF) do RPG pro front.
import { useEffect, useState } from "react";
import { readFileBytes } from "../api";
import { useVersaoArquivo } from "../mudancas";

const MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  pdf: "application/pdf",
};

export const EXTENSOES_IMAGEM = ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "svg"];

export function mimePara(extensao) {
  return MIME[String(extensao ?? "").toLowerCase()] ?? "application/octet-stream";
}

/**
 * Bytes do arquivo (Uint8Array). Relê sozinho quando o arquivo muda no disco.
 * Enquanto relê, continua devolvendo a versão anterior (sem piscar "Carregando…").
 */
export function useBytes(rpg, caminho) {
  const versao = useVersaoArquivo(rpg, caminho);
  const [estado, setEstado] = useState({ carregando: true });

  useEffect(() => {
    if (!caminho) return;
    let vivo = true;
    readFileBytes(rpg, caminho)
      .then((buffer) => vivo && setEstado({ bytes: new Uint8Array(buffer) }))
      .catch((e) => vivo && setEstado({ erro: String(e) }));
    return () => {
      vivo = false;
    };
  }, [rpg, caminho, versao]);

  return estado;
}

/** Endereço `blob:` pra usar num <img>. Some (revoke) quando o componente sai. */
export function useUrlArquivo(rpg, caminho, extensao) {
  const { bytes, erro, carregando } = useBytes(rpg, caminho);
  const [url, setUrl] = useState(null);

  useEffect(() => {
    if (!bytes) return;
    const novo = URL.createObjectURL(new Blob([bytes], { type: mimePara(extensao) }));
    setUrl(novo);
    return () => URL.revokeObjectURL(novo);
  }, [bytes, extensao]);

  return { url, erro, carregando: carregando || (bytes && !url) };
}
