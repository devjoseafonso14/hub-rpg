import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { openWindow } from "../api";
import { abrirCanal } from "./canal";

const FECHADA = { aberta: false, tocando: [], bloqueado: false, esperando: null, emAbertura: false };

/** Lado da mesa na conversa com a tela da live. `fundo` e `filas` são mandados quando ela abre. */
export function useLive(fundo, filas) {
  const [live, setLive] = useState(FECHADA);
  const [erro, setErro] = useState(null);
  const canal = useRef(null);
  const fundoAtual = useRef(fundo);
  fundoAtual.current = fundo;
  const filasAtuais = useRef(filas);
  filasAtuais.current = filas;
  const aberta = useRef(false);
  const espera = useRef([]); // sons clicados com a live fechada: tocam quando ela abrir
  const aberturaEspera = useRef(null); // "Começar a live" com a live fechada: sai quando ela abrir
  const emAbertura = useRef(false);

  useEffect(() => {
    const fechou = () => {
      aberta.current = false;
      espera.current = [];
      aberturaEspera.current = null;
      emAbertura.current = false;
      setLive(FECHADA);
    };
    const mandarAbertura = () => {
      const m = aberturaEspera.current;
      aberturaEspera.current = null;
      emAbertura.current = true;
      c.postMessage(m);
      setLive((l) => ({ ...l, emAbertura: true }));
    };
    const c = abrirCanal((m) => {
      if (m.t === "pronta") {
        // com abertura esperando, ela entra no lugar do fundo (nada de imagem antiga piscando)
        if (aberturaEspera.current) mandarAbertura();
        else c.postMessage({ t: "fundo", fundo: fundoAtual.current });
        c.postMessage({ t: "filas", filas: filasAtuais.current });
        for (const som of espera.current.splice(0)) c.postMessage({ t: "tocar", som });
      } else if (m.t === "estado") {
        aberta.current = true;
        setLive((l) => ({ ...l, aberta: true, tocando: m.tocando, bloqueado: m.bloqueado }));
        if (aberturaEspera.current) mandarAbertura(); // a live já estava aberta (a mesa não sabia)
      } else if (m.t === "aberturaAcabou") {
        emAbertura.current = false;
        setLive((l) => ({ ...l, emAbertura: false }));
      } else if (m.t === "esperando") setLive((l) => ({ ...l, esperando: m.arquivo }));
      else if (m.t === "erro") setErro(m.texto);
      else if (m.t === "tchau") fechou();
    });
    canal.current = c;
    c.postMessage({ t: "oi" });
    const parar = listen("hub://live-fechou", fechou);
    return () => {
      c.close();
      parar.then((f) => f()).catch(() => {});
    };
  }, []);

  useEffect(() => canal.current.postMessage({ t: "filas", filas }), [filas]);

  const abrir = useCallback(() => openWindow("live").catch((e) => setErro(String(e))), []);
  const enviar = useCallback((m) => canal.current?.postMessage(m), []);
  const tocar = useCallback(
    (som) => {
      if (aberta.current) return enviar({ t: "tocar", som });
      espera.current.push(som);
      abrir();
    },
    [abrir, enviar],
  );

  /** Começa a abertura (`{ t: "abertura", ... }`); com a live fechada, abre e manda quando ela ficar pronta. Uma de cada vez. */
  const comecarAbertura = useCallback(
    (m) => {
      if (emAbertura.current) return false;
      // já esperando a live abrir: troca a que espera (uma só) e pede a janela de novo
      if (aberta.current) {
        emAbertura.current = true;
        enviar(m);
        setLive((l) => ({ ...l, emAbertura: true }));
      } else {
        aberturaEspera.current = m;
        abrir();
      }
      return true;
    },
    [abrir, enviar],
  );

  return { ...live, erro, limparErro: () => setErro(null), abrir, enviar, tocar, comecarAbertura };
}
