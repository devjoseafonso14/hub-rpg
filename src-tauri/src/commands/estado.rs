//! Estado em jogo das fichas `.md` (etapa 10, parte B): o que muda na sessão (números, condições,
//! anotações) fica em `<rpg>/.hub/estado/<ficha>.json`, espelhando o caminho da ficha
//! (`personagens/lyra.md` → `.hub/estado/personagens/lyra.md.json`). A ficha `.md` nunca é tocada.
//!
//! O nome do arquivo vem de um caminho do front, então:
//! - o texto passa por `paths::partes` (sem `..`, absoluto, `\`, `:`, oculto como `.hub`), tem que
//!   terminar em `.md` e não pode usar nome reservado do Windows (`CON`, `NUL`...);
//! - no disco, `.hub/estado` é conferida (já resolvida) antes de criar qualquer subpasta, e cada
//!   subpasta é criada uma a uma e conferida de novo: um atalho/junção dentro de `.hub/estado`
//!   nunca leva a criar ou gravar fora dela.

use crate::error::{HubError, HubResult};
use crate::paths;
use serde_json::Value;
use std::path::{Path, PathBuf};

/// Versão que o HUB grava. A 1 (etapa 10: `numeros` por nome) ainda é lida; a 2 (ficha modular:
/// `campos` por caminho, com `bonus`) é a única gravada.
pub const VERSAO: u64 = 2;
const MAX_BYTES: usize = 64 * 1024;
const MAX_NUMEROS: usize = 50;
const MAX_NOME: usize = 60;
const MAX_CAMPOS: usize = 200;
const MAX_CAMINHO: usize = 200;
const MAX_VALOR: f64 = 1e9;
const MAX_CONDICOES: usize = 30;
const MAX_CONDICAO: usize = 60;
const MAX_NOTAS: usize = 4000;

/// Nome que o Windows reserva (com ou sem extensão), ou que ele estragaria (ponto/espaço no fim).
fn reservado(parte: &str) -> bool {
    if parte.ends_with('.') || parte.ends_with(' ') {
        return true;
    }
    let raiz = parte.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    matches!(raiz.as_str(), "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$")
        || ((raiz.starts_with("COM") || raiz.starts_with("LPT"))
            && raiz.len() == 4
            && raiz.as_bytes()[3].is_ascii_digit()
            && raiz.as_bytes()[3] != b'0')
}

/// Partes do caminho da ficha, já validadas. A mesma conferência vale pra ler e pra gravar.
pub(super) fn partes_da_ficha(ficha: &str) -> HubResult<Vec<&str>> {
    let invalido = || HubError::CaminhoInvalido(ficha.to_string());
    let partes = paths::partes(ficha)?;
    let ultima = partes.last().ok_or_else(invalido)?;
    if !ultima.to_ascii_lowercase().ends_with(".md") || ultima.len() <= 3 {
        return Err(invalido());
    }
    if partes.iter().any(|p| reservado(p)) {
        return Err(invalido());
    }
    Ok(partes)
}

/// Cria (se pedir) e resolve `atual/nome`, conferindo que ficou dentro de `limite`.
/// `None` = não existe e não era pra criar.
fn entrar(atual: &Path, nome: &str, limite: &Path, criar: bool) -> HubResult<Option<PathBuf>> {
    let alvo = atual.join(nome);
    if !alvo.exists() {
        if !criar {
            return Ok(None);
        }
        std::fs::create_dir(&alvo).map_err(|_| HubError::Escrita(".hub/estado".into()))?;
    }
    let real = alvo.canonicalize().map_err(|_| HubError::Leitura(".hub/estado".into()))?;
    if !real.starts_with(limite) || !real.is_dir() {
        return Err(HubError::ForaDaRaiz(".hub/estado".into()));
    }
    Ok(Some(real))
}

