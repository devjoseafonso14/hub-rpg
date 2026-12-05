import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { closeSitePanel, navigateSitePanel, openSitePanel, placeSitePanel } from "../api";
import { abrirAba } from "../dock";

/** O retângulo está livre (nada do HUB, como um diálogo ou menu, por cima dele)? */
function livre(el, r) {
  const pontos = [
    [0.5, 0.5],
    [0.05, 0.05],
    [0.95, 0.05],
    [0.05, 0.95],
    [0.95, 0.95],
  ];
  return pontos.every(([x, y]) => el.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)));
}

/**
 * Site num painel. O site é um navegador de verdade que flutua por cima da janela, então aqui a
 * gente diz onde ele fica e esconde quando a aba sai da frente, ao arrastar painéis e quando um
 * diálogo abre. Escondido, continua rodando (e tocando).
 */
export default function PainelSite({ params, api, containerApi }) {
  const { url, nome, nomeDaPagina } = params;
  const caixa = useRef(null);
  const idAtual = useRef(null);
  const [erro, setErro] = useState(null);

  useEffect(() => {
    const id = crypto.randomUUID();
    idAtual.current = id;
    let aberto = false;
    let mexendo = false; // arrastando aba ou redimensionando
    let ocupado = false;
    let fechado = false;
    let ultima = null;

    async function conferir() {
      const el = caixa.current;
      if (ocupado || fechado || !el) return;
      const r = el.getBoundingClientRect();
      const visivel = !mexendo && el.isConnected && r.width > 40 && r.height > 40 && livre(el, r);
      const area = visivel ? { x: r.x, y: r.y, largura: r.width, altura: r.height } : null;
      const chave = JSON.stringify(area);
      if (chave === ultima || (!area && !aberto)) return;
      ocupado = true;
      ultima = chave;
      try {
        if (aberto) await placeSitePanel(id, area);
        else {
          aberto = true;
          await openSitePanel(id, url, area);
        }
      } catch (e) {
        setErro(String(e));
        fechado = true;
      }
      ocupado = false;
      if (fechado) closeSitePanel(id).catch(() => {});
    }
    const relogio = setInterval(conferir, 60);

    const mexer = (valor) => () => {
      mexendo = valor;
      conferir();
    };
    const comecar = mexer(true);
    const acabar = mexer(false);
    const apertou = (e) => e.target.closest?.(".dv-sash") && comecar();
    // pointermove sem botão apertado: o arrasto acabou (dragend se perde se a aba sai da página)
    const moveu = (e) => mexendo && !e.buttons && acabar();
    const escutas = [
      ["dragstart", comecar],
      ["dragend", acabar],
      ["drop", acabar],
      ["pointerdown", apertou],
      ["pointerup", acabar],
      ["pointermove", moveu],
    ];
    for (const [evento, fn] of escutas) window.addEventListener(evento, fn, true);
    return () => {
      clearInterval(relogio);
      for (const [evento, fn] of escutas) window.removeEventListener(evento, fn, true);
      fechado = true;
      if (aberto && !ocupado) closeSitePanel(id).catch(() => {});
    };
  }, [url]);

  useEffect(() => {
    let ultima = 0;
    const aba = listen("hub://nova-aba", ({ payload }) => {
      // propaganda que abre várias de uma vez: só a primeira entra
      if (payload.painel !== idAtual.current || Date.now() - ultima < 500) return;
      ultima = Date.now();
      abrirAba(containerApi, payload.texto, api.id);
    });
    const titulo = listen("hub://titulo-do-site", ({ payload }) => {
      if (nomeDaPagina && payload.painel === idAtual.current && payload.texto) api.setTitle(payload.texto);
    });
    return () => [aba, titulo].forEach((parar) => parar.then((f) => f()));
  }, [api, containerApi, nomeDaPagina]);

  const navegar = (acao) => () => navigateSitePanel(idAtual.current, acao).catch(() => {});
  return (
    <div className="site-painel">
      <div className="site-barra">
        <button onClick={navegar("voltar")} title="Voltar" aria-label="Voltar">←</button>
        <button onClick={navegar("avancar")} title="Avançar" aria-label="Avançar">→</button>
        <button onClick={navegar("recarregar")} title="Recarregar" aria-label="Recarregar">↻</button>
      </div>
      <div className="site-area" ref={caixa}>
        {erro ? <p className="aviso-erro">Não deu pra abrir {nome}: {erro}</p> : <p className="apagado">{nome}</p>}
      </div>
    </div>
  );
}
