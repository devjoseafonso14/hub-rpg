//! Moldes de ficha (ficha modular, fase B), em `<rpg>/.hub/moldes/*.json`.
//!
//! Formato: `{ "versao": 1, "nome": "...", "folhas": [{ "arquivo": "<imagem do RPG>", "pagina": 1,
//! "caixas": [{ "campo": "<caminho>", "x", "y", "l", "a" }] }] }`, com x, y, l, a em % da folha.
//! `pagina` fica pra fase C (PDF). O HUB só grava aqui no "Salvar" do editor de molde e nunca apaga.
//! O identificador de um molde é o nome do arquivo.

use crate::error::{HubError, HubResult};
use crate::{nomes, paths, sort};
use serde::Serialize;
use serde_json::{Map, Value, json};
use std::path::{Path, PathBuf};

const VERSAO: u64 = 1;
pub const MAX_FOLHAS: usize = 20;
pub const MAX_CAIXAS: usize = 300;
const MAX_NOME: usize = 60;
const MAX_CAMPO: usize = 200;
const MAX_ARQUIVO: usize = 500;
const MAX_PAGINA: u64 = 9999;
/// Lado mínimo de uma caixa, em % da folha.
const MIN_LADO: f64 = 1.0;
/// Fundos aceitos como folha: imagem ou PDF (fase C: a `pagina` diz qual página).
const EXTENSOES: [&str; 5] = ["png", "jpg", "jpeg", "webp", "pdf"];

#[derive(Debug, PartialEq, Serialize)]
pub struct MoldeResumo {
    pub arquivo: String,
    pub nome: String,
}

fn invalido(motivo: &str) -> HubError {
    HubError::Leitura(format!("molde ({motivo})"))
}

/// Confere o fundo de uma folha: caminho relativo do RPG, fora da `.hub`, com extensão aceita.
/// O número de páginas do PDF não é conferido aqui (o PDF pode mudar depois): o front avisa.
fn validar_imagem(arquivo: &str) -> HubResult<()> {
    let ruim = || invalido(&format!("imagem \"{arquivo}\" não serve"));
    if arquivo.len() > MAX_ARQUIVO || !paths::relativo_valido(arquivo) {
        return Err(ruim());
    }
    let primeira = arquivo.split(['/', '\\']).next().unwrap_or("");
    if primeira.eq_ignore_ascii_case(".hub") {
        return Err(ruim());
    }
    match arquivo.rsplit_once('.') {
        Some((_, e)) if EXTENSOES.iter().any(|x| e.eq_ignore_ascii_case(x)) => Ok(()),
        _ => Err(ruim()),
    }
}

// Fase D: limites do `rolar` e da `fonte` da caixa (os mesmos do front, `LIM_D` em `moldes.js`).
const QTD: (i64, i64) = (1, 20);
const LADOS: (i64, i64) = (2, 1000);
const MAX_BONUS: i64 = 999;
const TAMANHO: (i64, i64) = (10, 100);
const PESOS: [i64; 2] = [400, 700];
// T1 (texto nas caixas): pontos, posição, giro e cor (os mesmos de `LIM_T` em `moldes.js`).
const PONTOS: (i64, i64) = (4, 96);
const ALINHAR: [&str; 3] = ["esquerda", "centro", "direita"];
const VERTICAL: [&str; 3] = ["cima", "meio", "baixo"];
const GIROS: [i64; 3] = [0, 90, 270];

// T2 (estúdio do molde): o visual da caixa (os mesmos de `LIM_V` em `moldes.js`).
const OPACO: (i64, i64) = (0, 100);
const NIVEIS_BORDA: (i64, i64) = (0, 3);
const NIVEIS_CANTOS: (i64, i64) = (0, 3);
const NIVEIS_ESPACO: (i64, i64) = (0, 2);
const CHAVES_VISUAL: [&str; 7] = ["fundo", "opaco", "borda", "corBorda", "cantos", "sombra", "espaco"];