/// Pasta onde fica o estado da ficha e o nome do arquivo. `None` = ainda não tem (só ao ler).
fn lugar(raiz: &Path, rpg: &str, ficha: &str, criar: bool) -> HubResult<Option<(PathBuf, String)>> {
    let partes = partes_da_ficha(ficha)?;
    let base = paths::pasta_rpg(raiz, rpg)?; // já resolvida
    let Some(hub) = entrar(&base, ".hub", &base, criar)? else {
        return Ok(None);
    };
    let Some(estado) = entrar(&hub, "estado", &hub, criar)? else {
        return Ok(None);
    };
    let (arquivo, pastas) = partes.split_last().expect("tem ao menos uma parte");
    let mut dir = estado.clone();
    for p in pastas {
        let Some(prox) = entrar(&dir, p, &estado, criar)? else {
            return Ok(None);
        };
        dir = prox;
    }
    Ok(Some((dir, format!("{arquivo}.json"))))
}

const MAX_DESLIGADOS: usize = 100;
const MAX_ID_EFEITO: usize = 200;

fn invalido(motivo: &str) -> HubError {
    HubError::Leitura(format!("estado da ficha ({motivo})"))
}

fn texto_ok(v: &Value, max: usize) -> bool {
    v.as_str().is_some_and(|s| s.chars().count() <= max)
}

/// Confere o formato e os limites. Vale pro que chega do front e pro que é lido do disco.
pub fn validar(v: &Value) -> HubResult<()> {
    let obj = v.as_object().ok_or_else(|| invalido("não é um objeto"))?;
    let versao = match obj.get("versao").and_then(Value::as_u64) {
        Some(n @ (1 | VERSAO)) => n,
        Some(n) if n > VERSAO => return Err(invalido("feito por uma versão mais nova do HUB")),
        _ => return Err(invalido("versão inválida")),
    };
    // v1 guarda os números em `numeros`; v2 em `campos` (nunca os dois)
    let lista = if versao == 1 { "numeros" } else { "campos" };
    if obj.keys().any(|k| !matches!(k.as_str(), "versao" | "condicoes" | "notas" | "desligados") && k != lista) {
        return Err(invalido("campo desconhecido"));
    }
    let entradas = obj.get(lista).and_then(Value::as_object).ok_or_else(|| invalido("números"))?;
    if versao == 1 {
        if entradas.len() > MAX_NUMEROS {
            return Err(invalido("números demais"));
        }
        for (nome, n) in entradas {
            let nome_ok = !nome.trim().is_empty() && nome.chars().count() <= MAX_NOME;
            let n = n.as_object().filter(|n| n.keys().all(|k| k == "atual" || k == "base"));
            let ok = n.is_some_and(|n| {
                n.get("atual").is_some_and(Value::is_number) && n.get("base").is_none_or(Value::is_number)
            });
            if !nome_ok || !ok {
                return Err(invalido("número"));
            }
        }
    } else {
        if entradas.len() > MAX_CAMPOS {
            return Err(invalido("campos demais"));
        }
        let numero_ok = |v: &Value| v.as_f64().is_some_and(|n| n.is_finite() && n.abs() <= MAX_VALOR);
        for (caminho, c) in entradas {
            // o caminho é texto inteiro: nunca dividido por "." (uma chave "P.V." da v1 continua valendo)
            let caminho_ok = !caminho.trim().is_empty() && caminho.chars().count() <= MAX_CAMINHO;
            let c = c.as_object().filter(|c| !c.is_empty() && c.keys().all(|k| matches!(k.as_str(), "atual" | "base" | "bonus")));
            if !caminho_ok || !c.is_some_and(|c| c.values().all(numero_ok)) {
                return Err(invalido("campo"));
            }
        }
    }
    let condicoes = obj.get("condicoes").and_then(Value::as_array).ok_or_else(|| invalido("condições"))?;
    if condicoes.len() > MAX_CONDICOES || !condicoes.iter().all(|c| texto_ok(c, MAX_CONDICAO)) {
        return Err(invalido("condições"));
    }
    if !obj.get("notas").is_some_and(|n| texto_ok(n, MAX_NOTAS)) {
        return Err(invalido("anotações"));
    }
    // fase F: efeitos de habilidade desligados nesta ficha (opcional, sem mudar a versão)
    if let Some(d) = obj.get("desligados") {
        let d = d.as_array().ok_or_else(|| invalido("efeitos desligados"))?;
        let ok = |x: &Value| x.as_str().is_some_and(|s| !s.is_empty() && s.chars().count() <= MAX_ID_EFEITO);
        if d.len() > MAX_DESLIGADOS || !d.iter().all(ok) {
            return Err(invalido("efeitos desligados"));
        }
    }
    let tamanho = serde_json::to_string(v).map(|s| s.len()).unwrap_or(usize::MAX);
    if tamanho > MAX_BYTES {
        return Err(invalido("grande demais"));
    }
    Ok(())
}

