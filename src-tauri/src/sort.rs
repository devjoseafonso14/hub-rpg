//! Comparação de nomes pra sidebar: sem diferenciar maiúscula, ignorando acento
//! e com números em ordem natural (`2` antes de `10`).

use std::cmp::Ordering;
use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

/// Nome reduzido pra comparação: sem acento e em minúscula ("Éden" → "eden").
pub fn chave(nome: &str) -> String {
    nome.nfd()
        .filter(|c| !is_combining_mark(*c))
        .flat_map(char::to_lowercase)
        .collect()
}

/// Compara dois nomes já reduzidos com `chave`, tratando sequências de dígitos como números.
pub fn natural(a: &str, b: &str) -> Ordering {
    let (mut a, mut b) = (a.chars().peekable(), b.chars().peekable());
    loop {
        match (a.peek().copied(), b.peek().copied()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(x), Some(y)) if x.is_ascii_digit() && y.is_ascii_digit() => {
                let na = digitos(&mut a);
                let nb = digitos(&mut b);
                let ord = compara_numeros(&na, &nb);
                if ord != Ordering::Equal {
                    return ord;
                }
            }
            (Some(x), Some(y)) => {
                if x != y {
                    return x.cmp(&y);
                }
                a.next();
                b.next();
            }
        }
    }
}

/// Compara nomes crus: natural sobre a chave e, no empate, o texto original (ordem estável).
pub fn compara_nomes(a: &str, b: &str) -> Ordering {
    natural(&chave(a), &chave(b)).then_with(|| a.cmp(b))
}

fn digitos(it: &mut std::iter::Peekable<std::str::Chars<'_>>) -> String {
    let mut s = String::new();
    while let Some(c) = it.peek().copied().filter(char::is_ascii_digit) {
        s.push(c);
        it.next();
    }
    s
}

fn compara_numeros(a: &str, b: &str) -> Ordering {
    let a = a.trim_start_matches('0');
    let b = b.trim_start_matches('0');
    a.len().cmp(&b.len()).then_with(|| a.cmp(b))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ordena(mut v: Vec<&str>) -> Vec<&str> {
        v.sort_by(|a, b| compara_nomes(a, b));
        v
    }

    #[test]
    fn ignora_acento_e_maiuscula() {
        assert_eq!(chave("Éden Árvore Ção"), "eden arvore cao");
        assert_eq!(
            ordena(vec!["Zebra", "árvore", "Bola", "Ébano"]),
            vec!["árvore", "Bola", "Ébano", "Zebra"]
        );
    }

    #[test]
    fn numeros_em_ordem_natural() {
        assert_eq!(
            ordena(vec!["Sessão 10", "Sessão 2", "Sessão 1"]),
            vec!["Sessão 1", "Sessão 2", "Sessão 10"]
        );
        assert_eq!(natural("a007", "a7"), Ordering::Equal);
    }
}
