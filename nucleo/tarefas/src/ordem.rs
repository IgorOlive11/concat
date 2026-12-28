//! Ordem fracionária: chaves de texto que se comparam em ordem lexicográfica,
//! para colocar um cartão entre dois outros sem renumerar a coluna.
//!
//! Porta do algoritmo de David Greenspan ("Implementing Fractional Indexing"),
//! só com a parte fracionária. Nenhuma chave termina no menor dígito.

const DIGITOS: &[u8] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

fn idx(c: u8) -> usize {
    DIGITOS.iter().position(|&d| d == c).expect("dígito fora do alfabeto")
}

/// Uma chave é válida se não é vazia, usa só o alfabeto e não termina em `0`.
pub fn valida(k: &str) -> bool {
    !k.is_empty() && k.bytes().all(|c| DIGITOS.contains(&c)) && !k.ends_with('0')
}

fn meio(a: &[u8], b: Option<&[u8]>) -> Vec<u8> {
    if let Some(b) = b {
        let mut n = 0;
        while n < b.len() && a.get(n).copied().unwrap_or(b'0') == b[n] {
            n += 1;
        }
        if n > 0 {
            let mut r = b[..n].to_vec();
            let resto_a = if n < a.len() { &a[n..] } else { &[][..] };
            r.extend(meio(resto_a, Some(&b[n..])));
            return r;
        }
    }
    let da = a.first().map_or(0, |&c| idx(c));
    let db = b.and_then(|b| b.first()).map_or(DIGITOS.len(), |&c| idx(c));
    if db - da > 1 {
        let m = (da + db).div_ceil(2);
        vec![DIGITOS[m]]
    } else if let Some(b) = b.filter(|b| b.len() > 1) {
        vec![b[0]]
    } else {
        let mut r = vec![DIGITOS[da]];
        let resto = if a.len() > 1 { &a[1..] } else { &[][..] };
        r.extend(meio(resto, None));
        r
    }
}

/// Uma chave estritamente entre `a` e `b` (qualquer ponta pode faltar).
///
/// # Panics
/// Se `a >= b` ou se alguma chave for inválida.
pub fn entre(a: Option<&str>, b: Option<&str>) -> String {
    if let Some(a) = a {
        assert!(valida(a), "chave inválida: {a:?}");
    }
    if let Some(b) = b {
        assert!(valida(b), "chave inválida: {b:?}");
    }
    if let (Some(a), Some(b)) = (a, b) {
        assert!(a < b, "ordem invertida: {a:?} >= {b:?}");
    }
    let r = meio(a.unwrap_or("").as_bytes(), b.map(str::as_bytes));
    String::from_utf8(r).expect("alfabeto ASCII")
}

/// Chave depois da última (fim da coluna).
pub fn depois(a: Option<&str>) -> String {
    entre(a, None)
}

/// Chave antes da primeira (topo da coluna).
pub fn antes(b: Option<&str>) -> String {
    entre(None, b)
}

/// `n` chaves igualmente espaçadas, para renumerar uma coluna quando as chaves crescem.
pub fn espalhar(n: usize) -> Vec<String> {
    let base = DIGITOS.len();
    // Quantos dígitos são precisos para caber `n` chaves sem terminar em `0`.
    let mut largura = 1;
    while base.pow(largura) <= n * 2 {
        largura += 1;
    }
    let total = base.pow(largura);
    (1..=n)
        .map(|i| {
            let mut v = i * total / (n + 1);
            let mut d = vec![0u8; largura as usize];
            for p in (0..largura as usize).rev() {
                d[p] = DIGITOS[v % base];
                v /= base;
            }
            while d.last() == Some(&b'0') {
                d.pop();
            }
            String::from_utf8(d).expect("ASCII")
        })
        .collect()
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn basico() {
        let a = entre(None, None);
        let b = depois(Some(&a));
        let c = entre(Some(&a), Some(&b));
        assert!(a < c && c < b, "{a} {c} {b}");
        let z = antes(Some(&a));
        assert!(z < a);
    }

    #[test]
    fn mil_insercoes_no_fim_no_topo_e_no_meio() {
        let mut v: Vec<String> = vec![entre(None, None)];
        let mut semente: u64 = 7;
        for _ in 0..1000 {
            semente = semente.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            let i = (semente >> 33) as usize % (v.len() + 1);
            let a = i.checked_sub(1).map(|j| v[j].as_str());
            let b = v.get(i).map(String::as_str);
            let k = entre(a, b);
            assert!(valida(&k), "{k}");
            if let Some(a) = a {
                assert!(a < k.as_str());
            }
            if let Some(b) = b {
                assert!(k.as_str() < b);
            }
            v.insert(i, k);
        }
        let mut ord = v.clone();
        ord.sort();
        assert_eq!(ord, v);
    }

    #[test]
    fn fim_cresce_devagar() {
        let mut k = entre(None, None);
        for _ in 0..500 {
            k = depois(Some(&k));
        }
        assert!(k.len() < 120, "{}", k.len());
    }

    #[test]
    fn espalhar_ordena() {
        for n in [1, 2, 10, 61, 62, 500] {
            let v = espalhar(n);
            assert_eq!(v.len(), n);
            assert!(v.iter().all(|k| valida(k)));
            assert!(v.windows(2).all(|w| w[0] < w[1]), "{n}");
        }
    }
}