/// `None` = a ficha ainda não tem estado. JSON estragado, versão nova ou formato errado dá erro
/// (o front fica só leitura e não grava por cima).
pub fn ler(raiz: &Path, rpg: &str, ficha: &str) -> HubResult<Option<Value>> {
    let Some((dir, arquivo)) = lugar(raiz, rpg, ficha, false)? else {
        return Ok(None);
    };
    let caminho = dir.join(&arquivo);
    if !caminho.exists() {
        return Ok(None);
    }
    // o próprio arquivo pode ser um atalho: tem que continuar dentro da pasta conferida
    let real = caminho.canonicalize().map_err(|_| HubError::Leitura(arquivo.clone()))?;
    if !real.starts_with(&dir) {
        return Err(HubError::ForaDaRaiz(arquivo));
    }
    let grande = std::fs::metadata(&real).map(|m| m.len() > (MAX_BYTES * 4) as u64).unwrap_or(true);
    if grande {
        return Err(invalido("grande demais"));
    }
    let texto = std::fs::read_to_string(&real).map_err(|_| HubError::Leitura(arquivo.clone()))?;
    let valor: Value =
        serde_json::from_str(texto.trim_start_matches('\u{feff}')).map_err(|_| invalido("JSON inválido"))?;
    validar(&valor)?;
    Ok(Some(valor))
}

/// Grava o estado de uma ficha que existe (não nasce estado de arquivo inventado).
pub fn gravar(raiz: &Path, rpg: &str, ficha: &str, dados: &Value) -> HubResult<()> {
    gravar_versao(raiz, rpg, ficha, dados, true)
}

/// Igual ao [`gravar`], mas aceita a v1 também: o que vem de um pacote exportado é o que estava no
/// disco do outro PC (o front converte a v1 ao abrir a ficha). Nada é convertido aqui.
pub(super) fn gravar_importado(raiz: &Path, rpg: &str, ficha: &str, dados: &Value) -> HubResult<()> {
    gravar_versao(raiz, rpg, ficha, dados, false)
}

fn gravar_versao(raiz: &Path, rpg: &str, ficha: &str, dados: &Value, so_nova: bool) -> HubResult<()> {
    partes_da_ficha(ficha)?;
    validar(dados)?;
    if so_nova && dados.get("versao").and_then(Value::as_u64) != Some(VERSAO) {
        return Err(invalido("só grava a versão nova"));
    }
    let base = paths::pasta_rpg(raiz, rpg)?;
    if !paths::resolver(&base, ficha)?.is_file() {
        return Err(HubError::NaoEncontrado(ficha.to_string()));
    }
    let (dir, arquivo) = lugar(raiz, rpg, ficha, true)?.expect("criada acima");
    super::dados::gravar_json(&dir, &arquivo, dados)
}

/// A ficha ainda existe no RPG? Caminho estranho conta como "existe" (na dúvida, não apaga).
fn ficha_existe(base: &Path, ficha: &str) -> bool {
    // só olha se o arquivo está lá (o resolver falha quando não existe); caminho inválido = "existe"
    let Ok(partes) = paths::partes(ficha) else { return true };
    let mut alvo = base.to_path_buf();
    for p in partes {
        alvo.push(p);
    }
    std::fs::symlink_metadata(&alvo).is_ok()
}

/// A ficha é um arquivo deste RPG (teste estrito, o mesmo do [`gravar`]): pasta, caminho inválido
/// ou arquivo que não existe dão `false`. Usado ao importar estado de um pacote.
pub(super) fn ficha_arquivo(raiz: &Path, rpg: &str, ficha: &str) -> bool {
    partes_da_ficha(ficha).is_ok()
        && paths::pasta_rpg(raiz, rpg).is_ok_and(|base| paths::resolver(&base, ficha).is_ok_and(|f| f.is_file()))
}

