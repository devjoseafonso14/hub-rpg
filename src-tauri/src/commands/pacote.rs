//! Exportar e importar num `.json` só o que o mestre montou no HUB: layouts, listas da mesa de som,
//! sites favoritos e a cor do RPG. Serve de backup, pra levar pra outro PC ou pra mandar pra alguém.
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
use std::collections::BTreeSet;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri_plugin_dialog::DialogExt;

const VERSAO: u64 = 1;
const MAX_BYTES: u64 = 10 * 1024 * 1024;
const MAX_ITENS: usize = 500;

/// O que entra no arquivo (ao exportar) ou no RPG (ao importar).
#[derive(Debug, Clone, Copy, Default, Deserialize)]
pub struct Partes {
    layouts: bool,
    mesa: bool,
    sites: bool,
    cor: bool,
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
        out["mesa"] = json!({ "fundo": mesa.get("fundo"), "fila": mesa.get("fila"), "listas": mesa.get("listas") });
    }
    if partes.sites && let Some(sites) = dados::ler(raiz, rpg, "sites")? {
        out["sites"] = sites;
    }
    if partes.cor && let Some(cor) = info.get("cor") {
        out["cor"] = cor.clone();
    }
    Ok(out)
}

// ---------- conferir um arquivo ----------

/// Conteúdo já conferido de um arquivo exportado.
#[derive(Debug, Default)]
struct Pacote {
    rpg: String,
    layouts: Vec<(String, Value)>,
    fundo: Option<String>,
    /// Imagens e vídeos da live.
    fila: Vec<String>,
    listas: Vec<(String, Vec<Value>)>,
    /// Nome, endereço e pasta.
    sites: Vec<(String, String, Option<String>)>,
    cor: Option<String>,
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
            p.fundo = Some(p.caminho(mesa.get("fundo"))?);
        }
        for c in itens(mesa.get("fila"), "imagens da live")? {
            let c = p.caminho(Some(c))?;
            p.fila.push(c);
        }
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
        faltando: p.arquivos.iter().filter(|c| paths::resolver(&pasta, c).is_err()).cloned().collect(),
        sites_nos_layouts: p.sites_nos_layouts.into_iter().collect(),
        rpg: p.rpg,
        cor: p.cor,
    })
}

// ---------- importar ----------

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Entrou {
    layouts: usize,
    listas: usize,
    sites: usize,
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
        // sem fila salva, o fundo é a primeira dela (é assim que a mesa lê)
        let mut fila = match atual.mesa.get("fila") {
            Some(f) => lista_vazia(Some(f.clone())),
            None => atual.mesa.get("fundo").filter(|f| !f.is_null()).cloned().into_iter().collect(),
        };
        let antes = fila.len();
        for c in p.fila.iter().chain(fundo) {
            if !fila.iter().any(|x| x == c) {
                fila.push(c.as_str().into());
            }
        }
        if entrou.listas > 0 || fundo.is_some() || fila.len() > antes {
            let mesa = atual.mesa.as_object_mut().ok_or_else(|| HubError::Leitura("mesa.json".into()))?;
            mesa.insert("listas".into(), novas.into());
            mesa.insert("fila".into(), fila.into());
            if let Some(f) = fundo {
                mesa.insert("fundo".into(), f.as_str().into());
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
    if partes.cor && let Some(cor) = p.cor {
        let mut info = dados::ler(raiz, rpg, "rpg")?.unwrap_or_else(|| json!({}));
        let campos = info.as_object_mut().ok_or_else(|| HubError::Leitura("rpg.json".into()))?;
        campos.insert("cor".into(), cor.as_str().into());
        dados::gravar(raiz, rpg, "rpg", &info)?;
        entrou.cor = Some(cor);
    }
    Ok(entrou)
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

    const TUDO: Partes = Partes { layouts: true, mesa: true, sites: true, cor: true };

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
        assert_eq!(e, Entrou { layouts: 1, listas: 1, sites: 1, cor: Some("azul".into()) });
        assert_eq!(layouts::carregar(d.path(), "B", "Combate.json").unwrap()["dockview"], dock("regras.md"));
        let mesa = dados::ler(d.path(), "B", "mesa").unwrap().unwrap();
        let som = &mesa["listas"][0]["sons"][0];
        assert_eq!((&som["arquivo"], &som["volume"], &som["fim"]), (&json!("sons/vento.mp3"), &json!(40.0), &json!(3.5)));
        assert_ne!(som["id"], json!("1")); // id novo: o som não se confunde com o do outro RPG
        assert_eq!((&mesa["fundo"], &mesa["dock"]), (&json!("mapa.png"), &json!(null)));
        assert_eq!(mesa["fila"], json!(["mapa.png", "taverna.png"]));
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
}
