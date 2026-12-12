//! Pacote de ficha (ficha modular 2, fase G): a ficha `.md`, o molde dela e os fundos (imagem ou
//! PDF) num arquivo `.hubficha` só, pro mestre mandar pro jogador.
//!
//! Formato: `{ "app": "hub-rpg", "tipo": "ficha", "versao": 1, "ficha": { "caminho", "texto" },
//! "molde": {...} | null, "fundos": [{ "caminho", "base64" }] }`.
//!
//! O arquivo pode vir de outra pessoa: tudo é conferido na prévia, antes de qualquer gravação
//! (tamanho medido antes de ler, caminhos, extensões, base64, molde). Importar só grava no clique
//! "Importar" da prévia, cria arquivos novos (`create_new`) e nunca sobrescreve nem apaga: arquivo
//! igual byte a byte é reusado, nome ocupado ganha ` (1)`. O seletor de arquivo roda no Rust.

use super::moldes;
use crate::error::{HubError, HubResult};
use crate::{nomes, paths};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::Serialize;
use serde_json::{Value, json};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri_plugin_dialog::DialogExt;

const VERSAO: u64 = 1;
/// Pacote inteiro (medido antes de ler).
pub const MAX_PACOTE: u64 = 80 * 1024 * 1024;
/// Cada fundo (o mesmo limite do PDF da fase C).
pub const MAX_FUNDO: u64 = 50 * 1024 * 1024;
/// Texto da ficha.
const MAX_TEXTO: usize = 2 * 1024 * 1024;
const MAX_FUNDOS: usize = 8;
/// Folga no exportar pro resto do JSON (molde, escapes do texto).
const FOLGA: u64 = 1024 * 1024;
const EXT_FUNDO: [&str; 5] = ["png", "jpg", "jpeg", "webp", "pdf"];
/// Nomes que o Windows não deixa usar (com ou sem extensão).
const RESERVADOS: [&str; 22] = [
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9", "lpt1", "lpt2",
    "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

fn invalido(motivo: &str) -> HubError {
    HubError::Leitura(format!("pacote de ficha ({motivo})"))
}

// ---------------------------------------------------------------- conferir

/// Caminho relativo seguro pra criar no RPG: a regra de `paths` (sem `..`, `\`, `:`, oculto...) e
/// mais: sem nome reservado do Windows, sem ponto ou espaço no fim, com uma das extensões.
pub fn caminho_seguro(rel: &str, exts: &[&str]) -> bool {
    let Ok(partes) = paths::partes(rel) else { return false };
    if rel.chars().count() > 500 {
        return false;
    }
    for p in &partes {
        let base = p.split('.').next().unwrap_or("").trim().to_lowercase();
        if RESERVADOS.contains(&base.as_str()) || p.ends_with('.') || p.ends_with(' ') || p.starts_with(' ') {
            return false;
        }
        if p.chars().any(|c| matches!(c, '<' | '>' | '"' | '|' | '?' | '*')) {
            return false;
        }
    }
    match rel.rsplit_once('.') {
        Some((b, e)) => !b.is_empty() && !b.ends_with('/') && exts.iter().any(|x| e.eq_ignore_ascii_case(x)),
        None => false,
    }
}

/// O pacote lido e conferido (os fundos já decodificados).
#[derive(Debug, Clone)]
pub struct Pacote {
    pub ficha: String,
    pub texto: String,
    pub molde: Option<Value>,
    pub fundos: Vec<(String, Vec<u8>)>,
}

/// Confere tudo. Nada é gravado aqui.
pub fn conferir(conteudo: &str) -> HubResult<Pacote> {
    if conteudo.len() as u64 > MAX_PACOTE {
        return Err(invalido("grande demais"));
    }
    let v: Value = serde_json::from_str(conteudo.trim_start_matches('\u{feff}')).map_err(|_| invalido("não é um pacote de ficha"))?;
    if v.get("app").and_then(Value::as_str) != Some("hub-rpg") || v.get("tipo").and_then(Value::as_str) != Some("ficha") {
        return Err(invalido("não é um pacote de ficha"));
    }
    match v.get("versao").and_then(Value::as_u64) {
        Some(VERSAO) => {}
        Some(n) if n > VERSAO => return Err(invalido("feito por uma versão mais nova do HUB")),
        _ => return Err(invalido("versão inválida")),
    }
    let ficha = v["ficha"]["caminho"].as_str().unwrap_or("");
    if !caminho_seguro(ficha, &["md"]) {
        return Err(invalido("caminho da ficha"));
    }
    let texto = v["ficha"]["texto"].as_str().ok_or_else(|| invalido("ficha sem texto"))?;
    if texto.len() > MAX_TEXTO {
        return Err(invalido("ficha grande demais"));
    }
    let vazio = Vec::new();
    let lista = match v.get("fundos") {
        None | Some(Value::Null) => &vazio,
        Some(Value::Array(a)) => a,
        _ => return Err(invalido("fundos")),
    };
    if lista.len() > MAX_FUNDOS {
        return Err(invalido("fundos demais"));
    }
    let mut fundos: Vec<(String, Vec<u8>)> = Vec::new();
    for f in lista {
        let c = f["caminho"].as_str().unwrap_or("");
        if !caminho_seguro(c, &EXT_FUNDO) {
            return Err(invalido(&format!("caminho do fundo \"{c}\"")));
        }
        if fundos.iter().any(|(x, _)| x.eq_ignore_ascii_case(c)) {
            return Err(invalido("fundo repetido"));
        }
        let b64 = f["base64"].as_str().ok_or_else(|| invalido("fundo sem dados"))?;
        if (b64.len() as u64) / 4 * 3 > MAX_FUNDO + 3 {
            return Err(invalido("fundo grande demais"));
        }
        let bytes = STANDARD.decode(b64).map_err(|_| invalido("fundo estragado"))?;
        if bytes.len() as u64 > MAX_FUNDO {
            return Err(invalido("fundo grande demais"));
        }
        if !bytes_batem(c, &bytes) {
            return Err(invalido(&format!("o fundo \"{c}\" não é o que a extensão diz")));
        }
        fundos.push((c.to_string(), bytes));
    }
    let molde = match v.get("molde") {
        None | Some(Value::Null) => None,
        Some(m) => Some(moldes::validar(m)?),
    };
    match &molde {
        None if !fundos.is_empty() => return Err(invalido("fundo sem molde")),
        None => {}
        Some(m) => {
            let usados: Vec<&str> = m["folhas"].as_array().into_iter().flatten().filter_map(|f| f["arquivo"].as_str()).collect();
            if usados.iter().any(|u| !fundos.iter().any(|(c, _)| c == u)) {
                return Err(invalido("o molde usa um fundo que não está no pacote"));
            }
            if fundos.iter().any(|(c, _)| !usados.contains(&c.as_str())) {
                return Err(invalido("fundo que o molde não usa"));
            }
        }
    }
    Ok(Pacote { ficha: ficha.to_string(), texto: texto.to_string(), molde, fundos })
}

/// Os primeiros bytes batem com a extensão? (PNG, JPEG, WebP, PDF)
pub fn bytes_batem(caminho: &str, b: &[u8]) -> bool {
    let ext = caminho.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    match ext.as_str() {
        "png" => b.starts_with(b"\x89PNG\r\n\x1a\n"),
        "jpg" | "jpeg" => b.starts_with(&[0xFF, 0xD8, 0xFF]),
        "webp" => b.len() >= 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP",
        // o PDF pode ter um pouco de lixo antes do cabeçalho
        "pdf" => b[..b.len().min(1024)].windows(5).any(|w| w == b"%PDF-"),
        _ => false,
    }
}

// ---------------------------------------------------------------- planejar (onde cada coisa vai)

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Destino {
    /// Caminho no pacote (o do RPG do mestre).
    pub origem: String,
    /// Caminho no RPG de destino.
    pub destino: String,
    /// Já existe um arquivo igual byte a byte: é reusado, nada é gravado.
    pub reusa: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Plano {
    pub ficha: Destino,
    pub fundos: Vec<Destino>,
    /// { nome final, arquivo reusado (molde igual que já existe) }
    pub molde: Option<MoldeDestino>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MoldeDestino {
    pub nome: String,
    pub reusa: Option<String>,
}

/// Algo (arquivo, pasta ou atalho) já ocupa esse caminho?
fn ocupado(p: &Path) -> bool {
    std::fs::symlink_metadata(p).is_ok()
}

/// `a/b.png` → `a/b (1).png` (o primeiro nome livre na mesma pasta).
fn nome_livre(pasta: &Path, rel: &str, existe: impl Fn(&str) -> bool) -> String {
    let (dir, arquivo) = rel.rsplit_once('/').map_or(("", rel), |(d, a)| (d, a));
    let (base, ext) = arquivo.rsplit_once('.').unwrap_or((arquivo, ""));
    let montar = |b: &str| {
        let a = if ext.is_empty() { b.to_string() } else { format!("{b}.{ext}") };
        if dir.is_empty() { a } else { format!("{dir}/{a}") }
    };
    let livre = nomes::livre(base, |b| {
        let r = montar(b);
        existe(&r) || ocupado(&juntar(pasta, &r))
    });
    montar(&livre)
}

fn juntar(pasta: &Path, rel: &str) -> PathBuf {
    let mut p = pasta.to_path_buf();
    for parte in rel.split('/') {
        p.push(parte);
    }
    p
}

/// O arquivo do RPG tem exatamente esses bytes? (só arquivo comum, sem seguir atalho)
fn igual(p: &Path, bytes: &[u8]) -> bool {
    match std::fs::symlink_metadata(p) {
        Ok(m) if m.is_file() && m.len() == bytes.len() as u64 => std::fs::read(p).map(|b| b == bytes).unwrap_or(false),
        _ => false,
    }
}

/// O molde com os fundos trocados pelos caminhos do destino.
fn molde_com_fundos(molde: &Value, fundos: &[Destino], nome: &str) -> Value {
    let mut m = molde.clone();
    m["nome"] = json!(nome);
    if let Some(folhas) = m["folhas"].as_array_mut() {
        for f in folhas {
            if let Some(d) = f["arquivo"].as_str().and_then(|a| fundos.iter().find(|x| x.origem == a)) {
                f["arquivo"] = json!(d.destino);
            }
        }
    }
    m
}

/// Onde cada coisa do pacote vai ficar no RPG (olha o disco, não grava).
pub fn planejar(raiz: &Path, rpg: &str, p: &Pacote) -> HubResult<Plano> {
    let pasta = paths::pasta_rpg(raiz, rpg)?;
    let mut fundos: Vec<Destino> = Vec::new();
    for (c, bytes) in &p.fundos {
        let reusa = igual(&juntar(&pasta, c), bytes);
        let destino = if reusa { c.clone() } else { nome_livre(&pasta, c, |r| fundos.iter().any(|f| f.destino == r)) };
        fundos.push(Destino { origem: c.clone(), destino, reusa });
    }
    let molde = match &p.molde {
        None => None,
        Some(m) => {
            let nome = m["nome"].as_str().unwrap_or("Molde").to_string();
            let existentes = moldes::listar(raiz, rpg)?;
            let mesmo = existentes.iter().filter(|e| e.nome == nome).find(|e| {
                moldes::carregar(raiz, rpg, &e.arquivo).map(|v| v == molde_com_fundos(m, &fundos, &nome)).unwrap_or(false)
            });
            Some(match mesmo {
                Some(e) => MoldeDestino { nome, reusa: Some(e.arquivo.clone()) },
                None => MoldeDestino { nome: nomes::livre(&nome, |n| existentes.iter().any(|e| e.nome == n)), reusa: None },
            })
        }
    };
    let ficha = Destino { origem: p.ficha.clone(), destino: nome_livre(&pasta, &p.ficha, |_| false), reusa: false };
    Ok(Plano { ficha, fundos, molde })
}

// ---------------------------------------------------------------- a linha `molde:`

/// Põe `molde: "<nome>"` no 1º nível do cabeçalho: troca só essa linha (mantém o comentário) ou a
/// acrescenta logo depois do `---`. Sem cabeçalho, cria um. O resto do texto fica igual.
pub fn trocar_molde_no_cabecalho(texto: &str, nome: &str) -> String {
    let bom = texto.starts_with('\u{feff}');
    let corpo = texto.trim_start_matches('\u{feff}');
    let eol = if corpo.contains("\r\n") { "\r\n" } else { "\n" };
    let valor = serde_json::to_string(nome).unwrap_or_else(|_| "\"\"".into());
    let pre = if bom { "\u{feff}" } else { "" };
    let linhas: Vec<&str> = corpo.split_inclusive('\n').collect();
    // `---` com espaço no fim também abre/fecha o cabeçalho
    let sem_fim = |l: &str| l.trim_end_matches('\n').trim_end_matches('\r').trim_end_matches([' ', '\t']).to_string();
    let abre = linhas.first().map(|l| sem_fim(l) == "---").unwrap_or(false);
    let fecha = abre.then(|| linhas.iter().skip(1).position(|l| sem_fim(l) == "---" || sem_fim(l) == "...")).flatten().map(|i| i + 1);
    let Some(fecha) = fecha else {
        return format!("{pre}---{eol}molde: {valor}{eol}---{eol}{corpo}");
    };
    let mut out: Vec<String> = linhas.iter().map(|l| l.to_string()).collect();
    for i in 1..fecha {
        let l = sem_fim(&out[i]);
        let Some(resto) = l.strip_prefix("molde:") else { continue };
        let comentario = comentario_da_linha(resto);
        // o nome já é esse: a linha fica igual, byte a byte
        if valor_escrito(&resto[..resto.len() - comentario.len().saturating_sub(1).min(resto.len())]) == nome {
            return texto.to_string();
        }
        let fim = &out[i][l.len()..];
        out[i] = format!("molde: {valor}{comentario}{fim}");
        return pre.to_string() + &out.concat();
    }
    out.insert(1, format!("molde: {valor}{eol}"));
    pre.to_string() + &out.concat()
}

/// O valor de uma linha YAML simples, sem aspas (`"a"`, `'a'` ou `a`), ou "" se não der pra ler.
fn valor_escrito(v: &str) -> String {
    let v = v.trim();
    if v.starts_with('"') {
        return serde_json::from_str::<String>(v).unwrap_or_default();
    }
    if let Some(dentro) = v.strip_prefix('\'').and_then(|x| x.strip_suffix('\'')) {
        return dentro.replace("''", "'");
    }
    v.to_string()
}

/// ` # comentário` no fim de um valor YAML de uma linha (fora de aspas), ou "".
fn comentario_da_linha(resto: &str) -> String {
    let mut aspas: Option<char> = None;
    let cs: Vec<char> = resto.chars().collect();
    for (i, &c) in cs.iter().enumerate() {
        match aspas {
            Some(a) if c == a => aspas = None,
            Some(_) => {}
            None if c == '"' || c == '\'' => aspas = Some(c),
            None if c == '#' && i > 0 && cs[i - 1].is_whitespace() => {
                return format!(" {}", cs[i..].iter().collect::<String>());
            }
            None => {}
        }
    }
    String::new()
}

// ---------------------------------------------------------------- gravar

/// O que entrou (e o que não) no importar.
#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Entrou {
    pub ficha: Option<String>,
    pub molde: Option<String>,
    pub fundos: Vec<String>,
    pub reusados: Vec<String>,
    pub erro: Option<String>,
}

/// Cria as pastas que faltam dentro do RPG, recusando atalho/junction no caminho.
fn criar_pastas(pasta: &Path, rel: &str) -> HubResult<()> {
    let mut atual = pasta.to_path_buf();
    let partes: Vec<&str> = rel.split('/').collect();
    for parte in &partes[..partes.len() - 1] {
        atual.push(parte);
        match std::fs::symlink_metadata(&atual) {
            Ok(m) if m.file_type().is_symlink() || !m.is_dir() => return Err(HubError::ForaDaRaiz(rel.into())),
            Ok(_) => {}
            Err(_) => std::fs::create_dir(&atual).map_err(|_| HubError::Escrita(rel.into()))?,
        }
    }
    let real = atual.canonicalize().map_err(|_| HubError::Escrita(rel.into()))?;
    if !real.starts_with(pasta) {
        return Err(HubError::ForaDaRaiz(rel.into()));
    }
    Ok(())
}

/// Cria um arquivo novo (nunca por cima). Ocupado no meio tempo: o próximo nome livre.
fn criar_arquivo(pasta: &Path, rel: &str, bytes: &[u8]) -> HubResult<String> {
    criar_pastas(pasta, rel)?;
    let mut nome = rel.to_string();
    for _ in 0..100 {
        match std::fs::OpenOptions::new().write(true).create_new(true).open(juntar(pasta, &nome)) {
            Ok(mut f) => {
                f.write_all(bytes).map_err(|_| HubError::Escrita(nome.clone()))?;
                return Ok(nome);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => nome = nome_livre(pasta, rel, |_| false),
            Err(_) => return Err(HubError::Escrita(nome)),
        }
    }
    Err(HubError::JaExiste(rel.into()))
}

/// Grava o pacote no RPG: fundos → molde → ficha. Falha no meio: o que entrou fica (nada é apagado)
/// e `erro` diz onde parou.
pub fn importar(raiz: &Path, rpg: &str, p: &Pacote) -> HubResult<Entrou> {
    let pasta = paths::pasta_rpg(raiz, rpg)?;
    let plano = planejar(raiz, rpg, p)?;
    let mut e = Entrou::default();
    let mut fundos = Vec::new();
    let passo = (|| -> HubResult<()> {
        for (d, (_, bytes)) in plano.fundos.iter().zip(&p.fundos) {
            if d.reusa {
                e.reusados.push(d.destino.clone());
                fundos.push(d.clone());
            } else {
                let feito = criar_arquivo(&pasta, &d.destino, bytes)?;
                e.fundos.push(feito.clone());
                fundos.push(Destino { destino: feito, ..d.clone() });
            }
        }
        let mut texto = p.texto.clone();
        if let (Some(m), Some(md)) = (&p.molde, &plano.molde) {
            match &md.reusa {
                Some(arq) => e.reusados.push(format!(".hub/moldes/{arq}")),
                None => {
                    let feito = moldes::salvar(raiz, rpg, &molde_com_fundos(m, &fundos, &md.nome), None)?;
                    e.molde = Some(feito.nome);
                }
            }
            // a ficha aponta pro molde pelo nome final (mudou de nome ou não)
            texto = trocar_molde_no_cabecalho(&texto, &md.nome);
        }
        e.ficha = Some(criar_arquivo(&pasta, &plano.ficha.destino, texto.as_bytes())?);
        Ok(())
    })();
    if let Err(err) = passo {
        e.erro = Some(err.to_string());
    }
    Ok(e)
}

// ---------------------------------------------------------------- exportar

/// Monta o pacote a partir da ficha (`texto` já vem do front, em branco ou como está) e do molde.
pub fn montar(raiz: &Path, rpg: &str, ficha: &str, texto: &str, molde: Option<&str>) -> HubResult<Value> {
    if !caminho_seguro(ficha, &["md"]) || texto.len() > MAX_TEXTO {
        return Err(HubError::CaminhoInvalido(ficha.into()));
    }
    let pasta = paths::pasta_rpg(raiz, rpg)?;
    let mut fundos = Vec::new();
    let mut total = texto.len() as u64;
    let molde = match molde {
        None => Value::Null,
        Some(arq) => {
            let m = moldes::carregar(raiz, rpg, arq)?;
            let mut vistos: Vec<String> = Vec::new();
            for f in m["folhas"].as_array().into_iter().flatten() {
                let c = f["arquivo"].as_str().unwrap_or("");
                if vistos.iter().any(|v| v == c) {
                    continue;
                }
                // o importar exige isso: melhor recusar aqui do que exportar um pacote que não entra
                if !caminho_seguro(c, &EXT_FUNDO) {
                    return Err(HubError::Leitura(format!("{c} (o pacote não leva esse fundo)")));
                }
                let real = paths::resolver(&pasta, c)?;
                let tam = std::fs::metadata(&real).map_err(|_| HubError::Leitura(c.into()))?.len();
                total += tam / 3 * 4 + 4;
                // folga de 1 MB pro JSON do molde e os escapes do texto
                if tam > MAX_FUNDO || total > MAX_PACOTE - FOLGA {
                    return Err(HubError::Leitura(format!("{c} (grande demais pro pacote)")));
                }
                let bytes = std::fs::read(&real).map_err(|_| HubError::Leitura(c.into()))?;
                fundos.push(json!({ "caminho": c, "base64": STANDARD.encode(bytes) }));
                vistos.push(c.to_string());
            }
            m
        }
    };
    let out = json!({ "app": "hub-rpg", "tipo": "ficha", "versao": VERSAO, "ficha": { "caminho": ficha, "texto": texto }, "molde": molde, "fundos": fundos });
    // conta o JSON inteiro: o que sai daqui tem que caber no importar
    if serde_json::to_string(&out).map(|t| t.len() as u64).unwrap_or(u64::MAX) > MAX_PACOTE {
        return Err(HubError::Leitura("o pacote passa de 80 MB".into()));
    }
    Ok(out)
}

// ---------------------------------------------------------------- comandos

/// O pacote entre a prévia e o importar: um de cada vez, solto ao importar, cancelar ou nova prévia.
static PENDENTE: Mutex<Option<(u64, String, Pacote)>> = Mutex::new(None);
static PROXIMO: AtomicU64 = AtomicU64::new(1);

fn soltar() {
    if let Ok(mut p) = PENDENTE.lock() {
        *p = None;
    }
}

/// Exporta a ficha: pergunta onde salvar. Devolve o nome do arquivo, ou null se cancelou.
#[tauri::command]
pub async fn export_ficha(app: tauri::AppHandle, rpg: String, ficha: String, texto: String, molde: Option<String>) -> HubResult<Option<String>> {
    let pacote = montar(&super::raiz(&app)?, &rpg, &ficha, &texto, molde.as_deref())?;
    let erro = |o: &str| HubError::Escrita(o.to_string());
    let json = serde_json::to_string(&pacote).map_err(|_| erro("pacote"))?;
    let base = ficha.rsplit('/').next().unwrap_or("Ficha").trim_end_matches(".md");
    let escolha = app
        .dialog()
        .file()
        .set_title("Exportar o pacote da ficha")
        .add_filter("Pacote de ficha do HUB", &["hubficha"])
        .set_file_name(format!("{}.hubficha", nomes::nome_de_arquivo(base, "Ficha")))
        .blocking_save_file();
    let Some(escolha) = escolha else { return Ok(None) };
    let destino = escolha.into_path().map_err(|_| erro("arquivo escolhido"))?;
    let nome = destino.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    std::fs::write(&destino, json).map_err(|_| erro(&nome))?;
    Ok(Some(nome))
}

/// Escolhe um `.hubficha`, confere e diz onde cada coisa vai ficar. Não grava nada.
#[tauri::command]
pub async fn preview_ficha(app: tauri::AppHandle, rpg: String) -> HubResult<Option<Value>> {
    soltar();
    let escolha = app.dialog().file().set_title("Importar um pacote de ficha").add_filter("Pacote de ficha do HUB", &["hubficha"]).blocking_pick_file();
    let Some(escolha) = escolha else { return Ok(None) };
    let arquivo = escolha.into_path().map_err(|_| invalido("caminho"))?;
    // mede antes de ler
    if std::fs::metadata(&arquivo).map_err(|_| invalido("não deu pra ler"))?.len() > MAX_PACOTE {
        return Err(invalido("grande demais (até 80 MB)"));
    }
    let conteudo = std::fs::read_to_string(&arquivo).map_err(|_| invalido("não é texto"))?;
    let pacote = conferir(&conteudo)?;
    drop(conteudo);
    let plano = planejar(&super::raiz(&app)?, &rpg, &pacote)?;
    let id = PROXIMO.fetch_add(1, Ordering::Relaxed);
    *PENDENTE.lock().map_err(|_| invalido("ocupado"))? = Some((id, rpg, pacote));
    Ok(Some(json!({ "id": id, "plano": plano })))
}

/// Importa o pacote da última prévia (o id é usado uma vez só).
#[tauri::command]
pub fn import_ficha(app: tauri::AppHandle, rpg: String, id: u64) -> HubResult<Entrou> {
    let pendente = {
        let mut trava = PENDENTE.lock().map_err(|_| invalido("ocupado"))?;
        // só tira se for a prévia certa: um id velho não apaga a de outra janela
        if !matches!(trava.as_ref(), Some((i, r, _)) if *i == id && *r == rpg) {
            return Err(invalido("já importado ou a prévia expirou: escolha o arquivo de novo"));
        }
        trava.take()
    };
    match pendente {
        Some((_, _, pacote)) => importar(&super::raiz(&app)?, &rpg, &pacote),
        None => Err(invalido("já importado")),
    }
}

/// Cancelou a prévia: solta o pacote da memória.
#[tauri::command]
pub fn cancel_ficha() {
    soltar();
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn rpg() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        fs::create_dir_all(d.path().join("M/Fichas")).unwrap();
        fs::create_dir_all(d.path().join("J")).unwrap();
        fs::write(d.path().join("M/Fichas/branca.png"), PNG).unwrap();
        let molde = json!({ "versao": 1, "nome": "Fortaleza", "folhas": [{ "arquivo": "Fichas/branca.png", "pagina": 1,
            "caixas": [{ "campo": "força", "x": 1, "y": 1, "l": 5, "a": 5, "rotulo": "FORÇA", "rolar": { "qtd": 1, "lados": 20, "soma": "força" } }] }] });
        moldes::salvar(d.path(), "M", &molde, None).unwrap();
        d
    }

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\nresto";
    const TEXTO: &str = "---\nforça: 3 # atributo\nmolde: Fortaleza\nvalores: [força]\n---\nCorpo\n";

    fn pacote(d: &Path) -> String {
        montar(d, "M", "Fichas/Guerreiro.md", TEXTO, Some("Fortaleza.json")).unwrap().to_string()
    }

    /// Todos os arquivos (menos os da .hub) e os bytes, pra conferir que nada existente mudou.
    fn foto(p: &Path) -> Vec<(PathBuf, Vec<u8>)> {
        let mut out = Vec::new();
        for e in fs::read_dir(p).unwrap().flatten() {
            if e.path().is_dir() {
                out.extend(foto(&e.path()));
            } else {
                out.push((e.path(), fs::read(e.path()).unwrap()));
            }
        }
        out.sort();
        out
    }

    #[test]
    fn exporta_e_importa_em_rpg_vazio() {
        let d = rpg();
        let p = conferir(&pacote(d.path())).unwrap();
        assert_eq!(p.fundos, vec![("Fichas/branca.png".to_string(), PNG.to_vec())]);
        let e = importar(d.path(), "J", &p).unwrap();
        assert_eq!(e.erro, None);
        assert_eq!(e.ficha.as_deref(), Some("Fichas/Guerreiro.md"));
        assert_eq!(e.fundos, ["Fichas/branca.png"]);
        assert_eq!(e.molde.as_deref(), Some("Fortaleza"));
        assert_eq!(fs::read(d.path().join("J/Fichas/branca.png")).unwrap(), PNG);
        let md = fs::read_to_string(d.path().join("J/Fichas/Guerreiro.md")).unwrap();
        assert_eq!(md, TEXTO); // o nome do molde não mudou: a ficha entra igual, byte a byte
        let m = moldes::carregar(d.path(), "J", "Fortaleza.json").unwrap();
        assert_eq!(m["folhas"][0]["caixas"][0]["rotulo"], "FORÇA");
        assert_eq!(m["folhas"][0]["caixas"][0]["rolar"]["lados"], 20);
    }

    #[test]
    fn importar_duas_vezes_reusa_os_iguais_e_nao_mexe_no_que_existe() {
        let d = rpg();
        let p = conferir(&pacote(d.path())).unwrap();
        importar(d.path(), "J", &p).unwrap();
        let antes = foto(&d.path().join("J"));
        let e = importar(d.path(), "J", &p).unwrap();
        assert_eq!(e.ficha.as_deref(), Some("Fichas/Guerreiro (1).md"));
        assert!(e.fundos.is_empty() && e.molde.is_none());
        assert_eq!(e.reusados, ["Fichas/branca.png", ".hub/moldes/Fortaleza.json"]);
        let depois = foto(&d.path().join("J"));
        for (c, b) in &antes {
            assert_eq!(depois.iter().find(|(x, _)| x == c).map(|(_, y)| y), Some(b), "{c:?} mudou");
        }
        assert_eq!(depois.len(), antes.len() + 1);
    }

    #[test]
    fn nome_ocupado_renomeia_e_acerta_molde_e_linha() {
        let d = rpg();
        let p = conferir(&pacote(d.path())).unwrap();
        fs::create_dir_all(d.path().join("J/Fichas")).unwrap();
        fs::write(d.path().join("J/Fichas/branca.png"), "outra imagem").unwrap();
        let outro = json!({ "versao": 1, "nome": "Fortaleza", "folhas": [{ "arquivo": "x.png", "pagina": 1, "caixas": [] }] });
        moldes::salvar(d.path(), "J", &outro, None).unwrap();
        let plano = planejar(d.path(), "J", &p).unwrap();
        assert_eq!(plano.fundos[0].destino, "Fichas/branca (1).png");
        assert_eq!(plano.molde, Some(MoldeDestino { nome: "Fortaleza (1)".into(), reusa: None }));
        let e = importar(d.path(), "J", &p).unwrap();
        assert_eq!(e.fundos, ["Fichas/branca (1).png"]);
        assert_eq!(fs::read_to_string(d.path().join("J/Fichas/branca.png")).unwrap(), "outra imagem");
        let novo = moldes::listar(d.path(), "J").unwrap().into_iter().find(|m| m.nome == "Fortaleza (1)").unwrap();
        let m = moldes::carregar(d.path(), "J", &novo.arquivo).unwrap();
        assert_eq!(m["folhas"][0]["arquivo"], "Fichas/branca (1).png");
        let md = fs::read_to_string(d.path().join("J/Fichas/Guerreiro.md")).unwrap();
        assert!(md.contains("molde: \"Fortaleza (1)\"\n"));
    }

    #[test]
    fn pacote_ruim_e_recusado_sem_gravar() {
        let d = rpg();
        let bom: Value = serde_json::from_str(&pacote(d.path())).unwrap();
        let com = |f: &dyn Fn(&mut Value)| {
            let mut v = bom.clone();
            f(&mut v);
            v.to_string()
        };
        let ruins = [
            com(&|v| v["tipo"] = json!("rpg")),
            com(&|v| v["versao"] = json!(2)),
            com(&|v| v["ficha"]["caminho"] = json!("../fora.md")),
            com(&|v| v["ficha"]["caminho"] = json!("C:/x.md")),
            com(&|v| v["ficha"]["caminho"] = json!(".hub/x.md")),
            com(&|v| v["ficha"]["caminho"] = json!("a\\b.md")),
            com(&|v| v["ficha"]["caminho"] = json!("CON.md")),
            com(&|v| v["ficha"]["caminho"] = json!("Fichas/nul")),
            com(&|v| v["ficha"]["caminho"] = json!("pasta./x.md")),
            com(&|v| v["ficha"]["caminho"] = json!("x.exe")),
            com(&|v| v["fundos"][0]["caminho"] = json!("Fichas/branca.exe")),
            com(&|v| v["fundos"][0]["base64"] = json!("%%%")),
            com(&|v| v["molde"]["folhas"][0]["arquivo"] = json!("outra.png")),
            com(&|v| v["molde"] = json!(null)),
            com(&|v| v["molde"]["versao"] = json!(9)),
            // bytes que não são PNG com nome .png
            com(&|v| v["fundos"][0]["base64"] = json!(STANDARD.encode(b"MZ executavel"))),
        ];
        for r in &ruins {
            assert!(conferir(r).is_err(), "devia recusar: {r:.120}");
        }
        assert!(conferir("{ nada").is_err());
        assert!(!d.path().join("J/Fichas").exists());
    }

    #[test]
    fn linha_molde_troca_mantem_comentario_e_cria_cabecalho() {
        assert_eq!(trocar_molde_no_cabecalho("---\nmolde: 'A' # c\nx: 1\n---\n", "B"), "---\nmolde: \"B\" # c\nx: 1\n---\n");
        assert_eq!(trocar_molde_no_cabecalho("---\r\nx: 1\r\n---\r\nc", "B"), "---\r\nmolde: \"B\"\r\nx: 1\r\n---\r\nc");
        // `---` com espaço no fim: o mesmo cabeçalho, sem criar outro
        assert_eq!(trocar_molde_no_cabecalho("--- \nx: 1\n---  \n", "B"), "--- \nmolde: \"B\"\nx: 1\n---  \n");
        assert_eq!(trocar_molde_no_cabecalho("sem cabeçalho", "B"), "---\nmolde: \"B\"\n---\nsem cabeçalho");
        // só no 1º nível: `molde:` dentro de grupo fica
        assert_eq!(trocar_molde_no_cabecalho("---\ng:\n  molde: x\n---\n", "B"), "---\nmolde: \"B\"\ng:\n  molde: x\n---\n");
        assert_eq!(trocar_molde_no_cabecalho("\u{feff}---\nmolde: a\n---\n", "B"), "\u{feff}---\nmolde: \"B\"\n---\n");
        // o nome não mudou: o texto fica igual, byte a byte (com ou sem aspas e comentário)
        for t in ["---\r\nmolde:   Fortaleza   # c\r\n---\r\n", "---\nmolde: 'Forta''leza'\n---\n", "---\nmolde: \"Fortaleza\"\n---\nx"] {
            let nome = if t.contains("''") { "Forta'leza" } else { "Fortaleza" };
            assert_eq!(trocar_molde_no_cabecalho(t, nome), t);
        }
    }

    #[test]
    fn ficha_sem_molde_vai_sozinha() {
        let d = rpg();
        let p = conferir(&montar(d.path(), "M", "F.md", "texto", None).unwrap().to_string()).unwrap();
        let e = importar(d.path(), "J", &p).unwrap();
        assert_eq!((e.ficha.as_deref(), e.molde, e.fundos.len()), (Some("F.md"), None, 0));
        assert_eq!(fs::read_to_string(d.path().join("J/F.md")).unwrap(), "texto");
    }
}

#[cfg(test)]
mod tests_bytes {
    use super::*;

    #[test]
    fn assinatura_dos_fundos() {
        assert!(bytes_batem("a.png", b"\x89PNG\r\n\x1a\n..."));
        assert!(bytes_batem("a.JPG", &[0xFF, 0xD8, 0xFF, 0xE0]));
        assert!(bytes_batem("a.webp", b"RIFF\0\0\0\0WEBPVP8 "));
        assert!(bytes_batem("a.pdf", b"\n\n%PDF-1.7"));
        assert!(!bytes_batem("a.png", b"GIF89a"));
        assert!(!bytes_batem("a.pdf", b"nada"));
        assert!(!bytes_batem("a.gif", b"GIF89a"));
    }

}

#[cfg(test)]
mod tests_qa {
    use super::*;
    use std::fs;

    const PDF: &[u8] = b"%PDF-1.7\nconteudo do pdf";
    const PNG: &[u8] = b"\x89PNG\r\n\x1a\nresto";

    fn hashes(p: &Path) -> Vec<(PathBuf, Vec<u8>)> {
        let mut out = Vec::new();
        for e in fs::read_dir(p).unwrap().flatten() {
            if e.path().is_dir() { out.extend(hashes(&e.path())); } else { out.push((e.path(), fs::read(e.path()).unwrap())); }
        }
        out.sort();
        out
    }

    #[test]
    fn qa_png_e_pdf_acento_espaco_rpg_json_intacto_e_truncado() {
        let d = tempfile::tempdir().unwrap();
        let m = d.path().join("Mestre Épico");
        let j = d.path().join("Jogador Ação");
        fs::create_dir_all(m.join("Fichas")).unwrap();
        fs::create_dir_all(j.join("Fichas")).unwrap();
        fs::write(m.join("Fichas/fundo ação.png"), PNG).unwrap();
        fs::write(m.join("Fichas/Livro.PDF"), PDF).unwrap();
        fs::write(j.join("rpg.json"), "{\"papel\":\"jogador\"}").unwrap();
        fs::write(j.join("Fichas/Livro.PDF"), b"%PDF-1.4 outro").unwrap(); // mesmo nome, bytes diferentes
        let mk = |nome: &str, arq: &str| json!({ "versao": 1, "nome": nome, "folhas": [{ "arquivo": arq, "pagina": 1, "caixas": [{ "campo": "x", "x": 1, "y": 1, "l": 5, "a": 5, "rolar": { "qtd": 1, "lados": 20, "soma": "x" } }] }] });
        moldes::salvar(d.path(), "Mestre Épico", &mk("MPng", "Fichas/fundo ação.png"), None).unwrap();
        moldes::salvar(d.path(), "Mestre Épico", &mk("MPdf", "Fichas/Livro.PDF"), None).unwrap();
        let antes = hashes(&j);
        let pn = montar(d.path(), "Mestre Épico", "Fichas/Ficha ç.md", "---\nx: 0\nmolde: MPng\n---\n", Some("MPng.json")).unwrap().to_string();
        let pd = montar(d.path(), "Mestre Épico", "Fichas/Ficha pdf.md", "---\nx: 0\nmolde: MPdf\n---\n", Some("MPdf.json")).unwrap().to_string();
        // truncado e bytes trocados: nada grava
        for ruim in [pn[..pn.len() / 2].to_string(), pd[..pd.len() - 5].to_string(), pn.replacen("iVBOR", "iV!OR", 1)] {
            let r = conferir(&ruim);
            if let Ok(p) = r { panic!("devia recusar, fundos={}", p.fundos.len()); }
        }
        assert_eq!(hashes(&j), antes);
        let e1 = importar(&d.path().to_path_buf().join(""), "Jogador Ação", &conferir(&pn).unwrap()).unwrap();
        assert_eq!(e1.erro, None);
        let e2 = importar(d.path(), "Jogador Ação", &conferir(&pd).unwrap()).unwrap();
        assert_eq!(e2.erro, None);
        assert_eq!(e2.fundos, ["Fichas/Livro (1).PDF"]);
        let md = fs::read_to_string(j.join("Fichas/Ficha pdf.md")).unwrap();
        assert!(md.contains("MPdf"), "{md}");
        let novo = moldes::listar(d.path(), "Jogador Ação").unwrap();
        let mp = novo.iter().find(|x| x.nome.starts_with("MPdf")).unwrap();
        let mm = moldes::carregar(d.path(), "Jogador Ação", &mp.arquivo).unwrap();
        assert_eq!(mm["folhas"][0]["arquivo"], "Fichas/Livro (1).PDF");
        // tudo que existia continua igual; rpg.json intacto
        let depois = hashes(&j);
        for (c, b) in &antes { assert_eq!(depois.iter().find(|(x, _)| x == c).map(|(_, y)| y), Some(b), "{c:?}"); }
        assert_eq!(fs::read_to_string(j.join("rpg.json")).unwrap(), "{\"papel\":\"jogador\"}");
        // reimporta o PNG: fundo reusado, ficha (1), sem (1) (1)
        let e3 = importar(d.path(), "Jogador Ação", &conferir(&pn).unwrap()).unwrap();
        assert!(e3.fundos.is_empty());
        assert_eq!(e3.ficha.as_deref(), Some("Fichas/Ficha ç (1).md"));
        let e4 = importar(d.path(), "Jogador Ação", &conferir(&pn).unwrap()).unwrap();
        assert_eq!(e4.ficha.as_deref(), Some("Fichas/Ficha ç (2).md"));
    }
}