/// Fichas (caminho relativo ao RPG, com `/`) que têm estado guardado em `.hub/estado`, em ordem.
/// Não segue atalhos e para em 20 níveis / 5000 arquivos.
pub(super) fn guardados(raiz: &Path, rpg: &str) -> HubResult<Vec<String>> {
    let base = paths::pasta_rpg(raiz, rpg)?;
    let estado = base.join(".hub").join("estado");
    let real = match estado.canonicalize() {
        Ok(r) if r.starts_with(&base) && r.is_dir() => r,
        _ => return Ok(Vec::new()),
    };
    let mut achados = Vec::new();
    let mut pilha = vec![(real, String::new(), 0usize)];
    let mut vistos = 0usize;
    'fora: while let Some((dir, prefixo, nivel)) = pilha.pop() {
        let Ok(leitura) = std::fs::read_dir(&dir) else { continue };
        for e in leitura.flatten() {
            vistos += 1;
            if vistos > 5000 {
                break 'fora;
            }
            let Ok(meta) = std::fs::symlink_metadata(e.path()) else { continue };
            let Some(nome) = e.file_name().to_str().map(str::to_string) else { continue };
            let rel = if prefixo.is_empty() { nome.clone() } else { format!("{prefixo}/{nome}") };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                if nivel < 20 {
                    pilha.push((e.path(), rel, nivel + 1));
                }
            } else if let Some(ficha) = rel.strip_suffix(".json") {
                if partes_da_ficha(ficha).is_ok() {
                    achados.push(ficha.to_string());
                }
            }
        }
    }
    achados.sort();
    Ok(achados)
}

/// Fichas que têm estado guardado em `.hub/estado` mas não existem mais.
pub fn orfaos(raiz: &Path, rpg: &str) -> HubResult<Vec<String>> {
    let base = paths::pasta_rpg(raiz, rpg)?;
    Ok(guardados(raiz, rpg)?.into_iter().filter(|f| !ficha_existe(&base, f)).collect())
}

/// Apaga o estado guardado dessas fichas, só se a ficha não existir mais. Só mexe em
/// `.hub/estado` (nunca no RPG). Devolve quantos apagou.
pub fn apagar_orfaos(raiz: &Path, rpg: &str, fichas: &[String]) -> HubResult<usize> {
    let base = paths::pasta_rpg(raiz, rpg)?;
    let mut apagados = 0;
    for ficha in fichas {
        partes_da_ficha(ficha)?;
        if ficha_existe(&base, ficha) {
            continue;
        }
        let Some((dir, arquivo)) = lugar(raiz, rpg, ficha, false)? else { continue };
        let caminho = dir.join(&arquivo);
        let Ok(meta) = std::fs::symlink_metadata(&caminho) else { continue };
        if !meta.is_file() {
            continue;
        }
        std::fs::remove_file(&caminho).map_err(|_| HubError::Escrita(arquivo.clone()))?;
        apagados += 1;
    }
    Ok(apagados)
}

#[tauri::command]
pub fn load_estado(app: tauri::AppHandle, rpg: String, ficha: String) -> HubResult<Option<Value>> {
    ler(&super::raiz(&app)?, &rpg, &ficha)
}

#[tauri::command]
pub fn save_estado(app: tauri::AppHandle, rpg: String, ficha: String, dados: Value) -> HubResult<()> {
    gravar(&super::raiz(&app)?, &rpg, &ficha, &dados)
}

#[tauri::command]
pub fn list_estado_orfao(app: tauri::AppHandle, rpg: String) -> HubResult<Vec<String>> {
    orfaos(&super::raiz(&app)?, &rpg)
}