/// Cor `#rrggbb` (só esse formato; vai direto pro CSS).
fn cor_serve(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|c| c.is_ascii_hexdigit())
}
/// Fase E: o rótulo do PDF ligado à caixa (pra aprender), como `LIM_E.rotulo` em `moldes.js`.
const MAX_ROTULO: usize = 60;

/// Inteiro (sem fração) entre `min` e `max`.
fn inteiro(v: Option<&Value>, (min, max): (i64, i64)) -> Option<i64> {
    v.and_then(Value::as_i64).filter(|n| (min..=max).contains(n))
}

/// `rolar` da caixa: `{ qtd, lados, soma?: caminho | null, bonus? }`, devolvido só com essas chaves.
fn validar_rolar(v: &Value) -> HubResult<Value> {
    let o = v.as_object().ok_or_else(|| invalido("rolar inválido"))?;
    let qtd = inteiro(o.get("qtd"), QTD).ok_or_else(|| invalido("rolar: quantidade de dados inválida"))?;
    let lados = inteiro(o.get("lados"), LADOS).ok_or_else(|| invalido("rolar: lados inválidos"))?;
    let mut out = Map::new();
    out.insert("qtd".into(), json!(qtd));
    out.insert("lados".into(), json!(lados));
    match o.get("soma") {
        None => {}
        Some(Value::Null) => {
            out.insert("soma".into(), Value::Null);
        }
        Some(Value::String(s)) if !s.trim().is_empty() && s.chars().count() <= MAX_CAMPO => {
            out.insert("soma".into(), json!(s));
        }
        Some(_) => return Err(invalido("rolar: campo somado inválido")),
    }
    if let Some(b) = o.get("bonus") {
        let b = inteiro(Some(b), (-MAX_BONUS, MAX_BONUS)).ok_or_else(|| invalido("rolar: bônus inválido"))?;
        out.insert("bonus".into(), json!(b));
    }
    Ok(Value::Object(out))
}

/// `fonte` do molde ou da caixa: `{ tamanho?: "auto" | 10..100, pt?: 4..96, peso?: 400 | 700,
/// alinhar?, vertical?, giro?: 0 | 90 | 270, cor?: "#rrggbb" }`, nunca vazia; `tamanho` e `pt` não juntos.
fn validar_fonte(v: &Value) -> HubResult<Value> {
    let o = v.as_object().ok_or_else(|| invalido("fonte inválida"))?;
    let mut out = Map::new();
    if let Some(t) = o.get("tamanho") {
        if t.as_str() == Some("auto") {
            out.insert("tamanho".into(), json!("auto"));
        } else {
            let n = inteiro(Some(t), TAMANHO).ok_or_else(|| invalido("fonte: tamanho inválido"))?;
            out.insert("tamanho".into(), json!(n));
        }
    }
    if let Some(p) = o.get("pt") {
        let n = inteiro(Some(p), PONTOS).ok_or_else(|| invalido("fonte: pontos inválidos"))?;
        if out.contains_key("tamanho") {
            return Err(invalido("fonte: tamanho em % e em pontos juntos"));
        }
        out.insert("pt".into(), json!(n));
    }
    if let Some(p) = o.get("peso") {
        let n = p.as_i64().filter(|n| PESOS.contains(n)).ok_or_else(|| invalido("fonte: peso inválido"))?;
        out.insert("peso".into(), json!(n));
    }
    if let Some(a) = o.get("alinhar") {
        let a = a.as_str().filter(|a| ALINHAR.contains(a)).ok_or_else(|| invalido("fonte: alinhamento inválido"))?;
        out.insert("alinhar".into(), json!(a));
    }
    if let Some(v) = o.get("vertical") {
        let v = v.as_str().filter(|v| VERTICAL.contains(v)).ok_or_else(|| invalido("fonte: posição vertical inválida"))?;
        out.insert("vertical".into(), json!(v));
    }
    if let Some(g) = o.get("giro") {
        let g = g.as_i64().filter(|g| GIROS.contains(g)).ok_or_else(|| invalido("fonte: giro inválido"))?;
        out.insert("giro".into(), json!(g));
    }
    if let Some(c) = o.get("cor") {
        let c = c.as_str().filter(|c| cor_serve(c)).ok_or_else(|| invalido("fonte: cor inválida"))?;
        out.insert("cor".into(), json!(c));
    }
    if out.is_empty() {
        return Err(invalido("fonte vazia"));
    }
    Ok(Value::Object(out))
}

