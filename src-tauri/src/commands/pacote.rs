//! Exportar e importar num `.json` só o que o mestre montou no HUB: layouts, listas da mesa de som,
//! sites favoritos, portraits da live e a cor do RPG. Serve de backup, pra levar pra outro PC ou pra mandar pra alguém.
//!
//! O arquivo pode vir de outra pessoa, então nada dele é gravado antes de [`conferir`] passar:
//! tamanho, versão, caminhos só dentro do RPG e sites só de fora (`http(s)`).
//! Importar nunca apaga nem substitui: o que já existe igual é pulado, e nome repetido ganha ` (1)`.
//! O seletor de arquivo roda no Rust: o front nunca manda um caminho do PC pra cá.

use super::{dados, layouts, site};
use crate::error::{HubError, HubResult};
use crate::{nomes, paths};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use std::collections::{BTreeSet, HashMap};
use std::net::{IpAddr, Ipv4Addr};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Url;
use tauri_plugin_dialog::DialogExt;

const VERSAO: u64 = 1;
const MAX_BYTES: u64 = 10 * 1024 * 1024;
const MAX_ITENS: usize = 500;
/// Tamanho máximo do endereço de um link de imagem ou vídeo.
const MAX_URL: usize = 2000;

/// Até quantos portraits e arranjos (o mesmo limite de `src/som/portraits.js`).
const MAX_PORTRAITS: usize = 50;
/// Molduras ligadas ao mesmo tempo num arranjo.
const MAX_LIGADAS: usize = 6;
/// Menor largura/altura de uma moldura, em % da tela da live.
const MINIMO: f64 = 5.0;

/// O que entra no arquivo (ao exportar) ou no RPG (ao importar).
/// `links_camera`: os links das câmeras dos portraits vão junto (desmarcado de fábrica no front).
#[derive(Debug, Clone, Copy, Default, Deserialize)]
#[serde(default)]
pub struct Partes {
    layouts: bool,
    mesa: bool,
    sites: bool,
    cor: bool,
    portraits: bool,
    links_camera: bool,
}

// ---------- exportar ----------

pub fn montar(raiz: &Path, rpg: &str, partes: Partes) -> HubResult<Value> {
    let info = dados::ler(raiz, rpg, "rpg")?.unwrap_or_default();
    let nome = info.get("nome").and_then(Value::as_str).unwrap_or(rpg);
    let mut out = json!({ "app": "hub-rpg", "versao": VERSAO, "rpg": nome });
    if partes.layouts {
        let mut lista = Vec::new();
        for l in layouts::listar(raiz, rpg)? {
            let dados = layouts::carregar(raiz, rpg, &l.arquivo)?;
            lista.push(json!({ "nome": l.nome, "dockview": dados.get("dockview") }));
        }
        out["layouts"] = lista.into();
    }
    if partes.mesa && let Some(mesa) = dados::ler(raiz, rpg, "mesa")? {
        // a fila sai limpa (o pacote nunca leva lixo); mesa antiga tem `transicao` em vez de `troca`.
        // Item com caminho perigoso (mesa editada à mão) fica fora do pacote em vez de impedir a exportação
        // inteira: o importar recusaria esse caminho de qualquer jeito.
        let mut p = Pacote::default();
        let fila: Vec<Value> = fila_da_mesa(&mesa).iter().filter_map(|i| p.item(i).ok().flatten()).collect();
        let troca = limpar_troca(mesa.get("troca")).unwrap_or_else(|| de_transicao(mesa.get("transicao")));
        out["mesa"] = json!({ "fundo": mesa.get("fundo"), "fila": fila, "troca": troca, "listas": mesa.get("listas") });
    }
    if partes.sites && let Some(sites) = dados::ler(raiz, rpg, "sites")? {
        out["sites"] = sites;
    }
    if partes.portraits && let Some(arq) = dados::ler(raiz, rpg, "portraits").ok().flatten() {
        // arquivo estranho (editado à mão) fica fora do pacote em vez de impedir a exportação inteira
        if let Ok(mut limpo) = Pacote::default().limpar_portraits(&arq) {
            if !partes.links_camera {
                tirar_links(&mut limpo);
            }
            out["portraits"] = limpo;
        }
    }
    if partes.cor && let Some(cor) = info.get("cor") {
        out["cor"] = cor.clone();
    }
    Ok(out)
}

/// Tira o link da câmera de todos os portraits (o link é o que dá acesso à câmera do jogador).
fn tirar_links(portraits: &mut Value) {
    for p in portraits.get_mut("portraits").and_then(Value::as_array_mut).into_iter().flatten() {
        if let Some(o) = p.as_object_mut() {
            o.remove("link");
        }
    }
}

// ---------- conferir um arquivo ----------

/// Conteúdo já conferido de um arquivo exportado.
#[derive(Debug, Default)]
struct Pacote {
    rpg: String,
    layouts: Vec<(String, Value)>,
    /// O fundo como item da fila: `{ arquivo }` ou `{ url }`.
    fundo: Option<Value>,
    /// Imagens e vídeos da live, já limpos: `{ arquivo, troca?, pasta? }` ou `{ pasta }` (pasta vazia).
    fila: Vec<Value>,
    /// Jeito padrão de trocar entre os fundos.
    troca: Option<Value>,
    listas: Vec<(String, Vec<Value>)>,
    /// Nome, endereço e pasta.
    sites: Vec<(String, String, Option<String>)>,
    cor: Option<String>,
    /// Portraits e arranjos, já limpos (com os links, se o pacote trouxer).
    portraits: Option<Value>,
    /// Arquivos do RPG citados nos layouts e nas listas.
    arquivos: BTreeSet<String>,
    /// Sites dentro dos layouts (abrem quando o mestre abrir o layout).
    sites_nos_layouts: BTreeSet<String>,
}

fn invalido(motivo: &str) -> HubError {
    HubError::Leitura(format!("este arquivo não pode ser importado ({motivo})"))
}

fn texto(v: Option<&Value>, padrao: &str) -> String {
    let limpo: String = v
        .and_then(Value::as_str)
        .unwrap_or_default()
        .chars()
        .filter(|c| !c.is_control())
        .take(200)
        .collect();
    let limpo = limpo.trim();
    if limpo.is_empty() { padrao.to_string() } else { limpo.to_string() }
}

/// Jeito de trocar entre os fundos: `{ tipo, tempo, esperar }` exato, ou `None` (o item fica sem ajuste próprio).
fn limpar_troca(v: Option<&Value>) -> Option<Value> {
    let t = v?.as_object()?;
    let tipo = t.get("tipo").and_then(Value::as_str).filter(|x| ["misturar", "escurecer", "corte"].contains(x))?;
    let tempo = t.get("tempo").and_then(Value::as_f64).filter(|n| n.is_finite() && (0.0..=10.0).contains(n))?;
    let esperar = t.get("esperar").and_then(Value::as_bool)?;
    Some(json!({ "tipo": tipo, "tempo": tempo, "esperar": esperar }))
}

/// Mesa de antes: `transicao` 0 = direta, 1 = suave, 3 = bem lenta (ausente = suave).
fn de_transicao(v: Option<&Value>) -> Value {
    let t = v.and_then(Value::as_f64).filter(|n| n.is_finite()).unwrap_or(1.0).min(10.0);
    if t <= 0.0 {
        json!({ "tipo": "corte", "tempo": 0.0, "esperar": false })
    } else {
        json!({ "tipo": "misturar", "tempo": t, "esperar": false })
    }
}

/// Nome de pasta da fila: texto de 1 a 80 caracteres, sem barra.
fn limpar_pasta(v: Option<&Value>) -> Option<String> {
    let p = v?.as_str()?;
    let n = p.chars().count();
    let barra_ou_controle = |c: char| matches!(c, '/' | '\u{5c}') || c.is_control();
    ((1..=80).contains(&n) && !p.chars().any(barra_ou_controle)).then(|| p.to_string())
}

/// Fim de nome que só existe na rede de casa (mesma lista de `SUFIXOS_DE_CASA` em `src/som/fila.js`).
const SUFIXOS_DE_CASA: [&str; 5] = [".localhost", ".local", ".lan", ".home.arpa", ".internal"];

/// IP da rede de casa ou do próprio PC (loopback, privado, link-local, sem endereço).
fn ip_de_casa(ip: IpAddr) -> bool {
    let v4 = |ip: Ipv4Addr| ip.is_loopback() || ip.is_private() || ip.is_link_local() || ip.is_unspecified() || ip.is_broadcast();
    match ip {
        IpAddr::V4(ip) => v4(ip),
        IpAddr::V6(ip) => {
            let s = ip.segments()[0];
            ip.is_loopback()
                || ip.is_unspecified()
                || (s & 0xfe00) == 0xfc00 // fc00::/7, rede local
                || (s & 0xffc0) == 0xfe80 // fe80::/10, link-local
                || ip.to_ipv4_mapped().is_some_and(v4)
        }
    }
}

