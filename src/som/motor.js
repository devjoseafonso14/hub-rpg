// Motor de som da tela da live (Web Audio). Vários sons ao mesmo tempo, cada um com volume,
// loop, trecho (início e fim) e efeitos na hora (`efeitos.js`; o reverso só no som curto).
//
// - Som curto (efeito, pássaros): vai inteiro pra memória; no loop, o fim já vem misturado com o começo.
//   No modo natural, cada repetição tem volume e pausa diferentes.
// - Som longo (música, ambiente de 10 min): toca aos pedaços, direto do disco; no loop, o fim
//   se mistura com o começo. Com `passa`, em vez de repetir ela se mistura com a próxima da lista.
import { readFileBytes, urlMidia } from "../api";
import { criarCadeia, criarRecursos, espelhar, inverterAmostras, posicaoReal } from "./efeitos";
import { ehCurto, misturaDe } from "./tempo";

const CACHE_MAX = 180; // segundos de som curto guardados na memória
const ENTRADA = 0.6;
const SAIDA = 0.8;
const EMENDA = 3; // mistura do fim com o começo, no loop de som longo
const EMENDA_CURTA = 0.8; // idem, no curto (no máximo 1/8 do trecho, pra não atropelar o ritmo)

/** Trecho que toca, já dentro da duração do arquivo. */
function trecho(som, duracao) {
  const inicio = Math.min(som.inicio ?? 0, Math.max(0, duracao - 0.1));
  const fim = som.fim != null && som.fim > inicio + 0.05 ? Math.min(som.fim, duracao) : duracao;
  return { inicio, fim };
}

/**
 * Cópia do som com o fim do trecho já misturado com o começo. Depois da mistura, o loop volta pro
 * ponto em que o começo parou (`loopStart`), então não tem emenda pra ouvir.
 */
export function costurar(buffer, { inicio, fim }) {
  const taxa = buffer.sampleRate;
  const a = Math.round(inicio * taxa);
  const b = Math.min(Math.round(fim * taxa), buffer.length);
  const n = Math.floor(Math.min(EMENDA_CURTA * taxa, (b - a) / 8));
  const novo = new AudioBuffer({ length: buffer.length, numberOfChannels: buffer.numberOfChannels, sampleRate: taxa });
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const de = buffer.getChannelData(c);
    const para = novo.getChannelData(c);
    para.set(de);
    for (let i = 0; i < n; i++) {
      const x = ((i + 1) / n) * (Math.PI / 2);
      para[b - n + i] = de[b - n + i] * Math.cos(x) + de[a + i] * Math.sin(x);
    }
  }
  return { buffer: novo, loopStart: (a + n) / taxa, loopEnd: b / taxa };
}

