import { useEffect, useLayoutEffect, useRef, useState } from "react";
import BotaoIcone from "./BotaoIcone";
import Icone from "./Icone";

// popover nativo põe o menu por cima de tudo (não é cortado por painel nem cartão); sem ele, div fixa
const TEM_POPOVER = typeof HTMLElement !== "undefined" && Object.prototype.hasOwnProperty.call(HTMLElement.prototype, "popover");

/**
 * Menu "⋯": botão de três pontos que abre uma lista de ações.
 * itens = [{ rotulo, icone?, aoClicar, desativado?, marcado? }]. `marcado` (true/false) vira caixinha.
 * Fecha com Esc, clique fora, Tab, rolagem fora dele ou escolhendo. Os ouvintes só existem aberto.
 * `aoEscolher(item)` (opcional) roda depois do item: quem chama decide pra onde vai o foco.
 */
export default function Menu({ rotulo, itens, className = "", marcado = false, aoEscolher }) {
  const [aberto, setAberto] = useState(false);
  const botao = useRef(null);
  const lista = useRef(null);

  const itensDom = () => [...(lista.current?.querySelectorAll('[role^="menuitem"]:not(:disabled)') ?? [])];

  // abre: mostra, mede e põe no lugar (embaixo do botão; sem lugar, em cima), dentro da janela
  useLayoutEffect(() => {
    const el = lista.current;
    if (!aberto || !el) return;
    if (TEM_POPOVER) {
      try {
        el.showPopover();
      } catch {
        /* já aberto */
      }
    }
    const b = botao.current.getBoundingClientRect();
    const m = el.getBoundingClientRect();
    const folga = 8;
    let top = b.bottom + 4;
    if (top + m.height > window.innerHeight - folga) top = Math.max(folga, b.top - 4 - m.height);
    const left = Math.min(Math.max(folga, b.right - m.width), window.innerWidth - folga - m.width);
    el.style.top = `${top}px`;
    el.style.left = `${Math.max(folga, left)}px`;
    itensDom()[0]?.focus();
    return () => {
      if (TEM_POPOVER) {
        try {
          el.hidePopover();
        } catch {
          /* já fechado */
        }
      }
    };
  }, [aberto]);

  // ouvintes só com o menu aberto; saem ao fechar ou se o dono sumir
  useEffect(() => {
    if (!aberto) return;
    const fora = (e) => {
      if (!lista.current?.contains(e.target) && !botao.current?.contains(e.target)) setAberto(false);
    };
    const tecla = (e) => {
      if (e.key !== "Escape") return;
      // em captura e parado aqui: o Esc não fecha a janelinha nem a live junto
      e.preventDefault();
      e.stopPropagation();
      setAberto(false);
      botao.current?.querySelector("button")?.focus();
    };
    const rolou = (e) => {
      if (!lista.current?.contains(e.target)) setAberto(false);
    };
    const fechar = () => setAberto(false);
    document.addEventListener("pointerdown", fora, true);
    window.addEventListener("keydown", tecla, true);
    window.addEventListener("scroll", rolou, true);
    window.addEventListener("resize", fechar);
    return () => {
      document.removeEventListener("pointerdown", fora, true);
      window.removeEventListener("keydown", tecla, true);
      window.removeEventListener("scroll", rolou, true);
      window.removeEventListener("resize", fechar);
    };
  }, [aberto]);

  function teclas(e) {
    const todos = itensDom();
    const i = todos.indexOf(document.activeElement);
    const ir = (n) => {
      e.preventDefault();
      todos[(n + todos.length) % todos.length]?.focus();
    };
    if (e.key === "ArrowDown") ir(i + 1);
    else if (e.key === "ArrowUp") ir(i - 1);
    else if (e.key === "Home") ir(0);
    else if (e.key === "End") ir(todos.length - 1);
    else if (e.key === "Tab") setAberto(false);
  }

  function escolher(item) {
    setAberto(false);
    item.aoClicar();
    if (aoEscolher) aoEscolher(item);
    else botao.current?.querySelector("button")?.focus();
  }

  return (
    <>
      <span ref={botao} className="menu-ancora">
        <BotaoIcone
          icone="ajustes"
          rotulo={rotulo}
          className={`${className} ${marcado ? "som-opcao-ligada" : ""}`.trim()}
          aria-haspopup="menu"
          aria-expanded={aberto}
          onClick={() => setAberto(!aberto)}
        />
      </span>
      {aberto && (
        <div
          ref={lista}
          role="menu"
          aria-label={rotulo}
          className={TEM_POPOVER ? "menu" : "menu menu-aberto"}
          popover={TEM_POPOVER ? "manual" : undefined}
          onKeyDown={teclas}
        >
          {itens.map((item) => {
            const caixa = typeof item.marcado === "boolean";
            return (
              <button
                key={item.rotulo}
                type="button"
                role={caixa ? "menuitemcheckbox" : "menuitem"}
                aria-checked={caixa ? item.marcado : undefined}
                className="menu-item"
                disabled={item.desativado}
                tabIndex={-1}
                onClick={() => escolher(item)}
              >
                {caixa ? (
                  item.marcado ? <Icone nome="certo" /> : <span className="menu-vao" />
                ) : item.icone ? (
                  <Icone nome={item.icone} />
                ) : (
                  <span className="menu-vao" />
                )}
                {item.rotulo}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