/// Link de imagem ou vídeo da internet (espelho de `linkDeMidia` em `src/som/fila.js`): só `https`,
/// sem usuário/senha, até 2000 caracteres, sem espaço nem controle, e nunca a rede de casa
/// (`localhost`, `192.168...`): um pacote de outra pessoa não pode fazer a live sondar a rede do mestre.
/// Devolve o endereço normalizado.
pub(super) fn ler_url_midia(texto: &str) -> Option<String> {
    if texto.is_empty() || texto.len() > MAX_URL || texto.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return None;
    }
    let url = Url::parse(texto).ok()?;
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    // o parser já normaliza o IP (`0x7f000001` vira `127.0.0.1`); IPv6 vem entre colchetes
    let host = url.host_str()?;
    let de_casa = match host.trim_start_matches('[').trim_end_matches(']').parse::<IpAddr>() {
        Ok(ip) => ip_de_casa(ip),
        Err(_) => {
            let d = host.trim_end_matches('.');
            // nome sem ponto (`nas`) e sufixos de rede de casa; nome público que aponta pra IP de casa não dá
            // pra pegar sem resolver o nome (limite aceito)
            !d.contains('.') || d == "localhost" || SUFIXOS_DE_CASA.iter().any(|s| d.ends_with(s))
        }
    };
    (!de_casa && url.as_str().len() <= MAX_URL).then(|| url.as_str().to_string())
}

/// Id de portrait e partes do link de câmera: letras, números, `_` e `-`, até 64.
fn id_ok(s: &str) -> bool {
    (1..=64).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// Link de ver a câmera do VDO.Ninja (espelho de `linkDeCamera` em `src/som/portraits.js`, mesma
/// tabela de casos em `src/som/casos-link-camera.json`): só `https://vdo.ninja`, sem usuário/senha,
/// sem `#`, sem porta, sem `%`, um `view` só e `password` opcional, sem convite (`push`).
/// Devolve `https://vdo.ninja/?view=ID[&password=S]`; o resto é jogado fora.
pub(super) fn ler_url_camera(texto: &str) -> Option<String> {
    let t = texto.trim();
    if t.is_empty() || t.len() > MAX_URL || t.chars().any(|c| c.is_whitespace() || c.is_control() || c == '#') {
        return None;
    }
    let url = Url::parse(t).ok()?;
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() || url.port().is_some() {
        return None;
    }
    if url.host_str()?.trim_end_matches('.') != "vdo.ninja" || url.query().unwrap_or_default().contains('%') {
        return None;
    }
    let (mut view, mut senha) = (Vec::new(), Vec::new());
    for (k, v) in url.query_pairs() {
        match k.as_ref() {
            "push" => return None,
            "view" => view.push(v.into_owned()),
            "password" => senha.push(v.into_owned()),
            _ => {}
        }
    }
    if view.len() != 1 || !id_ok(&view[0]) || senha.len() > 1 || senha.iter().any(|s| !id_ok(s)) {
        return None;
    }
    let mut saida = format!("https://vdo.ninja/?view={}", view[0]);
    if let Some(s) = senha.first() {
        saida.push_str("&password=");
        saida.push_str(s);
    }
    Some(saida)
}

/// Nome curto (personagem, jogador, arranjo): sem controle, sem espaço nas pontas, até 80 caracteres.
fn texto_curto(v: Option<&Value>) -> Option<String> {
    let limpo: String = v?.as_str()?.chars().filter(|c| !c.is_control()).collect();
    let curto: String = limpo.trim().chars().take(80).collect();
    let curto = curto.trim();
    (!curto.is_empty()).then(|| curto.to_string())
}

/// Número de moldura com duas casas, inteiro sem `.0` (como o front grava), pra comparar igual.
fn numero(n: f64) -> Value {
    if n.fract() == 0.0 { json!(n as i64) } else { json!(n) }
}

/// Moldura dentro da tela (espelho de `limparMoldura` em `portraits.js`).
fn limpar_moldura(m: &Value) -> Value {
    let pega = |k: &str, padrao: f64| m.get(k).and_then(Value::as_f64).filter(|n| n.is_finite()).unwrap_or(padrao);
    let arred = |n: f64| (n * 100.0).round() / 100.0;
    let l = arred(pega("l", 16.0).clamp(MINIMO, 100.0));
    let a = arred(pega("a", 28.0).clamp(MINIMO, 100.0));
    let x = arred(pega("x", 0.0).clamp(0.0, 100.0 - l));
    let y = arred(pega("y", 0.0).clamp(0.0, 100.0 - a));
    json!({ "x": numero(x), "y": numero(y), "l": numero(l), "a": numero(a) })
}

/// O que identifica um item da fila: o `arquivo` ou o `url`.
fn chave(item: &Value) -> Option<&str> {
    item.get("arquivo").or_else(|| item.get("url")).and_then(Value::as_str)
}

/// A fila de uma mesa como está no disco, com os textos do formato antigo virando `{ arquivo }`.
/// Sem `fila` salva, o fundo é a primeira dela (é assim que a mesa lê).
fn fila_da_mesa(mesa: &Value) -> Vec<Value> {
    let crua = match mesa.get("fila") {
        Some(f) => lista_vazia(Some(f.clone())),
        None => mesa.get("fundo").filter(|f| !f.is_null()).cloned().into_iter().collect(),
    };
    crua.into_iter()
        .map(|i| match i {
            Value::String(a) => json!({ "arquivo": a }),
            outro => outro,
        })
        .collect()
}

/// Uma lista do JSON; ausente = vazia.
fn itens<'a>(v: Option<&'a Value>, nome: &str) -> HubResult<&'a [Value]> {
    match v {
        None | Some(Value::Null) => Ok(&[]),
        Some(Value::Array(a)) if a.len() <= MAX_ITENS => Ok(a),
        _ => Err(invalido(&format!("{nome}: formato ou quantidade inesperada"))),
    }
}

impl Pacote {
    fn caminho(&mut self, v: Option<&Value>) -> HubResult<String> {
        let c = v.and_then(Value::as_str).ok_or_else(|| invalido("arquivo sem caminho"))?;
        if !paths::relativo_valido(c) {
            return Err(invalido("caminho fora da pasta do RPG"));
        }
        self.arquivos.insert(c.to_string());
        Ok(c.to_string())
    }

    fn url(v: Option<&Value>) -> HubResult<String> {
        v.and_then(Value::as_str)
            .and_then(|u| site::ler_url(u).ok())
            .map(String::from)
            .ok_or_else(|| invalido("endereço de site não permitido"))
    }

    /// Painéis de um layout: só os tipos que o HUB conhece.
    fn layout(&mut self, dockview: Option<&Value>) -> HubResult<Value> {
        let Some(dock) = dockview.filter(|d| !d.is_null()) else {
            return Ok(Value::Null);
        };
        let mut dock = dock.clone();
        let paineis = dock.get_mut("panels").and_then(Value::as_object_mut);
        for p in paineis.ok_or_else(|| invalido("layout sem painéis"))?.values_mut() {
            let params = p.get("params");
            match p.get("contentComponent").and_then(Value::as_str) {
                Some("arquivo") => {
                    self.caminho(params.and_then(|x| x.get("caminho")))?;
                }
                Some("site") => {
                    let url = Self::url(params.and_then(|x| x.get("url")))?;
                    self.sites_nos_layouts.insert(url);
                }
                Some("guia") => {}
                _ => return Err(invalido("painel desconhecido")),
            }
        }
        Ok(dock)
    }