/** `proxima(som)`: a música que vem depois, pra quem tem `passa`. */
export function criarMotor({ aoMudar, aoErro, proxima }) {
  const ctx = new AudioContext();
  // segura o pico quando muitos sons somam, pra não estourar
  const saida = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.003, release: 0.25 });
  saida.connect(ctx.destination);
  ctx.onstatechange = () => aoMudar();

  const vozes = new Set(); // { som, fonte } (fonte = null enquanto carrega)
  const sumindo = new Set(); // { env, soltar } das músicas que estão saindo (já fora de `vozes`)
  const cache = new Map(); // "rpg/arquivo" → Promise<AudioBuffer>
  const recursos = criarRecursos(ctx); // impulso do eco e ruído do chiado, feitos uma vez só
  const invertidos = new WeakMap(); // buffer → o mesmo de trás pra frente (some junto com o cache)

  function invertido(buffer) {
    let novo = invertidos.get(buffer);
    if (!novo) {
      novo = new AudioBuffer({ length: buffer.length, numberOfChannels: buffer.numberOfChannels, sampleRate: buffer.sampleRate });
      for (let c = 0; c < buffer.numberOfChannels; c++) novo.copyToChannel(inverterAmostras(buffer.getChannelData(c)), c);
      invertidos.set(buffer, novo);
    }
    return novo;
  }

  function rampa(param, alvo, duracao) {
    const de = param.value;
    const curva = Float32Array.from({ length: 33 }, (_, i) => {
      const x = (i / 32) * (Math.PI / 2);
      return alvo > de ? de + (alvo - de) * Math.sin(x) : alvo + (de - alvo) * Math.cos(x);
    });
    param.cancelScheduledValues(ctx.currentTime);
    param.setValueCurveAtTime(curva, ctx.currentTime, Math.max(0.01, duracao));
  }

  // o ouvido percebe volume em curva, não em linha reta
  const ganhoDe = (som) => (som.volume / 100) ** 2;

  /** Volume da voz e a cadeia de efeitos dela (sem efeito, o volume liga direto na saída). */
  function criarGanho(som) {
    const ganho = new GainNode(ctx, { gain: ganhoDe(som) });
    return [ganho, criarCadeia(ctx, ganho, saida, recursos, som.efeitos)];
  }

  async function carregar(som) {
    const chave = `${som.rpg}/${som.arquivo}`;
    let promessa = cache.get(chave);
    cache.delete(chave); // volta pro fim da fila (o mais antigo sai primeiro)
    promessa ??= readFileBytes(som.rpg, som.arquivo).then((b) => ctx.decodeAudioData(b));
    cache.set(chave, promessa);
    try {
      const buffer = await promessa;
      let total = 0;
      for (const [c, p] of [...cache].reverse()) {
        total += (await p.catch(() => null))?.duration ?? 0;
        if (total > CACHE_MAX && c !== chave) cache.delete(c);
      }
      return buffer;
    } catch (e) {
      cache.delete(chave);
      throw e;
    }
  }

  function tocarCurto(som, buffer, aoAcabar) {
    const [ganho, cadeia] = criarGanho(som);
    let atual = null; // { env, fonte, posicao }
    let parou = false;
    cadeia.comecar();

    // `de` e `posicao()` são sempre tempo real do arquivo; só aqui dentro vira tempo do buffer invertido
    function iniciar(s, de, entrada, espera = 0) {
      const reverso = !!s.efeitos?.reverso;
      const fonteDe = reverso ? invertido(buffer) : buffer;
      const real = trecho(s, buffer.duration);
      const f = reverso ? espelhar(real, buffer.duration) : real;
      const ponto = reverso && de >= 0 ? posicaoReal(de, buffer.duration) : de;
      const base = ponto >= f.inicio && ponto < f.fim ? ponto : f.inicio;
      const quando = ctx.currentTime + espera;
      const natural = s.loop && s.natural;
      const volta = s.loop && !natural ? costurar(fonteDe, f) : null;
      const env = new GainNode(ctx, { gain: entrada || natural ? 0 : 1 });
      const fonte = volta
        ? new AudioBufferSourceNode(ctx, { ...volta, loop: true })
        : new AudioBufferSourceNode(ctx, { buffer: fonteDe });
      fonte.connect(env).connect(ganho);
      if (volta) fonte.start(0, base);
      else fonte.start(quando, base, f.fim - base);
      if (natural) {
        // volume desta repetição, com as pontas suaves pra não estalar
        const volume = 0.55 + Math.random() * 0.45;
        const acaba = quando + f.fim - base;
        const ponta = Math.min(0.03, (f.fim - base) / 4);
        env.gain.setValueAtTime(0, quando);
        env.gain.linearRampToValueAtTime(volume, quando + ponta);
        env.gain.setValueAtTime(volume, acaba - ponta);
        env.gain.linearRampToValueAtTime(0, acaba);
      } else if (entrada) rampa(env.gain, 1, entrada);

      const este = {
        env,
        fonte,
        posicao() {
          let p = base + Math.max(0, ctx.currentTime - quando);
          if (!volta || p < volta.loopEnd) p = Math.min(p, f.fim);
          else p = volta.loopStart + ((p - volta.loopStart) % (volta.loopEnd - volta.loopStart));
          return reverso ? posicaoReal(p, buffer.duration) : p;
        },
      };
      fonte.onended = () => {
        env.disconnect();
        if (este !== atual) return; // foi trocada por outra (mudou o trecho ou o loop)
        if (natural && !parou) return iniciar(som, -1, 0, Math.random() * (som.pausa ?? 0));
        cadeia.soltar();
        aoAcabar();
      };
      atual = este;
    }

    function sair(voz, duracao) {
      rampa(voz.env.gain, 0, duracao);
      voz.fonte.stop(ctx.currentTime + duracao);
    }

    iniciar(som, -1, som.loop ? ENTRADA : 0);
    return {
      posicao: () => atual.posicao(),
      ajustar(novo, antigo) {
        ganho.gain.setTargetAtTime(ganhoDe(novo), ctx.currentTime, 0.02);
        cadeia.trocar(novo.efeitos); // não faz nada se os efeitos não mudaram
        som = novo;
        const mesmos = ["loop", "natural", "inicio", "fim"].every((c) => novo[c] === antigo[c]);
        if (mesmos && !!novo.efeitos?.reverso === !!antigo.efeitos?.reverso) return;
        const velho = atual;
        iniciar(novo, velho.posicao(), 0.05); // continua de onde estava
        sair(velho, 0.05);
      },
      parar() {
        parou = true;
        cadeia.calar(SAIDA);
        sair(atual, SAIDA);
      },
    };
  }

  /** Já abre o arquivo no ponto `de` (padrão: o início do trecho); só toca no `comecar`. */
  function tocarLongo(som, aoAcabar, aoFalhar, de) {
    const [ganho, cadeia] = criarGanho(som);
    let atual = null;
    let proximo = abrir(de);
    let seguinte = null; // próxima música da lista, pronta pra entrar
    let passagem = null; // relógio da passagem
    let acabou = false;

    function abrir(de) {
      const el = new Audio();
      const env = new GainNode(ctx, { gain: 0 });
      const t = { el, env };
      el.crossOrigin = "anonymous";
      el.preload = "auto";
      el.onloadedmetadata = () => (el.currentTime = de < el.duration ? de : trecho(som, el.duration).inicio);
      el.ontimeupdate = () => t === atual && conferir();
      el.onended = () => t === atual && (som.passa ? passar(0.05) : som.loop ? trocar(0.05) : terminar(0.05));
      el.onerror = () => {
        if (acabou) return;
        terminar(0.05);
        aoFalhar();
      };
      el.src = urlMidia(som.rpg, som.arquivo);
      ctx.createMediaElementSource(el).connect(env).connect(ganho);
      return t;
    }

    function entrar(t, duracao) {
      atual = t;
      t.el.play().catch(() => {}); // arquivo ruim cai no onerror
      rampa(t.env.gain, 1, duracao);
    }

    function sair(t, duracao) {
      if (!t) return;
      rampa(t.env.gain, 0, duracao);
      const saida = {
        env: t.env,
        soltar() {
          if (!sumindo.delete(saida)) return; // já foi solto
          clearTimeout(relogio);
          t.el.onerror = null;
          t.el.pause();
          t.el.removeAttribute("src");
          t.el.load(); // solta o arquivo
          t.env.disconnect();
        },
      };
      sumindo.add(saida);
      const relogio = setTimeout(saida.soltar, duracao * 1000 + 50);
    }

    function trocar(duracao) {
      const velho = atual;
      entrar(proximo ?? abrir(), duracao);
      proximo = null;
      sair(velho, duracao);
    }

    function terminar(duracao) {
      if (acabou) return;
      acabou = true;
      cadeia.calar(duracao);
      sair(atual, duracao);
      sair(proximo, 0);
      clearTimeout(passagem);
      seguinte?.parar();
      atual = proximo = seguinte = null;
      setTimeout(cadeia.soltar, duracao * 1000 + 100);
      aoAcabar();
    }

    // a próxima entra enquanto esta sai
    function passar(duracao, alvo = proxima(som)) {
      if (acabou) return;
      if (seguinte?.som !== alvo) {
        seguinte?.parar(); // a lista mudou depois de preparar
        seguinte = alvo && preparar(alvo, som.entra);
      }
      const entra = seguinte;
      seguinte = null;
      terminar(duracao);
      entra?.comecar(duracao);
    }

    function conferirPassagem() {
      const { duration, currentTime } = atual.el;
      const mistura = misturaDe(som, duration);
      const limite = duration - mistura;
      // ponto que já tinha ficado pra trás quando ela entrou não vale: passa no fim
      const ponto = som.fim > (de ?? som.inicio ?? 0) ? Math.min(som.fim, limite) : limite;
      const resta = ponto - currentTime;
      const alvo = resta < 5 && !seguinte ? proxima(som) : null;
      if (alvo) seguinte = preparar(alvo, som.entra);
      clearTimeout(passagem);
      if (resta < 0.6) passagem = setTimeout(passar, resta * 1000, mistura);
    }

    // roda ~4 vezes por segundo enquanto toca
    function conferir() {
      if (som.passa) return conferirPassagem();
      const { inicio, fim } = trecho(som, atual.el.duration);
      const resta = fim - atual.el.currentTime;
      if (som.loop) {
        const emenda = Math.min(EMENDA, (fim - inicio) / 4);
        if (resta < emenda + 5 && !proximo) proximo = abrir(); // deixa o começo pronto
        if (resta <= emenda) trocar(emenda);
      } else if (resta <= 0.3 && fim < atual.el.duration) {
        terminar(Math.max(0.05, resta));
      }
    }

    return {
      comecar(duracao) {
        if (acabou) return;
        cadeia.comecar();
        entrar(proximo ?? abrir(de), duracao);
        proximo = null;
      },
      posicao: () => atual?.el.currentTime ?? 0,
      /** Passa pra próxima já, de onde está (a mistura cabe no que resta da música). */
      passarAgora() {
        if (acabou || !atual) return;
        const alvo = proxima(som);
        if (!alvo || alvo.id === som.id) return; // nenhuma outra livre
        const { duration, currentTime } = atual.el;
        const fim = som.passa ? duration : trecho(som, duration).fim; // com `passa`, o fim é o "Passa em"
        // a rampa acaba um pouco antes do fim, pra não estalar se o arquivo terminar junto
        passar(misturaDe(som, duration, fim - currentTime - 0.1), alvo);
      },
      ajustar(novo, antigo) {
        ganho.gain.setTargetAtTime(ganhoDe(novo), ctx.currentTime, 0.02);
        cadeia.trocar(novo.efeitos); // o reverso não vale no longo (toca aos pedaços do disco)
        som = novo;
        if (novo.inicio !== antigo.inicio && proximo) {
          sair(proximo, 0); // o começo mudou: prepara de novo
          proximo = null;
        }
      },
      parar: () => terminar(SAIDA),
    };
  }

  function novaVoz(som) {
    const voz = {
      som,
      fonte: null,
      morta: false,
      acabou() {
        voz.morta = true;
        if (vozes.delete(voz)) aoMudar();
      },
      falhou() {
        voz.acabou();
        aoErro(`Não deu pra tocar “${som.nome}”. O arquivo sumiu ou o formato não é aceito.`);
      },
    };
    return voz;
  }

  /** Deixa uma música aberta no ponto em que vai entrar. */
  function preparar(som, de) {
    const voz = novaVoz(som);
    voz.fonte = tocarLongo(som, voz.acabou, voz.falhou, de ?? undefined);
    return {
      som,
      parar: () => voz.fonte.parar(),
      comecar(duracao) {
        if (voz.morta) return;
        // já estava tocando por fora: não toca duas vezes
        if ([...vozes].some((v) => v.som.id === som.id)) return voz.fonte.parar();
        vozes.add(voz);
        voz.fonte.comecar(duracao);
        aoMudar();
      },
    };
  }

  /** `som.de`: começa deste segundo (só música). */
  async function tocar(som) {
    const voz = novaVoz(som);
    vozes.add(voz);
    aoMudar();
    if (!ehCurto(som)) {
      voz.fonte = tocarLongo(som, voz.acabou, voz.falhou, som.de);
      return voz.fonte.comecar(ENTRADA);
    }
    try {
      const buffer = await carregar(som);
      if (vozes.has(voz)) voz.fonte = tocarCurto(voz.som, buffer, voz.acabou);
    } catch {
      voz.falhou();
    }
  }

  function parar(id) {
    // parar tudo cala também quem está sumindo numa passagem e já solta o arquivo
    // (antes de pôr os outros pra sair, que saem com a rampa de sempre)
    if (id === undefined) {
      for (const s of [...sumindo]) {
        rampa(s.env.gain, 0, 0.1);
        setTimeout(s.soltar, 150);
      }
    }
    for (const voz of [...vozes]) {
      if (id !== undefined && voz.som.id !== id) continue;
      vozes.delete(voz);
      voz.fonte?.parar();
    }
    aoMudar();
  }

  return {
    tocar,
    parar,
    pararTudo: () => parar(),
    /** Passa a música `id` pra próxima da lista agora. Outra cópia dela tocando só sai. */
    passarAgora(id) {
      const [primeira, ...outras] = [...vozes].filter((v) => v.som.id === id && v.fonte?.passarAgora);
      if (!primeira) return;
      primeira.fonte.passarAgora();
      if (!primeira.morta) return; // não passou
      for (const voz of outras) {
        vozes.delete(voz);
        voz.fonte.parar();
      }
      aoMudar();
    },
    ajustar(som) {
      for (const voz of vozes) {
        if (voz.som.id !== som.id) continue;
        voz.fonte?.ajustar(som, voz.som);
        voz.som = som;
      }
    },
    /** O que está tocando: [{ id, nome, posicao }], sem repetir o mesmo som. */
    tocando: () => [
      ...new Map(
        [...vozes].map((v) => [v.som.id, { id: v.som.id, nome: v.som.nome, posicao: v.fonte?.posicao() ?? 0 }]),
      ).values(),
    ],
    bloqueado: () => ctx.state === "suspended",
    liberar: () => ctx.resume(),
    esquecerArquivos: () => cache.clear(),
    fechar() {
      parar();
      ctx.onstatechange = null;
      ctx.close();
    },
  };
}