fn numero(v: Option<&Value>) -> Option<f64> {
    v.and_then(Value::as_f64).filter(|n| n.is_finite())
}

/// `visual` do molde ou da caixa: `{ fundo?, opaco?: 0..100, borda?: 0..3, corBorda?, cantos?: 0..3,
/// sombra?: bool, espaco?: 0..2 }`, cores `#rrggbb`; nunca vazio e sem chave desconhecida.
fn validar_visual(v: &Value) -> HubResult<Value> {
    let o = v.as_object().ok_or_else(|| invalido("visual inválido"))?;
    if o.is_empty() {
        return Err(invalido("visual vazio"));
    }
    if o.keys().any(|k| !CHAVES_VISUAL.contains(&k.as_str())) {
        return Err(invalido("visual: chave desconhecida"));
    }
    let mut out = Map::new();
    let cor = |k: &str, erro: &str| -> HubResult<Option<Value>> {
        match o.get(k) {
            None => Ok(None),
            Some(c) => c.as_str().filter(|c| cor_serve(c)).map(|c| Some(json!(c))).ok_or_else(|| invalido(erro)),
        }
    };
    let nivel = |k: &str, faixa: (i64, i64), erro: &str| -> HubResult<Option<Value>> {
        match o.get(k) {
            None => Ok(None),
            Some(n) => inteiro(Some(n), faixa).map(|n| Some(json!(n))).ok_or_else(|| invalido(erro)),
        }
    };
    let campos = [
        ("fundo", cor("fundo", "visual: fundo inválido")?),
        ("opaco", nivel("opaco", OPACO, "visual: transparência inválida")?),
        ("borda", nivel("borda", NIVEIS_BORDA, "visual: borda inválida")?),
        ("corBorda", cor("corBorda", "visual: cor da borda inválida")?),
        ("cantos", nivel("cantos", NIVEIS_CANTOS, "visual: cantos inválidos")?),
        ("espaco", nivel("espaco", NIVEIS_ESPACO, "visual: espaço inválido")?),
    ];
    for (k, valor) in campos {
        if let Some(valor) = valor {
            out.insert(k.into(), valor);
        }
    }
    if let Some(s) = o.get("sombra") {
        let s = s.as_bool().ok_or_else(|| invalido("visual: sombra inválida"))?;
        out.insert("sombra".into(), json!(s));
    }
    Ok(Value::Object(out))
}