    /// Um item da fila de imagens, reconstruído só com as chaves conhecidas. Texto = formato antigo.
    /// `Ok(None)` = item ignorado (lixo, link não permitido, ou `arquivo` e `url` juntos);
    /// caminho perigoso = erro. `arquivo`/`url` nulos contam como ausentes (igual ao front):
    /// `{ arquivo: null, pasta }` = pasta vazia.
    fn item(&mut self, v: &Value) -> HubResult<Option<Value>> {
        let tem = |o: &Map<String, Value>, k: &str| o.get(k).is_some_and(|x| !x.is_null());
        let obj = match v {
            Value::String(_) => return Ok(Some(json!({ "arquivo": self.caminho(Some(v))? }))),
            Value::Object(o) => o,
            _ => return Ok(None),
        };
        let mut limpo = Map::new();
        match (tem(obj, "arquivo"), tem(obj, "url")) {
            (true, true) => return Ok(None),
            (true, false) => {
                limpo.insert("arquivo".into(), self.caminho(obj.get("arquivo"))?.into());
            }
            (false, true) => match obj.get("url").and_then(Value::as_str).and_then(ler_url_midia) {
                Some(u) => {
                    limpo.insert("url".into(), u.into());
                }
                None => return Ok(None),
            },
            (false, false) => {}
        }
        if !limpo.is_empty() && let Some(t) = limpar_troca(obj.get("troca")) {
            limpo.insert("troca".into(), t);
        }
        if let Some(p) = limpar_pasta(obj.get("pasta")) {
            limpo.insert("pasta".into(), p.into());
        }
        Ok((!limpo.is_empty()).then(|| limpo.into()))
    }

    /// Portraits e arranjos (espelho de `normalizar` em `portraits.js`), reconstruídos só com as chaves
    /// conhecidas: portrait sem id bom ou sem personagem sai; link de câmera fora da regra ou repetido
    /// sai; imagem com caminho perigoso sai; moldura presa na tela, até 6 por arranjo. Nunca fica sem
    /// arranjo. Mais de 50 portraits ou arranjos = arquivo estranho.
    fn limpar_portraits(&mut self, v: &Value) -> HubResult<Value> {
        if !v.is_object() {
            return Err(invalido("portraits fora do formato"));
        }
        let lista = |k: &str| match v.get(k) {
            None | Some(Value::Null) => Ok(&[][..]),
            Some(Value::Array(a)) if a.len() <= MAX_PORTRAITS => Ok(a.as_slice()),
            _ => Err(invalido("portraits: formato ou quantidade inesperada")),
        };
        let mut portraits = Vec::new();
        let mut ids: Vec<String> = Vec::new();
        let mut links = BTreeSet::new();
        for p in lista("portraits")? {
            let Some(id) = p.get("id").and_then(Value::as_str).filter(|i| id_ok(i)) else { continue };
            let Some(personagem) = texto_curto(p.get("personagem")) else { continue };
            if ids.iter().any(|i| i == id) {
                continue;
            }
            let mut limpo = Map::new();
            limpo.insert("id".into(), id.into());
            limpo.insert("personagem".into(), personagem.into());
            if let Some(j) = texto_curto(p.get("jogador")) {
                limpo.insert("jogador".into(), j.into());
            }
            if let Some(l) = p.get("link").and_then(Value::as_str).and_then(ler_url_camera)
                && links.insert(l.clone())
            {
                limpo.insert("link".into(), l.into());
            }
            if let Some(c) = p.get("imagem").and_then(Value::as_str).filter(|c| paths::relativo_valido(c)) {
                self.arquivos.insert(c.to_string());
                limpo.insert("imagem".into(), c.into());
            }
            ids.push(id.to_string());
            portraits.push(Value::from(limpo));
        }
        let mut arranjos = Vec::new();
        let mut nomes_vistos: Vec<String> = Vec::new();
        for a in lista("arranjos")? {
            let Some(nome) = texto_curto(a.get("nome")) else { continue };
            if nomes_vistos.contains(&nome) {
                continue;
            }
            let dadas = a.get("molduras").and_then(Value::as_object);
            let mut molduras = Map::new();
            for id in &ids {
                if molduras.len() < MAX_LIGADAS && let Some(m) = dadas.and_then(|d| d.get(id)) {
                    molduras.insert(id.clone(), limpar_moldura(m));
                }
            }
            nomes_vistos.push(nome.clone());
            arranjos.push(json!({ "nome": nome, "molduras": molduras }));
        }
        if arranjos.is_empty() {
            nomes_vistos.push("Todos".into());
            arranjos.push(json!({ "nome": "Todos", "molduras": {} }));
        }
        let atual = v
            .get("atual")
            .and_then(Value::as_str)
            .filter(|a| nomes_vistos.iter().any(|n| n == a))
            .unwrap_or(&nomes_vistos[0])
            .to_string();
        let privacidade = v.get("privacidade") != Some(&Value::Bool(false));
        Ok(json!({ "versao": 1, "privacidade": privacidade, "portraits": portraits, "arranjos": arranjos, "atual": atual }))
    }

    /// Um som: só campos simples, com os números sendo números.
    fn som(&mut self, som: &Value) -> HubResult<Value> {
        let som = som.as_object().ok_or_else(|| invalido("som fora do formato"))?;
        let mut limpo = Map::new();
        limpo.insert("arquivo".into(), self.caminho(som.get("arquivo"))?.into());
        limpo.insert("nome".into(), texto(som.get("nome"), "Som").into());
        let volume = som.get("volume").and_then(Value::as_f64).unwrap_or(70.0).clamp(0.0, 100.0);
        limpo.insert("volume".into(), volume.into());
        for campo in ["loop", "natural", "passa"] {
            limpo.insert(campo.into(), (som.get(campo) == Some(&Value::Bool(true))).into());
        }
        for campo in ["inicio", "fim", "duracao", "pausa", "entra", "mistura"] {
            let n = som.get(campo).and_then(Value::as_f64).filter(|n| *n >= 0.0);
            limpo.insert(campo.into(), n.map_or(Value::Null, Value::from));
        }
        Ok(limpo.into())
    }
}

fn conferir(conteudo: &str) -> HubResult<Pacote> {
    if conteudo.len() as u64 > MAX_BYTES {
        return Err(invalido("grande demais"));
    }
    let v: Value = serde_json::from_str(conteudo.trim_start_matches('\u{feff}'))
        .map_err(|_| invalido("não é um JSON válido"))?;
    if v.get("app").and_then(Value::as_str) != Some("hub-rpg") {
        return Err(invalido("não foi exportado pelo HUB"));
    }
    match v.get("versao").and_then(Value::as_u64) {
        Some(VERSAO) => {}
        Some(n) if n > VERSAO => return Err(invalido("foi feito numa versão mais nova do HUB; atualize o app")),
        _ => return Err(invalido("versão desconhecida")),
    }
    let mut p = Pacote { rpg: texto(v.get("rpg"), "outro RPG"), ..Default::default() };
    for l in itens(v.get("layouts"), "layouts")? {
        let dock = p.layout(l.get("dockview"))?;
        p.layouts.push((texto(l.get("nome"), "Layout"), dock));
    }
    if let Some(mesa) = v.get("mesa") {
        if mesa.get("fundo").is_some_and(|f| !f.is_null()) {
            // o fundo é a chave do item: um link permitido ou um arquivo do RPG
            let link = mesa.get("fundo").and_then(Value::as_str).and_then(ler_url_midia);
            p.fundo = Some(match link {
                Some(u) => json!({ "url": u }),
                None => json!({ "arquivo": p.caminho(mesa.get("fundo"))? }),
            });
        }
        for i in itens(mesa.get("fila"), "imagens da live")? {
            if let Some(i) = p.item(i)? {
                p.fila.push(i);
            }
        }
        p.troca = limpar_troca(mesa.get("troca"));
        for l in itens(mesa.get("listas"), "listas de som")? {
            let mut sons = Vec::new();
            for s in itens(l.get("sons"), "sons")? {
                sons.push(p.som(s)?);
            }
            p.listas.push((texto(l.get("nome"), "Lista"), sons));
        }
    }
    for s in itens(v.get("sites"), "sites")? {
        let pasta = Some(texto(s.get("pasta"), "")).filter(|p| !p.is_empty());
        if s.get("url").is_none() && pasta.is_some() {
            continue; // só marca que a pasta existe: entra junto com os sites dela
        }
        let url = Pacote::url(s.get("url"))?;
        p.sites.push((texto(s.get("nome"), &url), url, pasta));
    }
    if let Some(x) = v.get("portraits").filter(|x| !x.is_null()) {
        p.portraits = Some(p.limpar_portraits(x)?);
    }
    p.cor = v
        .get("cor")
        .and_then(Value::as_str)
        .filter(|c| !c.is_empty() && c.len() <= 20 && c.chars().all(|c| c.is_ascii_lowercase()))
        .map(String::from);
    Ok(p)
}

// ---------- o que já existe ----------

/// Sons de uma lista do jeito que a importação escreve (sem os ids), pra comparar.
fn sons_iguais(lista: &Value, sons: &[Value]) -> bool {
    let atuais = lista.get("sons").and_then(Value::as_array).map_or(&[][..], Vec::as_slice);
    let mut p = Pacote::default();
    atuais.len() == sons.len() && atuais.iter().zip(sons).all(|(a, b)| p.som(a).is_ok_and(|a| a == *b))
}

