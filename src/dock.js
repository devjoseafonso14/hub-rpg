// Comum às telas com painéis (layout aberto e mesa de som).
import { themeDark } from "dockview-react";
import "dockview-react/dist/styles/dockview.css";

export const tema = { ...themeDark, className: `${themeDark.className} hub-dock` };

/**
 * Abre um site num painel (component "site"), ou traz pra frente se já estiver aberto.
 * `position`: onde abrir (padrão: aba na área ativa).
 */
export function abrirSite(api, { url, nome }, position) {
  const existente = api.panels.find((p) => p.params?.url === url);
  if (existente) return existente.api.setActive();
  novoSite(api, { url, nome }, position);
}

/** Aba nova pedida por um site (link que abre em outra aba): fica do lado dele. O nome vem da página. */
export function abrirAba(api, url, doPainel) {
  const nome = new URL(url).hostname.replace(/^www\./, "");
  novoSite(api, { url, nome, nomeDaPagina: true }, { referencePanel: doPainel, direction: "within" });
}

function novoSite(api, params, position) {
  api.addPanel({ id: `site-${crypto.randomUUID()}`, component: "site", title: params.nome, params, position });
}

/** Abre o painel de combate (um por layout), ou traz pra frente se já estiver aberto. */
export function abrirCombate(api) {
  const painel = api.getPanel("combate");
  if (painel) return painel.api.setActive();
  api.addPanel({ id: "combate", component: "combate", title: "Combate", params: { fichas: [], vez: null, rodada: 1 } });
}