/// Confere o molde inteiro e devolve só o que o formato conhece (o resto fica de fora).
pub fn validar(v: &Value) -> HubResult<Value> {
    let obj = v.as_object().ok_or_else(|| invalido("não é um objeto"))?;
    match obj.get("versao").and_then(Value::as_u64) {
        Some(VERSAO) => {}
        Some(n) if n > VERSAO => return Err(invalido("feito por uma versão mais nova do HUB")),
        _ => return Err(invalido("versão inválida")),
    }
    let nome = obj.get("nome").and_then(Value::as_str).map(str::trim).unwrap_or("");
    if nome.is_empty() || nome.chars().count() > MAX_NOME {
        return Err(invalido("nome vazio ou longo demais"));
    }
    let fonte = obj.get("fonte").map(validar_fonte).transpose()?;
    let visual = obj.get("visual").map(validar_visual).transpose()?;
    let folhas = obj.get("folhas").and_then(Value::as_array).ok_or_else(|| invalido("sem folhas"))?;
    if folhas.is_empty() || folhas.len() > MAX_FOLHAS {
        return Err(invalido(&format!("precisa de 1 a {MAX_FOLHAS} folhas")));
    }
    let mut limpas = Vec::with_capacity(folhas.len());
    for f in folhas {
        let arquivo = f.get("arquivo").and_then(Value::as_str).ok_or_else(|| invalido("folha sem imagem"))?;
        validar_imagem(arquivo)?;
        let pagina = f
            .get("pagina")
            .and_then(Value::as_u64)
            .filter(|p| (1..=MAX_PAGINA).contains(p))
            .ok_or_else(|| invalido("página inválida"))?;
        let caixas = f.get("caixas").and_then(Value::as_array).ok_or_else(|| invalido("folha sem caixas"))?;
        if caixas.len() > MAX_CAIXAS {
            return Err(invalido("caixas demais"));
        }
        let mut cx = Vec::with_capacity(caixas.len());
        for c in caixas {
            let campo = c.get("campo").and_then(Value::as_str).unwrap_or("");
            if campo.trim().is_empty() || campo.chars().count() > MAX_CAMPO {
                return Err(invalido("caixa sem campo"));
            }
            let (Some(x), Some(y), Some(l), Some(a)) =
                (numero(c.get("x")), numero(c.get("y")), numero(c.get("l")), numero(c.get("a")))
            else {
                return Err(invalido("caixa com número inválido"));
            };
            // folga de arredondamento: o front arredonda em 2 casas
            let cabe = |p: f64, t: f64| p >= 0.0 && t >= MIN_LADO && p + t <= 100.0 + 1e-6;
            if !cabe(x, l) || !cabe(y, a) {
                return Err(invalido("caixa fora da folha ou pequena demais"));
            }
            // os números vão como vieram (30 continua 30, não 30.0)
            let mut caixa = json!({ "campo": campo, "x": c["x"], "y": c["y"], "l": c["l"], "a": c["a"] });
            if let Some(r) = c.get("rolar") {
                caixa["rolar"] = validar_rolar(r)?;
            }
            if let Some(f) = c.get("fonte") {
                caixa["fonte"] = validar_fonte(f)?;
            }
            if let Some(v) = c.get("visual") {
                caixa["visual"] = validar_visual(v)?;
            }
            if let Some(r) = c.get("rotulo") {
                match r.as_str() {
                    Some(t) if !t.trim().is_empty() && t.chars().count() <= MAX_ROTULO => caixa["rotulo"] = json!(t),
                    _ => return Err(invalido("rótulo inválido")),
                }
            }
            cx.push(caixa);
        }
        limpas.push(json!({ "arquivo": arquivo, "pagina": pagina, "caixas": cx }));
    }
    let mut out = Map::new();
    out.insert("versao".into(), json!(VERSAO));
    out.insert("nome".into(), json!(nome));
    if let Some(f) = fonte {
        out.insert("fonte".into(), f);
    }
    if let Some(v) = visual {
        out.insert("visual".into(), v);
    }
    out.insert("folhas".into(), Value::Array(limpas));
    Ok(Value::Object(out))
}

fn validar_arquivo(arquivo: &str) -> HubResult<()> {
    nomes::validar_simples(arquivo, "json")
}

/// `<rpg>/.hub/moldes`, conferindo que não é um atalho pra fora do RPG (como `layouts.rs`).
fn pasta_moldes(raiz: &Path, rpg: &str, criar: bool) -> HubResult<Option<PathBuf>> {
    let pasta = paths::pasta_rpg(raiz, rpg)?;
    let dir = pasta.join(".hub").join("moldes");
    if criar {
        std::fs::create_dir_all(&dir).map_err(|_| HubError::Escrita(".hub/moldes".into()))?;
    } else if !dir.is_dir() {
        return Ok(None);
    }
    let real = dir.canonicalize().map_err(|_| HubError::Leitura(".hub/moldes".into()))?;
    if !real.starts_with(&pasta) {
        return Err(HubError::ForaDaRaiz(".hub/moldes".into()));
    }
    Ok(Some(real))
}