fn lista_vazia(v: Option<Value>) -> Vec<Value> {
    match v {
        Some(Value::Array(a)) => a,
        _ => Vec::new(),
    }
}

struct Atual {
    layouts: Vec<(String, Value)>,
    mesa: Value,
    sites: Vec<Value>,
    /// Portraits do RPG, já limpos (`None` = ainda não tem o arquivo).
    portraits: Option<Value>,
}

impl Atual {
    fn ler(raiz: &Path, rpg: &str) -> HubResult<Self> {
        let mut existentes = Vec::new();
        for l in layouts::listar(raiz, rpg)? {
            // layout estragado não impede a importação: só não dá pra comparar
            let dados = layouts::carregar(raiz, rpg, &l.arquivo).unwrap_or_default();
            existentes.push((l.nome, dados.get("dockview").cloned().unwrap_or_default()));
        }
        Ok(Atual {
            layouts: existentes,
            mesa: dados::ler(raiz, rpg, "mesa")?.unwrap_or_else(|| json!({ "versao": 1, "fundo": null, "listas": [], "dock": null })),
            sites: lista_vazia(dados::ler(raiz, rpg, "sites")?),
            portraits: match dados::ler(raiz, rpg, "portraits")? {
                Some(arq) => Some(Pacote::default().limpar_portraits(&arq).map_err(|_| HubError::Leitura("portraits.json".into()))?),
                None => None,
            },
        })
    }

    fn listas(&self) -> &[Value] {
        self.mesa.get("listas").and_then(Value::as_array).map_or(&[], Vec::as_slice)
    }
    fn tem_layout(&self, nome: &str, dock: &Value) -> bool {
        self.layouts.iter().any(|(n, d)| sem_numero(n) == sem_numero(nome) && d == dock)
    }
    fn tem_lista(&self, nome: &str, sons: &[Value]) -> bool {
        self.listas()
            .iter()
            .any(|l| sem_numero(&texto(l.get("nome"), "")) == sem_numero(nome) && sons_iguais(l, sons))
    }
    fn tem_site(&self, url: &str) -> bool {
        self.sites.iter().any(|s| s.get("url").and_then(Value::as_str) == Some(url))
    }
}

/// "Cidade (2)" → "Cidade": importar duas vezes o mesmo arquivo não cria mais cópias.
fn sem_numero(nome: &str) -> &str {
    let Some((base, n)) = nome.rsplit_once(" (") else { return nome };
    match n.strip_suffix(')') {
        Some(d) if !d.is_empty() && d.chars().all(|c| c.is_ascii_digit()) => base,
        _ => nome,
    }
}

#[derive(Debug, Serialize)]
pub struct Item {
    nome: String,
    /// Já existe um igual: não entra de novo.
    igual: bool,
}

#[derive(Debug, Serialize)]
pub struct Previa {
    rpg: String,
    layouts: Vec<Item>,
    listas: Vec<Item>,
    sites: Vec<Item>,
    /// Portraits (pelo nome do personagem).
    portraits: Vec<Item>,
    /// O pacote traz links de câmera (o front pergunta se entram).
    links_camera: bool,
    cor: Option<String>,
    /// Sites dentro dos layouts importados.
    sites_nos_layouts: Vec<String>,
    /// Arquivos citados que não estão neste RPG.
    faltando: Vec<String>,
}

pub fn previa(raiz: &Path, rpg: &str, conteudo: &str) -> HubResult<Previa> {
    let p = conferir(conteudo)?;
    let atual = Atual::ler(raiz, rpg)?;
    let pasta = paths::pasta_rpg(raiz, rpg)?;
    let item = |nome: &str, igual| Item { nome: nome.to_string(), igual };
    Ok(Previa {
        layouts: p.layouts.iter().map(|(n, d)| item(n, atual.tem_layout(n, d))).collect(),
        listas: p.listas.iter().map(|(n, s)| item(n, atual.tem_lista(n, s))).collect(),
        sites: p.sites.iter().map(|(n, u, _)| item(n, atual.tem_site(u))).collect(),
        portraits: portraits_do(&p)
            .iter()
            .map(|q| item(q.get("personagem").and_then(Value::as_str).unwrap_or_default(), portrait_igual(atual.portraits.as_ref(), &sem_link(q)).is_some()))
            .collect(),
        links_camera: portraits_do(&p).iter().any(|q| q.get("link").is_some()),
        faltando: p.arquivos.iter().filter(|c| paths::resolver(&pasta, c).is_err()).cloned().collect(),
        sites_nos_layouts: p.sites_nos_layouts.into_iter().collect(),
        rpg: p.rpg,
        cor: p.cor,
    })
}

/// Id do portrait igual em `arq` (mesmo personagem, jogador e imagem, e o mesmo link se `q` tiver um).
fn portrait_igual(arq: Option<&Value>, q: &Value) -> Option<String> {
    let lista = arq?.get("portraits")?.as_array()?;
    lista
        .iter()
        .find(|e| {
            ["personagem", "jogador", "imagem"].iter().all(|k| e.get(k) == q.get(k))
                && (q.get("link").is_none() || e.get("link") == q.get("link"))
        })
        .and_then(|e| e.get("id")?.as_str().map(String::from))
}

