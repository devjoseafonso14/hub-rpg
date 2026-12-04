import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { openWindow } from "../api";
import { abrirCanal } from "./canal";

const FECHADA = { aberta: false, tocando: [], bloqueado: false };

/** Lado da mesa na conversa com a tela da live. `fundo` é mandado quando ela abre. */
export function useLive(fundo) {
  const [live, setLive] = useState(FECHADA);
  const [erro, setErro] = useState(null);
  const canal = useRef(null);
  const fundoAtual = useRef(fundo);
  fundoAtual.current = fundo;
  const aberta = useRef(false);
  const espera = useRef([]); // sons clicados com a live fechada: tocam quando ela abrir

  useEffect(() => {
    const fechou = () => {
      aberta.current = false;
      setLive(FECHADA);
    };
    const c = abrirCanal((m) => {
      if (m.t === "pronta") {
        c.postMessage({ t: "fundo", fundo: fundoAtual.current });
        for (const som of espera.current.splice(0)) c.postMessage({ t: "tocar", som });
      } else if (m.t === "estado") {
        aberta.current = true;
        setLive({ aberta: true, tocando: m.tocando, bloqueado: m.bloqueado });
      } else if (m.t === "erro") setErro(m.texto);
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

  return { ...live, erro, limparErro: () => setErro(null), abrir, enviar, tocar };
}
