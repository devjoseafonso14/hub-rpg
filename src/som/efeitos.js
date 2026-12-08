// Efeitos na hora (abafado, chiado, eco e reverso), ligados entre o volume de cada som e a saída.
// Sem efeito ligado, o volume vai direto pra saída, como sempre: nenhum nó a mais.
//
// As contas puras (espelhar, posicaoReal, inverterAmostras, preencherImpulso) não usam o navegador
// e são testadas no Node (`efeitos.test.js`).

export const EFEITOS = ["reverso", "abafado", "chiado", "eco"];

const TROCA = 0.03; // segundos da troca entre uma montagem e outra (sem estalo)
const CAUDA = 3; // o eco que já estava no ar termina sozinho em até ~3 s
const ECO = 2.5; // tamanho do eco, em segundos
const RUIDO = 2; // segundos do chiado de fundo (toca em loop)
const NIVEL_RUIDO = 0.025;
const MOLHADO = 0.5;

/** Trecho do som visto no buffer invertido. Espelhar duas vezes volta ao original. */
export const espelhar = ({ inicio, fim }, duracao) => ({ inicio: duracao - fim, fim: duracao - inicio });

/** Posição no buffer invertido ↔ tempo real do arquivo (a conta é a mesma nos dois sentidos). */
export const posicaoReal = (p, duracao) => duracao - p;

/** Cópia das amostras de trás pra frente. */
export const inverterAmostras = (dados) => Float32Array.from(dados).reverse();

/** Enche os canais com ruído que cai em curva até zero: o "impulso" do eco, sem arquivo. */
export function preencherImpulso(canais, taxa, segundos) {
  const n = Math.min(Math.round(taxa * segundos), ...canais.map((c) => c.length));
  for (const canal of canais) {
    for (let i = 0; i < n; i++) {
      const t = i / taxa;
      canal[i] = (Math.random() * 2 - 1) * Math.exp((-5 * t) / segundos) * (1 - i / n);
    }
  }
}

/** Os efeitos que passam pela cadeia (o reverso é do motor), numa chave comparável pelo valor. */
const chaveDe = (efeitos) => ["abafado", "chiado", "eco"].filter((e) => efeitos?.[e]).join(",");

/** Impulso do eco, ruído do chiado e curva de saturação: feitos uma vez por motor, só quando usados. */
export function criarRecursos(ctx) {
  let impulso = null;
  let ruido = null;
  let curva = null;
  return {
    impulso() {
      if (!impulso) {
        const taxa = ctx.sampleRate;
        impulso = new AudioBuffer({ length: Math.round(taxa * ECO), numberOfChannels: 2, sampleRate: taxa });
        preencherImpulso([impulso.getChannelData(0), impulso.getChannelData(1)], taxa, ECO);
      }
      return impulso;
    },
    ruido() {
      if (!ruido) {
        const taxa = ctx.sampleRate;
        ruido = new AudioBuffer({ length: Math.round(taxa * RUIDO), numberOfChannels: 1, sampleRate: taxa });
        const dados = ruido.getChannelData(0);
        for (let i = 0; i < dados.length; i++) dados[i] = Math.random() * 2 - 1;
      }
      return ruido;
    },
    curva() {
      curva ??= Float32Array.from({ length: 1025 }, (_, i) => {
        const x = (i / 512 - 1) * 2.5;
        return Math.tanh(x) / Math.tanh(2.5);
      });
      return curva;
    },
  };
}

/**
 * Cadeia de efeitos de uma voz: `ganho → [efeitos] → saida`. Não mexe no `ganho` (é o volume do mestre).
 * Cada montagem tem sua própria ponte; trocar de efeitos é um crossfade curto entre a ponte velha e a nova.
 */