fn portraits_do(p: &Pacote) -> &[Value] {
    p.portraits.as_ref().and_then(|x| x.get("portraits")).and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

fn sem_link(q: &Value) -> Value {
    let mut q = q.clone();
    if let Some(o) = q.as_object_mut() {
        o.remove("link");
    }
    q
}

// ---------- importar ----------

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Entrou {
    layouts: usize,
    listas: usize,
    sites: usize,
    portraits: usize,
    arranjos: usize,
    cor: Option<String>,
}

fn id_novo(n: &mut u32) -> String {
    *n += 1;
    let t = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
    format!("imp-{t:x}-{n:x}")
}

pub fn importar(raiz: &Path, rpg: &str, conteudo: &str, partes: Partes) -> HubResult<Entrou> {
    let p = conferir(conteudo)?;
    let mut atual = Atual::ler(raiz, rpg)?;
    let mut entrou = Entrou::default();
    if partes.layouts {
        for (nome, dock) in &p.layouts {
            if !atual.tem_layout(nome, dock) {
                layouts::salvar(raiz, rpg, nome, dock.clone(), None)?; // nome repetido ganha " (1)"
                atual.layouts.push((nome.clone(), dock.clone()));
                entrou.layouts += 1;
            }
        }
    }
    if partes.mesa {
        let mut n = 0;
        let mut novas = atual.listas().to_vec();
        for (nome, sons) in &p.listas {
            if atual.tem_lista(nome, sons) {
                continue;
            }
            let existe = |nome: &str| novas.iter().any(|l| l.get("nome").and_then(Value::as_str) == Some(nome));
            let livre = nomes::livre(nome, existe);
            let sons: Vec<Value> = sons
                .iter()
                .cloned()
                .map(|mut s| {
                    s["id"] = id_novo(&mut n).into();
                    s
                })
                .collect();
            novas.push(json!({ "id": id_novo(&mut n), "nome": livre, "sons": sons }));
            entrou.listas += 1;
        }
        let sem_fundo = atual.mesa.get("fundo").is_none_or(Value::is_null);
        let fundo = p.fundo.as_ref().filter(|_| sem_fundo);
        let mut fila = fila_da_mesa(&atual.mesa);
        let antes = fila.len();
        // junta por chave (arquivo ou link); pasta vazia, pelo nome. O que já existe não muda.
        for item in p.fila.iter().chain(fundo) {
            let existe = match chave(item) {
                Some(c) => fila.iter().any(|x| chave(x) == Some(c)),
                None => fila.iter().any(|x| chave(x).is_none() && x.get("pasta") == item.get("pasta")),
            };
            if !existe {
                fila.push(item.clone());
            }
        }
        // o padrão da mesa atual vale; só uma mesa sem nenhum entra com o do pacote
        let sem_troca = atual.mesa.get("troca").is_none() && atual.mesa.get("transicao").is_none();
        let troca = p.troca.as_ref().filter(|_| sem_troca);
        if entrou.listas > 0 || fundo.is_some() || fila.len() > antes || troca.is_some() {
            let mesa = atual.mesa.as_object_mut().ok_or_else(|| HubError::Leitura("mesa.json".into()))?;
            mesa.insert("listas".into(), novas.into());
            mesa.insert("fila".into(), fila.into());
            if let Some(f) = fundo.and_then(chave) {
                mesa.insert("fundo".into(), f.into());
            }
            if let Some(t) = troca {
                mesa.insert("troca".into(), t.clone());
            }
            dados::gravar(raiz, rpg, "mesa", &atual.mesa)?;
        }
    }
    if partes.sites {
        for (nome, url, pasta) in &p.sites {
            if !atual.tem_site(url) {
                let mut site = json!({ "nome": nome, "url": url });
                if let Some(pasta) = pasta {
                    let marca = json!({ "pasta": pasta });
                    if !atual.sites.contains(&marca) {
                        atual.sites.push(marca);
                    }
                    site["pasta"] = pasta.as_str().into();
                }
                atual.sites.push(site);
                entrou.sites += 1;
            }
        }
        if entrou.sites > 0 {
            dados::gravar(raiz, rpg, "sites", &atual.sites.into())?;
        }
    }
    if partes.portraits && let Some(novo) = &p.portraits {
        importar_portraits(raiz, rpg, atual.portraits.take(), novo, partes.links_camera, &mut entrou)?;
    }
    if partes.cor && let Some(cor) = p.cor {
        let mut info = dados::ler(raiz, rpg, "rpg")?.unwrap_or_else(|| json!({}));
        let campos = info.as_object_mut().ok_or_else(|| HubError::Leitura("rpg.json".into()))?;
        campos.insert("cor".into(), cor.as_str().into());
        dados::gravar(raiz, rpg, "rpg", &info)?;
        entrou.cor = Some(cor);
    }
    Ok(entrou)
}

/// Junta os portraits do pacote aos do RPG sem apagar nem trocar nada: portrait igual é pulado
/// (os arranjos apontam pra ele), id repetido ganha id novo, link de câmera só entra com
/// `com_links` e se nenhum outro portrait usa. Arranjo igual é pulado; nome repetido ganha ` (1)`.
/// A privacidade e o arranjo atual do pacote só valem se o RPG ainda não tinha portraits.
fn importar_portraits(raiz: &Path, rpg: &str, existentes: Option<Value>, novo: &Value, com_links: bool, entrou: &mut Entrou) -> HubResult<()> {
    let mut arq = existentes.unwrap_or_else(|| {
        json!({ "versao": 1, "privacidade": novo["privacidade"], "portraits": [], "arranjos": [], "atual": novo["atual"] })
    });
    let mut ids: HashMap<String, String> = HashMap::new(); // id no pacote → id aqui
    let mut n = 0;
    for q in novo["portraits"].as_array().map_or(&[][..], Vec::as_slice) {
        let q = if com_links { q.clone() } else { sem_link(q) };
        let Some(id) = q.get("id").and_then(Value::as_str).map(String::from) else { continue };
        if let Some(existe) = portrait_igual(Some(&arq), &q) {
            ids.insert(id, existe);
            continue;
        }
        let lista = arq["portraits"].as_array_mut().ok_or_else(|| HubError::Leitura("portraits.json".into()))?;
        if lista.len() >= MAX_PORTRAITS {
            continue;
        }
        let mut q = q;
        if q.get("link").is_some_and(|l| lista.iter().any(|e| e.get("link") == Some(l))) {
            q = sem_link(&q);
        }
        let aqui = if lista.iter().any(|e| e.get("id").and_then(Value::as_str) == Some(&id)) { id_novo(&mut n) } else { id.clone() };
        q["id"] = aqui.as_str().into();
        ids.insert(id, aqui);
        lista.push(q);
        entrou.portraits += 1;
    }
    for a in novo["arranjos"].as_array().map_or(&[][..], Vec::as_slice) {
        let nome = a.get("nome").and_then(Value::as_str).unwrap_or("Arranjo");
        let mut molduras = Map::new();
        for (id, m) in a.get("molduras").and_then(Value::as_object).into_iter().flatten() {
            if let Some(aqui) = ids.get(id) {
                molduras.insert(aqui.clone(), m.clone());
            }
        }
        let molduras = Value::from(molduras);
        let arranjos = arq["arranjos"].as_array_mut().ok_or_else(|| HubError::Leitura("portraits.json".into()))?;
        let mesmo = |x: &Value| sem_numero(x.get("nome").and_then(Value::as_str).unwrap_or_default()) == sem_numero(nome) && x.get("molduras") == Some(&molduras);
        if arranjos.iter().any(mesmo) || arranjos.len() >= MAX_PORTRAITS {
            continue;
        }
        let livre = nomes::livre(nome, |n| arranjos.iter().any(|x| x.get("nome").and_then(Value::as_str) == Some(n)));
        arranjos.push(json!({ "nome": livre, "molduras": molduras }));
        entrou.arranjos += 1;
    }
    if entrou.portraits + entrou.arranjos == 0 {
        return Ok(());
    }
    // limpa de novo: garante arranjo atual que existe e todas as regras do arquivo
    let limpo = Pacote::default().limpar_portraits(&arq)?;
    dados::gravar(raiz, rpg, "portraits", &limpo)
}

// ---------- comandos ----------

/// Pergunta onde salvar e exporta. Devolve o nome do arquivo, ou `None` se a pessoa cancelou.
#[tauri::command]
pub async fn export_rpg(app: tauri::AppHandle, rpg: String, partes: Partes) -> HubResult<Option<String>> {
    let pacote = montar(&super::raiz(&app)?, &rpg, partes)?;
    let erro = |o: &str| HubError::Escrita(o.to_string());
    let json = serde_json::to_string_pretty(&pacote).map_err(|_| erro("exportação"))?;
    let escolha = app
        .dialog()
        .file()
        .set_title("Exportar o que você montou no HUB")
        .add_filter("Exportação do HUB de RPG", &["json"])
        .set_file_name(format!("{} - HUB.json", nomes::nome_de_arquivo(&rpg, "RPG")))
        .blocking_save_file();
    let Some(escolha) = escolha else { return Ok(None) };
    let destino = escolha.into_path().map_err(|_| erro("arquivo escolhido"))?;
    let nome = destino.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    std::fs::write(&destino, json).map_err(|_| erro(&nome))?;
    Ok(Some(nome))
}

/// Pergunta qual arquivo importar. Não grava nada: devolve o conteúdo e o que entraria.
#[tauri::command]
pub async fn pick_import(app: tauri::AppHandle, rpg: String) -> HubResult<Option<Value>> {
    let escolha = app
        .dialog()
        .file()
        .set_title("Importar um arquivo do HUB")
        .add_filter("Exportação do HUB de RPG", &["json"])
        .blocking_pick_file();
    let Some(escolha) = escolha else { return Ok(None) };
    let arquivo = escolha.into_path().map_err(|_| invalido("caminho"))?;
    if std::fs::metadata(&arquivo).map_err(|_| invalido("não deu pra ler"))?.len() > MAX_BYTES {
        return Err(invalido("grande demais"));
    }
    let conteudo = std::fs::read_to_string(&arquivo).map_err(|_| invalido("não é texto"))?;
    let previa = previa(&super::raiz(&app)?, &rpg, &conteudo)?;
    Ok(Some(json!({ "conteudo": conteudo, "previa": previa })))
}

/// Importa as partes escolhidas. O conteúdo é conferido de novo aqui.
#[tauri::command]
pub fn import_rpg(app: tauri::AppHandle, rpg: String, conteudo: String, partes: Partes) -> HubResult<Entrou> {
    importar(&super::raiz(&app)?, &rpg, &conteudo, partes)
}

#[cfg(test)]
mod tests {
    use super::*;

    const TUDO: Partes = Partes { layouts: true, mesa: true, sites: true, cor: true, portraits: false, links_camera: false };

    fn dock(caminho: &str) -> Value {
        json!({ "grid": {}, "panels": { "a": { "id": "a", "contentComponent": "arquivo", "params": { "caminho": caminho } } } })
    }

    /// "A" tem coisas montadas; "B" está vazio.
    fn raiz() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("A/sons")).unwrap();
        std::fs::create_dir_all(d.path().join("B/sons")).unwrap();
        std::fs::write(d.path().join("B/sons/vento.mp3"), "x").unwrap();
        layouts::salvar(d.path(), "A", "Combate", dock("regras.md"), None).unwrap();
        let som = json!({ "id": "1", "arquivo": "sons/vento.mp3", "nome": "vento", "volume": 40, "loop": true, "inicio": null, "fim": 3.5, "duracao": 9 });
        let mesa = json!({ "versao": 1, "fundo": "mapa.png", "fila": ["mapa.png", "taverna.png"], "dock": { "x": 1 }, "listas": [{ "id": "l", "nome": "Cidade", "sons": [som] }] });
        dados::gravar(d.path(), "A", "mesa", &mesa).unwrap();
        dados::gravar(d.path(), "A", "sites", &json!([{ "pasta": "Mesas" }, { "nome": "Roll20", "url": "https://app.roll20.net/", "pasta": "Mesas" }])).unwrap();
        dados::gravar(d.path(), "A", "rpg", &json!({ "nome": "Aventura", "cor": "azul" })).unwrap();
        d
    }

    #[test]
    fn exporta_e_importa_em_outro_rpg() {
        let d = raiz();
        let json = montar(d.path(), "A", TUDO).unwrap().to_string();
        let p = previa(d.path(), "B", &json).unwrap();
        assert_eq!((p.rpg.as_str(), p.layouts.len(), p.listas.len(), p.sites.len()), ("Aventura", 1, 1, 1));
        assert_eq!(p.faltando, ["mapa.png", "regras.md", "taverna.png"]);

        let e = importar(d.path(), "B", &json, TUDO).unwrap();
        assert_eq!(e, Entrou { layouts: 1, listas: 1, sites: 1, cor: Some("azul".into()), ..Default::default() });
        assert_eq!(layouts::carregar(d.path(), "B", "Combate.json").unwrap()["dockview"], dock("regras.md"));
        let mesa = dados::ler(d.path(), "B", "mesa").unwrap().unwrap();
        let som = &mesa["listas"][0]["sons"][0];
        assert_eq!((&som["arquivo"], &som["volume"], &som["fim"]), (&json!("sons/vento.mp3"), &json!(40.0), &json!(3.5)));
        assert_ne!(som["id"], json!("1")); // id novo: o som não se confunde com o do outro RPG
        assert_eq!((&mesa["fundo"], &mesa["dock"]), (&json!("mapa.png"), &json!(null)));
        assert_eq!(mesa["fila"], json!([{ "arquivo": "mapa.png" }, { "arquivo": "taverna.png" }]));
        assert_eq!(mesa["troca"], json!({ "tipo": "misturar", "tempo": 1.0, "esperar": false }));
        assert_eq!(dados::ler(d.path(), "B", "rpg").unwrap().unwrap()["cor"], "azul");
        let sites = |rpg| dados::ler(d.path(), rpg, "sites").unwrap();
        assert_eq!(sites("A"), sites("B"));
    }

    #[test]
    fn importar_de_novo_nao_repete_nem_substitui() {
        let d = raiz();
        let json = montar(d.path(), "A", TUDO).unwrap().to_string();
        // no próprio RPG tudo já existe
        assert_eq!(importar(d.path(), "A", &json, TUDO).unwrap(), Entrou { cor: Some("azul".into()), ..Default::default() });
        // mesmo nome, conteúdo diferente: entra do lado do que já existe
        let outro = json!({ "app": "hub-rpg", "versao": 1, "layouts": [{ "nome": "Combate", "dockview": dock("outra.md") }],
            "mesa": { "listas": [{ "nome": "Cidade", "sons": [] }], "fundo": "novo.png" } }).to_string();
        for esperado in [1, 0] {
            let e = importar(d.path(), "A", &outro, TUDO).unwrap();
            assert_eq!((e.layouts, e.listas), (esperado, esperado));
        }
        let nomes: Vec<_> = layouts::listar(d.path(), "A").unwrap().into_iter().map(|l| l.nome).collect();
        assert_eq!(nomes, ["Combate", "Combate (1)"]);
        let mesa = dados::ler(d.path(), "A", "mesa").unwrap().unwrap();
        assert_eq!(mesa["listas"][1]["nome"], "Cidade (1)");
        assert_eq!((&mesa["fundo"], &mesa["dock"]), (&json!("mapa.png"), &json!({ "x": 1 })));
    }

    #[test]
    fn so_entra_a_parte_escolhida() {
        let d = raiz();
        let json = montar(d.path(), "A", TUDO).unwrap().to_string();
        let e = importar(d.path(), "B", &json, Partes { sites: true, ..Default::default() }).unwrap();
        assert_eq!(e, Entrou { sites: 1, ..Default::default() });
        assert!(layouts::listar(d.path(), "B").unwrap().is_empty());
        let so_cor = montar(d.path(), "A", Partes { cor: true, ..Default::default() }).unwrap();
        assert!(so_cor.get("layouts").is_none() && so_cor.get("mesa").is_none() && so_cor["cor"] == "azul");
    }

    #[test]
    fn recusa_arquivo_perigoso_ou_estranho() {
        let d = raiz();
        let base = |extra: Value| {
            let mut v = json!({ "app": "hub-rpg", "versao": 1 });
            v.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
            v.to_string()
        };
        let som = |arquivo: &str| json!({ "mesa": { "listas": [{ "nome": "x", "sons": [{ "arquivo": arquivo }] }] } });
        let painel = |p: Value| json!({ "layouts": [{ "nome": "x", "dockview": { "panels": { "a": p } } }] });
        for ruim in [
            "{ opa".to_string(),
            "[]".into(),
            json!({ "app": "outro", "versao": 1 }).to_string(),
            json!({ "app": "hub-rpg", "versao": 2 }).to_string(),
            base(som("../segredo.mp3")),
            base(som("C:/Windows/x.mp3")),
            base(som(".hub/rpg.json")),
            base(json!({ "mesa": { "fundo": "//servidor/x.png" } })),
            base(json!({ "mesa": { "fila": ["../x.png"] } })),
            base(json!({ "mesa": { "fila": [{ "arquivo": "../x.png", "troca": { "tipo": "corte", "tempo": 0, "esperar": false } }] } })),
            base(json!({ "mesa": { "fila": [{ "arquivo": "C:/x.png" }] } })),
            base(json!({ "layouts": { "nome": "x" } })),
            base(json!({ "layouts": [{ "nome": "x", "dockview": dock("../../x.md") }] })),
            base(painel(json!({ "contentComponent": "outro" }))),
            base(painel(json!({ "contentComponent": "site", "params": { "url": "http://tauri.localhost/" } }))),
            base(json!({ "sites": [{ "nome": "x", "url": "file:///C:/Windows/win.ini" }] })),
            base(json!({ "sites": [{ "nome": "x", "url": "javascript:alert(1)" }] })),
        ] {
            assert!(importar(d.path(), "B", &ruim, TUDO).is_err(), "deveria recusar {ruim}");
        }
        assert!(!d.path().join("B/.hub").exists()); // nada foi gravado
    }

    fn pacote_mesa(mesa: Value) -> String {
        json!({ "app": "hub-rpg", "versao": 1, "mesa": mesa }).to_string()
    }
    fn fila(d: &tempfile::TempDir, rpg: &str) -> Value {
        dados::ler(d.path(), rpg, "mesa").unwrap().unwrap()["fila"].clone()
    }

    #[test]
    fn fila_mista_e_trocas_invalidas() {
        let d = raiz();
        let boa = json!({ "tipo": "escurecer", "tempo": 2.5, "esperar": true });
        let com = |troca: Value| json!({ "arquivo": "x.png", "troca": troca });
        let ruins = [
            json!({ "tipo": "corte", "tempo": 10.0001, "esperar": false }),
            json!({ "tipo": "corte", "tempo": -1, "esperar": false }),
            json!({ "tipo": "corte", "tempo": "2", "esperar": false }),
            json!({ "tipo": "corte", "tempo": 1, "esperar": "sim" }),
            json!({ "tipo": "Misturar", "tempo": 1, "esperar": false }),
            json!({ "tipo": "corte", "tempo": 1 }),
            json!("corte"),
        ];
        for ruim in &ruins {
            let json = pacote_mesa(json!({ "fila": [com(ruim.clone())] }));
            importar(d.path(), "B", &json, TUDO).unwrap();
            assert_eq!(fila(&d, "B"), json!([{ "arquivo": "x.png" }]), "troca {ruim} deveria sair");
        }
        let json = pacote_mesa(json!({ "fila": [
            "a.png",
            { "arquivo": "cenas/ação é.png", "troca": boa, "pasta": "Chefão", "extra": 1 },
            {}, 5, null, { "url": "http://exemplo.com/" }, { "pasta": "Vazia" }, { "pasta": "a/b" }, { "pasta": "" },
            { "arquivo": "b.png", "pasta": "x\\y" },
        ], "troca": { "tipo": "corte", "tempo": 0, "esperar": false } }));
        importar(d.path(), "B", &json, TUDO).unwrap();
        assert_eq!(
            fila(&d, "B"),
            json!([
                { "arquivo": "x.png" },
                { "arquivo": "a.png" },
                { "arquivo": "cenas/ação é.png", "troca": { "tipo": "escurecer", "tempo": 2.5, "esperar": true }, "pasta": "Chefão" },
                { "pasta": "Vazia" },
                { "arquivo": "b.png" },
            ])
        );
        // a mesa de B não tinha troca padrão: entra a do pacote
        let mesa = dados::ler(d.path(), "B", "mesa").unwrap().unwrap();
        assert_eq!(mesa["troca"]["tipo"], "corte");
        // importar de novo não repete item nem pasta vazia
        importar(d.path(), "B", &json, TUDO).unwrap();
        assert_eq!(fila(&d, "B").as_array().unwrap().len(), 5);
    }

    #[test]
    fn arquivo_nulo_conta_como_ausente() {
        let d = raiz();
        let json = pacote_mesa(json!({ "fila": [
            { "arquivo": null, "pasta": "Nula" }, { "arquivo": "c.png", "url": null }, { "arquivo": null },
        ] }));
        importar(d.path(), "B", &json, TUDO).unwrap();
        assert_eq!(fila(&d, "B"), json!([{ "pasta": "Nula" }, { "arquivo": "c.png" }]));
    }

    #[test]
    fn mesa_antiga_e_pacote_novo_juntam_sem_repetir() {
        let d = raiz();
        // A tem a mesa antiga (fila de textos, sem troca); o pacote é novo
        let novo = pacote_mesa(json!({ "fila": [{ "arquivo": "taverna.png", "troca": { "tipo": "corte", "tempo": 0, "esperar": false } }, { "arquivo": "rio.mp4" }],
            "troca": { "tipo": "escurecer", "tempo": 3, "esperar": false } }));
        importar(d.path(), "A", &novo, TUDO).unwrap();
        // o que já existia não muda; a mesa sem troca ganha a do pacote
        assert_eq!(fila(&d, "A"), json!([{ "arquivo": "mapa.png" }, { "arquivo": "taverna.png" }, { "arquivo": "rio.mp4" }]));
        assert_eq!(dados::ler(d.path(), "A", "mesa").unwrap().unwrap()["troca"]["tipo"], "escurecer");

        // o inverso: mesa nova em B, pacote antigo (fila de textos, só o fundo, com transicao)
        let d = raiz();
        dados::gravar(d.path(), "B", "mesa", &json!({ "versao": 1, "fundo": null, "fila": [{ "arquivo": "mapa.png", "troca": { "tipo": "corte", "tempo": 0, "esperar": false } }], "troca": { "tipo": "misturar", "tempo": 2, "esperar": false }, "listas": [] })).unwrap();
        let antigo = pacote_mesa(json!({ "fundo": "rio.mp4", "fila": ["mapa.png", "taverna.png"], "transicao": 0 }));
        importar(d.path(), "B", &antigo, TUDO).unwrap();
        let mesa = dados::ler(d.path(), "B", "mesa").unwrap().unwrap();
        assert_eq!(mesa["fila"], json!([{ "arquivo": "mapa.png", "troca": { "tipo": "corte", "tempo": 0, "esperar": false } }, { "arquivo": "taverna.png" }, { "arquivo": "rio.mp4" }]));
        assert_eq!((&mesa["fundo"], &mesa["troca"]["tempo"]), (&json!("rio.mp4"), &json!(2)));

        // mesa antiga só com `fundo` (sem fila) também junta
        let d = raiz();
        dados::gravar(d.path(), "B", "mesa", &json!({ "versao": 1, "fundo": "mapa.png", "transicao": 3, "listas": [] })).unwrap();
        importar(d.path(), "B", &antigo, TUDO).unwrap();
        let mesa = dados::ler(d.path(), "B", "mesa").unwrap().unwrap();
        assert_eq!(mesa["fila"], json!([{ "arquivo": "mapa.png" }, { "arquivo": "taverna.png" }]));
        assert!(mesa.get("troca").is_none()); // tem `transicao`: o front lê como hoje
    }

    #[test]
    fn exportar_e_reimportar_da_a_mesma_fila() {
        let d = raiz();
        let fila_a = json!([{ "arquivo": "mapa.png", "troca": { "tipo": "escurecer", "tempo": 0.5, "esperar": true } }, { "pasta": "Vazia" }, "taverna.png", { "lixo": 1 }]);
        dados::gravar(d.path(), "A", "mesa", &json!({ "versao": 1, "fundo": "mapa.png", "fila": fila_a, "transicao": 3, "listas": [] })).unwrap();
        let pacote = montar(d.path(), "A", TUDO).unwrap();
        let limpa = json!([{ "arquivo": "mapa.png", "troca": { "tipo": "escurecer", "tempo": 0.5, "esperar": true } }, { "pasta": "Vazia" }, { "arquivo": "taverna.png" }]);
        assert_eq!(pacote["mesa"]["fila"], limpa); // o pacote nunca leva lixo
        assert_eq!(pacote["mesa"]["troca"], json!({ "tipo": "misturar", "tempo": 3.0, "esperar": false }));
        importar(d.path(), "B", &pacote.to_string(), TUDO).unwrap();
        assert_eq!(fila(&d, "B"), limpa);
        assert_eq!(dados::ler(d.path(), "B", "mesa").unwrap().unwrap()["troca"]["tempo"], json!(3.0));
    }

    /// A mesma lista do `fila.test.js` (`linkDeMidia`).
    #[test]
    fn ler_url_midia_mesma_lista_do_front() {
        let longo = format!("https://a.com/{}", "x".repeat(2000));
        for bom in ["https://a.com/x.png", "https://a.com/x.png?token=1&b=2", "https://cdn.exemplo.com.br/v/rio.mp4"] {
            assert_eq!(ler_url_midia(bom).as_deref(), Some(bom), "{bom}");
        }
        // normaliza: domínio com acento vira punycode, maiúscula vira minúscula
        assert_eq!(ler_url_midia("https://AÇÃO.com/x.png").as_deref(), Some("https://xn--ao-siap.com/x.png"));
        for ruim in [
            "http://a.com/x.png", "data:image/png;base64,AAAA", "file:///C:/x.png", "javascript:alert(1)",
            "blob:https://a.com/1", "//a.com/x", "https://user:senha@a.com/", "https://user@a.com/", "", "   ",
            longo.as_str(), "https://a.com/x y.png", "https://a.com/x
y.png", "https://localhost/",
            "https://x.localhost/", "https://192.168.0.1/", "https://127.0.0.1/", "https://10.0.0.5/x.png",
            "https://169.254.1.1/", "https://[::1]/", "https://[fe80::1]/", "https://[::ffff:192.168.0.1]/",
            "https://0x7f000001/", "https://0.0.0.0/", "https://localhost./x.png", "ftp://a.com/x.png",
            "https://nas/x.png", "https://nas./x.png", "https://tv.local/x.png", "https://pc.lan/x.png",
            "https://a.home.arpa/x.png", "https://b.internal/x.png",
        ] {
            assert_eq!(ler_url_midia(ruim), None, "{ruim}");
        }
    }

    #[test]
    fn link_na_fila_entra_e_junta_sem_repetir() {
        let d = raiz();
        let troca = json!({ "tipo": "corte", "tempo": 0.0, "esperar": false });
        let json = pacote_mesa(json!({ "fundo": "https://b.com/rio.mp4", "fila": [
            { "url": "https://a.com/x.png", "troca": troca, "pasta": "Céu", "nome": "<b>x</b>" },
            { "url": "https://a.com/y.png", "arquivo": "y.png" },
            { "url": "https://192.168.0.1/z.png" },
            { "url": "http://a.com/z.png" },
            { "url": 5 },
            "taverna.png",
        ] }));
        importar(d.path(), "B", &json, TUDO).unwrap();
        let mesa = dados::ler(d.path(), "B", "mesa").unwrap().unwrap();
        assert_eq!(mesa["fila"], json!([
            { "url": "https://a.com/x.png", "troca": troca, "pasta": "Céu" },
            { "arquivo": "taverna.png" },
            { "url": "https://b.com/rio.mp4" },
        ]));
        assert_eq!(mesa["fundo"], "https://b.com/rio.mp4");
        // importar de novo não repete; exportar leva o link
        importar(d.path(), "B", &json, TUDO).unwrap();
        assert_eq!(fila(&d, "B").as_array().unwrap().len(), 3);
        let saida = montar(d.path(), "B", TUDO).unwrap();
        assert_eq!(saida["mesa"]["fila"][0]["url"], "https://a.com/x.png");
        assert_eq!(saida["mesa"]["fundo"], "https://b.com/rio.mp4");
        // fundo da rede de casa: tratado como caminho, e caminho com `:` não passa
        let ruim = pacote_mesa(json!({ "fundo": "https://127.0.0.1/x.png" }));
        assert!(importar(d.path(), "B", &ruim, TUDO).is_err());
    }

    // ---------- portraits ----------

    const PORTRAITS: Partes = Partes { layouts: false, mesa: false, sites: false, cor: false, portraits: true, links_camera: false };
    const COM_LINKS: Partes = Partes { links_camera: true, ..PORTRAITS };

    fn com_portraits() -> tempfile::TempDir {
        let d = raiz();
        let arq = json!({
            "versao": 1, "privacidade": false, "atual": "Combate",
            "portraits": [
                { "id": "a", "personagem": "Lia", "jogador": "Ana", "link": "https://vdo.ninja/?view=x&password=s", "imagem": "img/lia.png" },
                { "id": "b", "personagem": "Bo" },
            ],
            "arranjos": [
                { "nome": "Todos", "molduras": { "a": { "x": 1, "y": 70, "l": 16, "a": 28 }, "b": { "x": 17.5, "y": 70, "l": 16, "a": 28 } } },
                { "nome": "Combate", "molduras": { "b": { "x": 40, "y": 10, "l": 20, "a": 35 } } },
            ],
        });
        dados::gravar(d.path(), "A", "portraits", &arq).unwrap();
        d
    }

    #[test]
    fn ler_url_camera_mesma_tabela_do_front() {
        let casos: Value = serde_json::from_str(include_str!("../../../src/som/casos-link-camera.json")).unwrap();
        for par in casos["bons"].as_array().unwrap() {
            let (entrada, saida) = (par[0].as_str().unwrap(), par[1].as_str().unwrap());
            assert_eq!(ler_url_camera(entrada).as_deref(), Some(saida), "{entrada}");
        }
        for ruim in casos["ruins"].as_array().unwrap() {
            let ruim = ruim.as_str().unwrap();
            assert_eq!(ler_url_camera(ruim), None, "{ruim}");
        }
        // 2000 caracteres passa, 2001 não (mesmo teste no front)
        let base = "https://vdo.ninja/?view=abc&x=";
        assert_eq!(ler_url_camera(&format!("{base}{}", "a".repeat(2000 - base.len()))).as_deref(), Some("https://vdo.ninja/?view=abc"));
        assert_eq!(ler_url_camera(&format!("{base}{}", "a".repeat(2001 - base.len()))), None);
    }

    #[test]
    fn exportar_portraits_sem_links_de_fabrica() {
        let d = com_portraits();
        let sem = montar(d.path(), "A", PORTRAITS).unwrap();
        assert!(!sem.to_string().contains("vdo.ninja"));
        assert!(sem["portraits"]["portraits"].as_array().unwrap().iter().all(|p| p.get("link").is_none()));
        assert_eq!(sem["portraits"]["privacidade"], json!(false));
        let com = montar(d.path(), "A", COM_LINKS).unwrap();
        assert_eq!(com["portraits"]["portraits"][0]["link"], json!("https://vdo.ninja/?view=x&password=s"));
        // sem marcar portraits, nada vai
        assert!(montar(d.path(), "A", Partes { cor: true, ..Default::default() }).unwrap().get("portraits").is_none());
    }

    #[test]
    fn portraits_ida_e_volta_e_importar_de_novo_nao_repete() {
        let d = com_portraits();
        let json = montar(d.path(), "A", COM_LINKS).unwrap().to_string();
        let p = previa(d.path(), "B", &json).unwrap();
        assert_eq!(p.portraits.len(), 2);
        assert!(p.links_camera);
        assert!(p.faltando.contains(&"img/lia.png".to_string()));
        let e = importar(d.path(), "B", &json, COM_LINKS).unwrap();
        assert_eq!((e.portraits, e.arranjos), (2, 2));
        let de_volta = montar(d.path(), "B", COM_LINKS).unwrap();
        let ida: Value = serde_json::from_str(&json).unwrap();
        assert_eq!(de_volta["portraits"], ida["portraits"]);
        // de novo: nada entra, nada muda
        assert_eq!(importar(d.path(), "B", &json, COM_LINKS).unwrap(), Entrou::default());
        assert_eq!(montar(d.path(), "B", COM_LINKS).unwrap()["portraits"], ida["portraits"]);
        assert!(previa(d.path(), "B", &json).unwrap().portraits.iter().all(|i| i.igual));
    }

    #[test]
    fn importar_sem_marcar_links_joga_o_link_fora() {
        let d = com_portraits();
        let json = montar(d.path(), "A", COM_LINKS).unwrap().to_string();
        importar(d.path(), "B", &json, PORTRAITS).unwrap();
        let b = dados::ler(d.path(), "B", "portraits").unwrap().unwrap();
        assert!(!b.to_string().contains("vdo.ninja"));
    }

    #[test]
    fn importar_portraits_junta_sem_apagar() {
        let d = com_portraits();
        // B já tem um "a" diferente, um "Todos" diferente e privacidade ligada
        let b = json!({ "versao": 1, "privacidade": true, "atual": "Todos",
            "portraits": [{ "id": "a", "personagem": "Outro", "link": "https://vdo.ninja/?view=x&password=s" }],
            "arranjos": [{ "nome": "Todos", "molduras": { "a": { "x": 0, "y": 0, "l": 50, "a": 50 } } }] });
        dados::gravar(d.path(), "B", "portraits", &b).unwrap();
        let json = montar(d.path(), "A", COM_LINKS).unwrap().to_string();
        let e = importar(d.path(), "B", &json, COM_LINKS).unwrap();
        assert_eq!((e.portraits, e.arranjos), (2, 2));
        let b = dados::ler(d.path(), "B", "portraits").unwrap().unwrap();
        let ps = b["portraits"].as_array().unwrap();
        assert_eq!(ps[0], json!({ "id": "a", "personagem": "Outro", "link": "https://vdo.ninja/?view=x&password=s" }));
        // id repetido ganhou outro; link que outro portrait já usa ficou de fora
        let lia = &ps[1];
        assert_eq!(lia["personagem"], json!("Lia"));
        assert_ne!(lia["id"], json!("a"));
        assert!(lia.get("link").is_none());
        let nomes: Vec<&str> = b["arranjos"].as_array().unwrap().iter().map(|a| a["nome"].as_str().unwrap()).collect();
        assert_eq!(nomes, ["Todos", "Todos (1)", "Combate"]);
        // o arranjo importado aponta pro id novo
        assert!(b["arranjos"][1]["molduras"].get(lia["id"].as_str().unwrap()).is_some());
        assert_eq!((b["privacidade"].clone(), b["atual"].clone()), (json!(true), json!("Todos")));
    }

    #[test]
    fn portraits_com_lixo() {
        let d = raiz();
        let pacote = |portraits: Value| json!({ "app": "hub-rpg", "versao": 1, "portraits": portraits }).to_string();
        let lixo = pacote(json!({
            "portraits": [
                { "id": "a", "personagem": "Lia", "link": "https://evil.com/?view=x", "imagem": "../fora.png", "extra": 1 },
                { "id": "c d", "personagem": "Id ruim" },
                { "id": "e", "personagem": "" },
                { "id": "f", "personagem": "Eva", "link": "https://vdo.ninja/?push=x" },
            ],
            "arranjos": [{ "nome": "X", "molduras": { "a": { "x": "abc", "y": -5, "l": 500, "a": 0 }, "zz": {} } }],
            "atual": "Não existe",
        }));
        importar(d.path(), "B", &lixo, COM_LINKS).unwrap();
        let b = dados::ler(d.path(), "B", "portraits").unwrap().unwrap();
        assert_eq!(b["portraits"], json!([{ "id": "a", "personagem": "Lia" }, { "id": "f", "personagem": "Eva" }]));
        assert_eq!(b["arranjos"], json!([{ "nome": "X", "molduras": { "a": { "x": 0, "y": 0, "l": 100, "a": 5 } } }]));
        assert_eq!(b["atual"], json!("X"));
        // 51 portraits ou formato errado: o arquivo inteiro é recusado
        let muitos: Vec<Value> = (0..51).map(|i| json!({ "id": format!("p{i}"), "personagem": "P" })).collect();
        assert!(importar(d.path(), "B", &pacote(json!({ "portraits": muitos })), COM_LINKS).is_err());
        assert!(importar(d.path(), "B", &pacote(json!([1, 2])), COM_LINKS).is_err());
        // pacote antigo, sem portraits: não cria arquivo
        let antigo = json!({ "app": "hub-rpg", "versao": 1, "sites": [] }).to_string();
        importar(d.path(), "A", &antigo, COM_LINKS).unwrap();
        assert_eq!(dados::ler(d.path(), "A", "portraits").unwrap(), None);
    }
}
