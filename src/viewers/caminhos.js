// Ajudantes de caminho relativo (sempre com "/"), pros links entre arquivos.

/** Nome sem pasta e sem extensão: "reinos/norte/01-vila.md" → "01-vila". */
export function nomeBase(caminho) {
  const arquivo = caminho.split("/").pop() ?? caminho;
  const ponto = arquivo.lastIndexOf(".");
  return ponto > 0 ? arquivo.slice(0, ponto) : arquivo;
}

export function extensao(caminho) {
  const arquivo = caminho.split("/").pop() ?? "";
  const ponto = arquivo.lastIndexOf(".");
  return ponto > 0 ? arquivo.slice(ponto + 1).toLowerCase() : "";
}

/**
 * Resolve um link de markdown relativo ao arquivo atual.
 * Devolve o caminho dentro do RPG, ou null se for link externo, âncora ou sair do RPG.
 * (O Rust valida de novo de qualquer jeito.)
 */
export function resolverLink(atual, href) {
  if (!href || href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("/")) {
    return null;
  }
  let alvo;
  try {
    alvo = decodeURIComponent(href.split("#")[0].split("?")[0]);
  } catch {
    return null;
  }
  const partes = atual.split("/").slice(0, -1);
  for (const parte of alvo.replace(/\\/g, "/").split("/")) {
    if (parte === "" || parte === ".") continue;
    if (parte === "..") {
      if (partes.length === 0) return null;
      partes.pop();
    } else {
      partes.push(parte);
    }
  }
  return partes.length ? partes.join("/") : null;
}