export function criarCadeia(ctx, ganho, saida, recursos, efeitos) {
  let atual = null; // montagem ligada, ou null = ganho direto na saída
  let chave = chaveDe(efeitos);
  let tocando = false;
  let solto = false;
  let ruido = null; // { fonte, nivel } do chiado

  function linear(param, alvo, duracao) {
    const t = ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(alvo, t + duracao);
  }

  function montar(c, volume) {
    const ponte = new GainNode(ctx, { gain: volume });
    const nos = [ponte];
    let ultimo = ponte;
    const ligar = (no) => {
      ultimo.connect(no);
      nos.push(no);
      ultimo = no;
    };
    const tem = c.split(",");
    // ordem fixa: abafado → chiado → eco (o eco por último, como num lugar de verdade)
    if (tem.includes("abafado")) ligar(new BiquadFilterNode(ctx, { type: "lowpass", frequency: 600, Q: 0.7 }));
    if (tem.includes("chiado")) {
      ligar(new BiquadFilterNode(ctx, { type: "highpass", frequency: 400, Q: 0.7 }));
      ligar(new BiquadFilterNode(ctx, { type: "lowpass", frequency: 3000, Q: 0.7 }));
      ligar(new WaveShaperNode(ctx, { curve: recursos.curva(), oversample: "2x" }));
    }
    ultimo.connect(saida);
    const eco = tem.includes("eco");
    if (eco) {
      const convolver = new ConvolverNode(ctx, { buffer: recursos.impulso() });
      const molhado = new GainNode(ctx, { gain: MOLHADO });
      ultimo.connect(convolver).connect(molhado).connect(saida);
      nos.push(convolver, molhado);
    }
    ganho.connect(ponte);
    return { ponte, nos, eco, chave: c };
  }

  function desligar(m) {
    try {
      ganho.disconnect(m.ponte);
    } catch {
      // o ganho já foi desligado de tudo (o som acabou)
    }
    for (const no of m.nos) no.disconnect();
  }

  /** Tira a montagem: desce a ponte e solta os nós depois (com eco, só quando a cauda acabar). */
  function aposentar(m) {
    linear(m.ponte.gain, 0, TROCA);
    setTimeout(() => desligar(m), (TROCA + (m.eco ? CAUDA : 0)) * 1000 + 20);
  }

  function calarRuido(duracao) {
    if (!ruido) return;
    const { fonte, nivel } = ruido;
    ruido = null;
    linear(nivel.gain, 0, duracao);
    fonte.onended = () => nivel.disconnect();
    fonte.stop(ctx.currentTime + duracao);
  }

  // o chiado de fundo só toca com o chiado ligado e o som tocando de fato
  function conferirRuido() {
    const quer = tocando && !solto && chave.split(",").includes("chiado");
    if (quer && !ruido) {
      const fonte = new AudioBufferSourceNode(ctx, { buffer: recursos.ruido(), loop: true });
      const nivel = new GainNode(ctx, { gain: 0 });
      fonte.connect(nivel).connect(ganho); // passa pelo volume do som
      fonte.start();
      linear(nivel.gain, NIVEL_RUIDO, TROCA);
      ruido = { fonte, nivel };
    } else if (!quer) calarRuido(TROCA);
  }

  if (chave) atual = montar(chave, 1);
  else ganho.connect(saida);

  return {
    trocar(novos) {
      const nova = chaveDe(novos);
      if (solto || nova === chave) return;
      chave = nova;
      if (!atual) {
        // sai do direto: no lugar, uma ponte sem efeito com volume cheio (som idêntico, sem estalo)
        atual = montar("", 1);
        ganho.disconnect(saida);
      }
      const velha = atual;
      atual = montar(nova, 0);
      linear(atual.ponte.gain, 1, TROCA);
      aposentar(velha);
      conferirRuido();
      if (!nova) {
        // ao fim da troca pra "nenhum", volta o ganho direto na saída e nenhuma ponte fica
        const vazia = atual;
        setTimeout(() => {
          if (solto || atual !== vazia) return;
          ganho.connect(saida);
          desligar(vazia);
          atual = null;
        }, TROCA * 1000 + 20);
      }
    },
    /** O som começou a tocar de fato (não na pré-carga). */
    comecar() {
      tocando = true;
      conferirRuido();
    },
    /** O som está saindo: o chiado de fundo sai junto, na mesma rampa. */
    calar(duracao) {
      tocando = false;
      calarRuido(duracao);
    },
    /** O som acabou: solta tudo (com eco, depois da cauda). Chamar de novo não faz nada. */
    soltar() {
      if (solto) return;
      solto = true;
      tocando = false;
      calarRuido(0.05);
      const m = atual;
      atual = null;
      setTimeout(() => {
        ganho.disconnect();
        if (!m) return;
        if (m.eco) setTimeout(() => desligar(m), CAUDA * 1000);
        else desligar(m);
      }, 60);
    },
  };
}