fn arquivo_existente(dir: &Path, arquivo: &str) -> HubResult<PathBuf> {
    validar_arquivo(arquivo)?;
    let caminho = dir.join(arquivo);
    match std::fs::symlink_metadata(&caminho) {
        Ok(m) if m.is_file() => Ok(caminho),
        _ => Err(HubError::NaoEncontrado(arquivo.to_string())),
    }
}

/// Os moldes do RPG. Arquivo estragado não trava a lista: fica de fora.
pub fn listar(raiz: &Path, rpg: &str) -> HubResult<Vec<MoldeResumo>> {
    let Some(dir) = pasta_moldes(raiz, rpg, false)? else {
        return Ok(Vec::new());
    };
    let leitura = std::fs::read_dir(&dir).map_err(|_| HubError::Leitura(".hub/moldes".into()))?;
    let mut moldes = Vec::new();
    for entrada in leitura.flatten() {
        let Ok(arquivo) = entrada.file_name().into_string() else {
            continue;
        };
        if !entrada.file_type().is_ok_and(|t| t.is_file() && !t.is_symlink()) || validar_arquivo(&arquivo).is_err() {
            continue;
        }
        let Ok(v) = carregar_de(&dir, &arquivo) else {
            continue;
        };
        let nome = v["nome"].as_str().unwrap_or_default().to_string();
        moldes.push(MoldeResumo { arquivo, nome });
    }
    moldes.sort_by(|a, b| sort::compara_nomes(&a.nome, &b.nome));
    Ok(moldes)
}

fn carregar_de(dir: &Path, arquivo: &str) -> HubResult<Value> {
    let caminho = arquivo_existente(dir, arquivo)?;
    let texto = std::fs::read_to_string(&caminho).map_err(|_| HubError::Leitura(arquivo.to_string()))?;
    let v: Value = serde_json::from_str(texto.trim_start_matches('\u{feff}'))
        .map_err(|_| HubError::Leitura(format!("{arquivo} (JSON inválido)")))?;
    validar(&v)
}

/// Um molde salvo, já conferido. Estragado dá erro (o front não grava por cima).
pub fn carregar(raiz: &Path, rpg: &str, arquivo: &str) -> HubResult<Value> {
    let dir = pasta_moldes(raiz, rpg, false)?.ok_or_else(|| HubError::NaoEncontrado(arquivo.to_string()))?;
    carregar_de(&dir, arquivo)
}

/// Salva um molde. Com `arquivo`, sobrescreve esse (o "Salvar" do molde aberto); sem, cria um
/// arquivo novo a partir do nome (repetido ganha ` (1)`...).
pub fn salvar(raiz: &Path, rpg: &str, molde: &Value, arquivo: Option<&str>) -> HubResult<MoldeResumo> {
    let limpo = validar(molde)?;
    let nome = limpo["nome"].as_str().unwrap_or_default().to_string();
    let dir = pasta_moldes(raiz, rpg, true)?.expect("criada acima");
    let arquivo = match arquivo {
        Some(a) => {
            validar_arquivo(a)?;
            a.to_string()
        }
        None => {
            let base = nomes::nome_de_arquivo(&nome, "Molde");
            let livre = nomes::livre(&base, |n| std::fs::symlink_metadata(dir.join(format!("{n}.json"))).is_ok());
            format!("{livre}.json")
        }
    };
    let destino = dir.join(&arquivo);
    if std::fs::symlink_metadata(&destino).is_ok_and(|m| !m.is_file()) {
        return Err(HubError::Escrita(arquivo)); // não sobrescreve pasta nem atalho
    }
    super::dados::gravar_json(&dir, &arquivo, &limpo)?;
    Ok(MoldeResumo { arquivo, nome })
}