#[tauri::command]
pub fn delete_estado_orfao(app: tauri::AppHandle, rpg: String, fichas: Vec<String>) -> HubResult<usize> {
    apagar_orfaos(&super::raiz(&app)?, &rpg, &fichas)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn aceita_desligados_e_recusa_errado() {
        let base = |d: Value| json!({ "versao": 2, "campos": {}, "condicoes": [], "notas": "", "desligados": d });
        assert!(validar(&base(json!(["habilidades[0]|aumenta a defesa em +2"]))).is_ok());
        assert!(validar(&base(json!([]))).is_ok());
        assert!(validar(&json!({ "versao": 2, "campos": {}, "condicoes": [], "notas": "" })).is_ok());
        assert!(validar(&base(json!("x"))).is_err());
        assert!(validar(&base(json!([1]))).is_err());
        assert!(validar(&base(json!([""]))).is_err());
        assert!(validar(&base(json!(["a".repeat(201)]))).is_err());
        let muitos: Vec<String> = (0..101).map(|i| format!("e{i}")).collect();
        assert!(validar(&base(json!(muitos))).is_err());
        let cem: Vec<String> = (0..100).map(|i| format!("{i}{}", "a".repeat(190))).collect();
        assert!(validar(&base(json!(cem))).is_ok());
    }
    use std::fs;

    fn vazio() -> Value {
        json!({ "versao": 2, "campos": {}, "condicoes": [], "notas": "" })
    }

    fn rpg_com(fichas: &[&str]) -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        for f in fichas {
            let c = d.path().join("R").join(f);
            fs::create_dir_all(c.parent().unwrap()).unwrap();
            fs::write(c, "---\npv: 30\n---\n# Ficha\n").unwrap();
        }
        fs::create_dir_all(d.path().join("R")).unwrap();
        d
    }

    #[test]
    fn grava_e_le_espelhando_o_caminho() {
        let d = rpg_com(&["personagens/lyra.md", "Ficha açaí #1 100%.MD"]);
        assert_eq!(ler(d.path(), "R", "personagens/lyra.md").unwrap(), None);
        let e = json!({ "versao": 2, "campos": { "pv": { "atual": 23, "base": 30 }, "arma.carga": { "bonus": 1 } }, "condicoes": ["Caído"], "notas": "oi" });
        gravar(d.path(), "R", "personagens/lyra.md", &e).unwrap();
        assert!(d.path().join("R/.hub/estado/personagens/lyra.md.json").is_file());
        assert_eq!(ler(d.path(), "R", "personagens/lyra.md").unwrap(), Some(e));
        gravar(d.path(), "R", "Ficha açaí #1 100%.MD", &vazio()).unwrap();
        assert!(d.path().join("R/.hub/estado/Ficha açaí #1 100%.MD.json").is_file());
        // a ficha não mudou e não sobrou temporário
        assert_eq!(fs::read_to_string(d.path().join("R/personagens/lyra.md")).unwrap(), "---\npv: 30\n---\n# Ficha\n");
        let sobra: Vec<_> = fs::read_dir(d.path().join("R/.hub/estado/personagens")).unwrap().collect();
        assert_eq!(sobra.len(), 1);
    }

    #[test]
    fn caminhos_recusados_no_ler_e_no_gravar() {
        let d = rpg_com(&["a.md", "x.txt"]);
        for ficha in [
            "", "../a.md", "/a.md", "C:/a.md", "a\\b.md", ".hub/rpg.json.md", ".hub/x.md", "x.md:y.md",
            "a.md/", "x.txt", ".md", "CON.md", "nul.md", "com1.md", "LPT9/a.md", "pasta./a.md",
        ] {
            assert!(ler(d.path(), "R", ficha).is_err(), "ler {ficha:?}");
            assert!(gravar(d.path(), "R", ficha, &vazio()).is_err(), "gravar {ficha:?}");
        }
        assert!(gravar(d.path(), "..", "a.md", &vazio()).is_err());
        // ficha que não existe: ler dá None, gravar recusa
        assert_eq!(ler(d.path(), "R", "nao/existe.md").unwrap(), None);
        assert!(matches!(gravar(d.path(), "R", "nao-existe.md", &vazio()), Err(HubError::NaoEncontrado(_))));
        assert!(!d.path().join("R/.hub/estado").exists());
    }

    #[test]
    fn formato_e_limites() {
        let d = rpg_com(&["a.md"]);
        assert!(gravar(d.path(), "R", "a.md", &vazio()).is_ok());
        // regras da versão 1 (ainda lida do disco)
        let ok = |v: Value| validar(&v);
        let ruins = [
            json!([]),
            json!({ "versao": 2, "numeros": {}, "condicoes": [], "notas": "" }),
            json!({ "numeros": {}, "condicoes": [], "notas": "" }),
            json!({ "versao": 1, "numeros": {}, "condicoes": [], "notas": "", "x": 1 }),
            json!({ "versao": 1, "numeros": { "pv": { "atual": "3" } }, "condicoes": [], "notas": "" }),
            json!({ "versao": 1, "numeros": { "pv": { "base": 3 } }, "condicoes": [], "notas": "" }),
            json!({ "versao": 1, "numeros": { "pv": { "atual": 3, "outro": 1 } }, "condicoes": [], "notas": "" }),
            json!({ "versao": 1, "numeros": { " ": { "atual": 3 } }, "condicoes": [], "notas": "" }),
            json!({ "versao": 1, "numeros": { "n".repeat(61): { "atual": 3 } }, "condicoes": [], "notas": "" }),
            json!({ "versao": 1, "numeros": {}, "condicoes": [1], "notas": "" }),
            json!({ "versao": 1, "numeros": {}, "condicoes": ["c".repeat(61)], "notas": "" }),
            json!({ "versao": 1, "numeros": {}, "condicoes": vec!["c"; 31], "notas": "" }),
            json!({ "versao": 1, "numeros": {}, "condicoes": [], "notas": "n".repeat(4001) }),
        ];
        for v in ruins {
            assert!(ok(v.clone()).is_err(), "{v:.60}");
        }
        let mut muitos = serde_json::Map::new();
        for i in 0..51 {
            muitos.insert(format!("n{i}"), json!({ "atual": i }));
        }
        assert!(ok(json!({ "versao": 1, "numeros": muitos, "condicoes": [], "notas": "" })).is_err());
        // limites exatos passam; "__proto__" é só um nome
        assert!(ok(json!({ "versao": 1, "numeros": { "__proto__": { "atual": -1.5 } }, "condicoes": vec!["c".repeat(60); 30], "notas": "é".repeat(4000) })).is_ok());
    }

    #[test]
    fn versao_1_e_lida_e_versao_2_e_a_unica_gravada() {
        // as mesmas fixtures do front (src/ficha/fixtures)
        let v1: Value = serde_json::from_str(include_str!("../../../src/ficha/fixtures/estado-v1.json")).unwrap();
        let v2: Value = serde_json::from_str(include_str!("../../../src/ficha/fixtures/estado-v2.json")).unwrap();
        assert!(validar(&v1).is_ok());
        assert!(validar(&v2).is_ok());
        let d = rpg_com(&["a.md"]);
        fs::create_dir_all(d.path().join("R/.hub/estado")).unwrap();
        fs::write(d.path().join("R/.hub/estado/a.md.json"), serde_json::to_string(&v1).unwrap()).unwrap();
        assert_eq!(ler(d.path(), "R", "a.md").unwrap(), Some(v1.clone()));
        assert!(gravar(d.path(), "R", "a.md", &v1).is_err());
        gravar(d.path(), "R", "a.md", &v2).unwrap();
        assert_eq!(ler(d.path(), "R", "a.md").unwrap(), Some(v2));
    }

    #[test]
    fn formato_e_limites_da_versao_2() {
        let ok = |v: Value| validar(&v);
        let campos = |c: Value| json!({ "versao": 2, "campos": c, "condicoes": [], "notas": "" });
        let ruins = [
            json!({ "versao": 2, "campos": {}, "numeros": {}, "condicoes": [], "notas": "" }),
            json!({ "versao": 1, "campos": {}, "condicoes": [], "notas": "" }),
            json!({ "versao": 3, "campos": {}, "condicoes": [], "notas": "" }),
            campos(json!({ "pv": {} })),
            campos(json!({ "pv": { "bonus": "2" } })),
            campos(json!({ "pv": { "atual": 1, "outro": 1 } })),
            campos(json!({ "pv": { "atual": 2e9 } })),
            campos(json!({ " ": { "atual": 1 } })),
            campos(json!({ "c".repeat(201): { "atual": 1 } })),
        ];
        for v in ruins {
            assert!(ok(v.clone()).is_err(), "{v:.80}");
        }
        let mut muitos = serde_json::Map::new();
        for i in 0..201 {
            muitos.insert(format!("n{i}"), json!({ "bonus": i }));
        }
        assert!(ok(campos(Value::Object(muitos.clone()))).is_err());
        muitos.remove("n0");
        assert!(ok(campos(Value::Object(muitos))).is_ok());
        // caminho com "." sem parte (chave "P.V." da v1), 200 caracteres e só bônus passam
        assert!(ok(campos(json!({ "P.V.": { "atual": 3, "base": 10 }, "a..b": { "bonus": -2 }, "c".repeat(200): { "atual": 1e9 } }))).is_ok());
    }

    #[test]
    fn estado_estragado_ou_de_versao_nova_da_erro() {
        let d = rpg_com(&["a.md"]);
        fs::create_dir_all(d.path().join("R/.hub/estado")).unwrap();
        let arq = d.path().join("R/.hub/estado/a.md.json");
        fs::write(&arq, "{ opa").unwrap();
        assert!(matches!(ler(d.path(), "R", "a.md"), Err(HubError::Leitura(_))));
        fs::write(&arq, r#"{ "versao": 3, "campos": {}, "condicoes": [], "notas": "" }"#).unwrap();
        let erro = ler(d.path(), "R", "a.md").unwrap_err().to_string();
        assert!(erro.contains("mais nova"), "{erro}");
        fs::write(&arq, "\u{feff}{ \"versao\": 2, \"campos\": {}, \"condicoes\": [], \"notas\": \"\" }").unwrap();
        assert_eq!(ler(d.path(), "R", "a.md").unwrap(), Some(vazio()));
    }

    #[test]
    fn juncao_pra_fora_e_recusada() {
        let d = rpg_com(&["p/a.md"]);
        let fora = d.path().join("fora");
        fs::create_dir_all(&fora).unwrap();
        fs::create_dir_all(d.path().join("R/.hub/estado")).unwrap();
        let link = d.path().join("R/.hub/estado/p");
        let ok = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&link)
            .arg(&fora)
            .output()
            .is_ok_and(|s| s.status.success());
        if !ok {
            eprintln!("sem junção neste sistema; teste pulado");
            return;
        }
        assert!(matches!(gravar(d.path(), "R", "p/a.md", &vazio()), Err(HubError::ForaDaRaiz(_))));
        assert!(ler(d.path(), "R", "p/a.md").is_err());
        assert_eq!(fs::read_dir(&fora).unwrap().count(), 0);
    }

    #[test]
    fn nomes_reservados() {
        for n in ["CON", "con.md", "Nul.txt.md", "COM1.md", "lpt9", "a.", "a ", "CONIN$.md", "conout$.md"] {
            assert!(reservado(n), "{n}");
        }
        for n in ["CONSELHO.md", "COM0.md", "COM10.md", "nulo.md", "lyra.md"] {
            assert!(!reservado(n), "{n}");
        }
    }
    #[test]
    fn orfaos_so_de_ficha_apagada_e_apaga_so_eles() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path().join("R");
        fs::create_dir_all(r.join("personagens")).unwrap();
        fs::write(r.join("personagens/lyra.md"), "---\npv: 3\n---\n").unwrap();
        fs::write(r.join("brutus.md"), "---\npv: 3\n---\n").unwrap();
        let dados = vazio();
        gravar(d.path(), "R", "personagens/lyra.md", &dados).unwrap();
        gravar(d.path(), "R", "brutus.md", &dados).unwrap();
        fs::remove_file(r.join("brutus.md")).unwrap();
        assert_eq!(orfaos(d.path(), "R").unwrap(), vec!["brutus.md".to_string()]);
        // pedir pra apagar uma que existe não apaga
        let n = apagar_orfaos(d.path(), "R", &["brutus.md".into(), "personagens/lyra.md".into()]).unwrap();
        assert_eq!(n, 1);
        assert!(!r.join(".hub/estado/brutus.md.json").exists());
        assert!(r.join(".hub/estado/personagens/lyra.md.json").is_file());
        assert!(r.join("personagens/lyra.md").is_file());
        assert!(orfaos(d.path(), "R").unwrap().is_empty());
    }
}
