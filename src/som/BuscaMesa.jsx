import { useEffect, useRef, useState } from "react";
import { procurarAcoes } from "../busca/acoes";
import { Modal } from "../components/Dialogo";
import Icone from "../components/Icone";

const MAX = 8;

/**
 * Ctrl+K na mesa de som: uma caixinha que acha e faz ações (ver `busca/acoes.js`).
 * `fixas`: as de sempre (aparecem com o campo vazio); `sons`: tocar/parar cada som (só com termo).
 * Aqui não há arquivos, então Enter faz a primeira ação habilitada. Fazer uma fecha a caixinha antes.
 */
export default function BuscaMesa({ fixas, sons, aoFechar }) {
  const [termo, setTermo] = useState("");
  const campo = useRef(null);
  useEffect(() => campo.current?.focus(), []);

  const achadas = termo.trim() ? procurarAcoes([...fixas, ...sons], termo, MAX) : fixas;
  const fazer = (acao) => {
    if (!acao || acao.desabilitada) return;
    aoFechar();
    acao.fazer();
  };

  // ↑/↓ andam entre o campo e os resultados
  const teclas = (e) => {
    if (e.key === "Enter" && e.target === campo.current) {
      e.preventDefault();
      fazer(achadas.find((a) => !a.desabilitada));
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const todos = [campo.current, ...e.currentTarget.querySelectorAll(".busca-item:not(:disabled)")];
    const i = todos.indexOf(document.activeElement);
    const alvo = e.key === "ArrowDown" ? todos[Math.min(i + 1, todos.length - 1)] : todos[Math.max(i - 1, 0)];
    alvo?.focus();
  };

  return (
    <Modal titulo="Ações da mesa" aoCancelar={aoFechar}>
      <div className="busca-mesa" onKeyDown={teclas}>
        <input
          ref={campo}
          className="campo"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Tocar um som, parar tudo, abrir a live…"
          aria-label="Procurar ação"
        />
        <ul className="busca-lista" aria-live="polite">
          {achadas.length === 0 && <li className="apagado">Nenhuma ação com esse nome.</li>}
          {achadas.map((a) => (
            <li key={a.id}>
              <button className="busca-item busca-acao" onClick={() => fazer(a)} disabled={a.desabilitada} title={a.dica}>
                <span className="busca-nome">
                  <Icone nome={a.icone} />
                  {a.nome}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