#[tauri::command]
pub fn list_moldes(app: tauri::AppHandle, rpg: String) -> HubResult<Vec<MoldeResumo>> {
    listar(&super::raiz(&app)?, &rpg)
}

#[tauri::command]
pub fn load_molde(app: tauri::AppHandle, rpg: String, arquivo: String) -> HubResult<Value> {
    carregar(&super::raiz(&app)?, &rpg, &arquivo)
}

#[tauri::command]
pub fn save_molde(app: tauri::AppHandle, rpg: String, molde: Value, arquivo: Option<String>) -> HubResult<MoldeResumo> {
    salvar(&super::raiz(&app)?, &rpg, &molde, arquivo.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn fixture() -> Value {
        serde_json::from_str(include_str!("../../../src/ficha/fixtures/moldes.json")).unwrap()
    }

    /// Raiz temporária com um RPG vazio.
    fn raiz_temp(nome: &str) -> PathBuf {
        let raiz = std::env::temp_dir().join(format!("hub-moldes-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&raiz);
        fs::create_dir_all(raiz.join("R")).unwrap();
        raiz
    }

    #[test]
    fn fixture_bons_e_ruins_iguais_ao_front() {
        let f = fixture();
        for bom in f["bons"].as_array().unwrap() {
            let limpo = validar(bom).unwrap();
            assert_eq!(&limpo, bom, "ida e volta muda o molde");
        }
        for par in f["ruins"].as_array().unwrap() {
            assert!(validar(&par[1]).is_err(), "devia recusar: {}", par[0]);
        }
    }

    #[test]
    fn salva_lista_carrega_e_ignora_estragado() {
        let raiz = raiz_temp("ida");
        let bom = fixture()["bons"][0].clone();
        assert!(listar(&raiz, "R").unwrap().is_empty());
        let r = salvar(&raiz, "R", &bom, None).unwrap();
        assert_eq!(r, MoldeResumo { arquivo: "Fortaleza.json".into(), nome: "Fortaleza".into() });
        // de novo sem arquivo: nome livre
        assert_eq!(salvar(&raiz, "R", &bom, None).unwrap().arquivo, "Fortaleza (1).json");
        // com arquivo: sobrescreve
        assert_eq!(salvar(&raiz, "R", &bom, Some("Fortaleza.json")).unwrap().arquivo, "Fortaleza.json");
        assert_eq!(carregar(&raiz, "R", "Fortaleza.json").unwrap(), bom);
        fs::write(raiz.join("R/.hub/moldes/quebrado.json"), "{ nada").unwrap();
        fs::write(raiz.join("R/.hub/moldes/ruim.json"), r#"{"versao":1,"nome":"x","folhas":[]}"#).unwrap();
        assert_eq!(listar(&raiz, "R").unwrap().len(), 2);
        assert!(carregar(&raiz, "R", "quebrado.json").is_err());
        assert!(carregar(&raiz, "R", "ruim.json").is_err());
        // nome de arquivo vindo do front: um nome só
        assert!(carregar(&raiz, "R", "../x.json").is_err());
        assert!(salvar(&raiz, "R", &bom, Some("../fora.json")).is_err());
        // molde ruim não cria nada
        assert!(salvar(&raiz, "R", &fixture()["ruins"][0][1], None).is_err());
        assert_eq!(fs::read_dir(raiz.join("R/.hub/moldes")).unwrap().count(), 4);
        let _ = fs::remove_dir_all(&raiz);
    }

    #[test]
    fn campos_extras_ficam_de_fora() {
        let mut m = fixture()["bons"][0].clone();
        m["extra"] = json!(1);
        m["folhas"][0]["caixas"][0]["cor"] = json!("red");
        assert_eq!(validar(&m).unwrap(), fixture()["bons"][0]);
    }
}
