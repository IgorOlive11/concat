//! Acha e roda os testes do projeto, e le o resultado sem depender do idioma da ferramenta.
use crate::{Lugar, R, arquivos};
use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Jeito {
    pub id: String,
    pub nome: String,
    pub comando: String,
}
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Prova {
    pub nome: String,
    pub passou: bool,
    pub pulou: bool,
    pub ms: Option<f64>,
    pub erro: String,
    pub arquivo: Option<String>,
}

pub fn jeitos(l: &Lugar) -> R<Vec<Jeito>> {
    let mut v = vec![];
    let j = |id: &str, nome: &str, c: &str| Jeito {
        id: id.into(),
        nome: nome.into(),
        comando: c.into(),
    };
    let raiz = arquivos::listar(l, "")?;
    let tem = |n: &str| raiz.iter().any(|e| e.nome == n);
    if let Some(p) = arquivos::ler(l, "package.json")
        .ok()
        .and_then(|a| a.texto)
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
    {
        let usa = |n: &str| ["dependencies", "devDependencies"].iter().any(|k| p[k].get(n).is_some());
        let teste = p["scripts"]["test"].as_str().unwrap_or("");
        if usa("vitest") {
            v.push(j("vitest", "Vitest", "npx vitest run --reporter=json"));
        }
        if usa("jest") {
            v.push(j("jest", "Jest", "npx jest --json"));
        }
        if usa("@playwright/test") {
            v.push(j("playwright", "Playwright", "npx playwright test --reporter=json"));
        }
        if teste.contains("node --test") {
            v.push(j("node", "Node", &format!("{} --test-reporter=tap", teste)));
        } else if v.is_empty() && !teste.is_empty() && !teste.contains("no test specified") {
            v.push(j("npm", "npm test", "npm test"));
        }
    }
    if tem("Cargo.toml") {
        v.push(j("cargo", "Cargo", "cargo test"));
    }
    if tem("go.mod") {
        v.push(j("go", "Go", "go test -json ./..."));
    }
    if ["pytest.ini", "pyproject.toml", "conftest.py", "tox.ini"].iter().any(|n| tem(n))
        || tem("tests") && raiz.iter().any(|e| e.nome.ends_with(".py") || e.nome == "requirements.txt")
    {
        v.push(j("pytest", "Pytest", "python -m pytest -q -rA --color=no"));
    }
    Ok(v)
}

/// O primeiro JSON grande no meio dos avisos da ferramenta.
fn achado(t: &str) -> Option<serde_json::Value> {
    t.char_indices().filter(|(_, c)| *c == '{').take(40).find_map(|(i, _)| {
        serde_json::Deserializer::from_str(&t[i..])
            .into_iter::<serde_json::Value>()
            .next()?
            .ok()
            .filter(|v| v.as_object().is_some_and(|o| o.len() > 2))
    })
}
fn sem_cor(t: &str) -> String {
    regex::Regex::new("\x1b\\[[0-9;]*[A-Za-z]")
        .map(|r| r.replace_all(t, "").into_owned())
        .unwrap_or_else(|_| t.into())
}

pub fn ler(id: &str, saida: &str) -> Vec<Prova> {
    let p = |nome: &str, passou, pulou, ms, erro: String, arquivo: Option<String>| Prova {
        nome: nome.trim().into(),
        passou,
        pulou,
        ms,
        erro: sem_cor(&erro),
        arquivo,
    };
    match id {
        "vitest" | "jest" => achado(saida)
            .map(|v| {
                v["testResults"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .flat_map(|a| {
                        let f = a["name"].as_str().map(String::from);
                        a["assertionResults"]
                            .as_array()
                            .cloned()
                            .unwrap_or_default()
                            .into_iter()
                            .map(move |t| {
                                let s = t["status"].as_str().unwrap_or("");
                                p(
                                    t["fullName"].as_str().unwrap_or(""),
                                    s == "passed",
                                    s != "passed" && s != "failed",
                                    t["duration"].as_f64(),
                                    t["failureMessages"]
                                        .as_array()
                                        .into_iter()
                                        .flatten()
                                        .filter_map(|m| m.as_str())
                                        .collect::<Vec<_>>()
                                        .join("\n"),
                                    f.clone(),
                                )
                            })
                    })
                    .collect()
            })
            .unwrap_or_default(),
        "playwright" => {
            fn anda(s: &serde_json::Value, v: &mut Vec<Prova>) {
                for x in s["suites"].as_array().into_iter().flatten() {
                    anda(x, v);
                }
                for x in s["specs"].as_array().into_iter().flatten() {
                    let r = &x["tests"][0]["results"][0];
                    v.push(Prova {
                        nome: x["title"].as_str().unwrap_or("").into(),
                        passou: x["ok"] == true,
                        pulou: r["status"] == "skipped",
                        ms: r["duration"].as_f64(),
                        erro: sem_cor(r["error"]["message"].as_str().unwrap_or("")),
                        arquivo: x["file"].as_str().map(String::from),
                    });
                }
            }
            let mut v = vec![];
            if let Some(j) = achado(saida) {
                anda(&j, &mut v);
            }
            v
        }
        "go" => {
            let mut fala = std::collections::HashMap::<String, String>::new();
            saida
                .lines()
                .filter_map(|l| serde_json::from_str::<serde_json::Value>(l).ok())
                .filter_map(|v| {
                    let n = v["Test"].as_str()?.to_string();
                    match v["Action"].as_str()? {
                        "output" => {
                            fala.entry(n).or_default().push_str(v["Output"].as_str().unwrap_or(""));
                            None
                        }
                        a @ ("pass" | "fail" | "skip") => Some(p(
                            &n,
                            a == "pass",
                            a == "skip",
                            v["Elapsed"].as_f64().map(|s| s * 1000.0),
                            if a == "fail" {
                                fala.remove(&n).unwrap_or_default()
                            } else {
                                String::new()
                            },
                            v["Package"].as_str().map(String::from),
                        )),
                        _ => None,
                    }
                })
                .collect()
        }
        "cargo" => {
            let t = sem_cor(saida);
            t.lines()
                .filter_map(|l| l.strip_prefix("test ")?.rsplit_once(" ... "))
                .filter(|(_, r)| ["ok", "FAILED"].contains(r) || r.starts_with("ignored"))
                .map(|(n, r)| {
                    let marca = format!("---- {n} stdout ----");
                    let e = if r == "FAILED" {
                        t.split_once(&marca)
                            .map(|(_, x)| {
                                x.split("\n---- ")
                                    .next()
                                    .unwrap_or("")
                                    .split("\nfailures:")
                                    .next()
                                    .unwrap_or("")
                                    .trim()
                                    .to_string()
                            })
                            .unwrap_or_default()
                    } else {
                        String::new()
                    };
                    p(n, r == "ok", r.starts_with("ignored"), None, e, None)
                })
                .collect()
        }
        "pytest" => {
            let t = sem_cor(saida);
            t.lines()
                .filter_map(|l| {
                    let (r, n) = l.split_once(' ')?;
                    if !["PASSED", "FAILED", "SKIPPED", "ERROR"].contains(&r) {
                        return None;
                    }
                    let (n, e) = n.split_once(" - ").unwrap_or((n, ""));
                    Some(p(
                        n,
                        r == "PASSED",
                        r == "SKIPPED",
                        None,
                        e.into(),
                        n.split_once("::").map(|(f, _)| f.into()),
                    ))
                })
                .collect()
        }
        "node" => tap(&sem_cor(saida)),
        _ => vec![],
    }
}
/// TAP do Node: o motivo vem recuado, entre `---` e `...`.
fn tap(t: &str) -> Vec<Prova> {
    let mut v: Vec<(usize, Prova)> = vec![];
    let mut dentro = false;
    for l in t.lines() {
        let r = l.trim_start();
        let recuo = l.len() - r.len();
        if r == "---" {
            dentro = true;
        } else if r == "..." {
            dentro = false;
        } else if dentro {
            if let Some((_, u)) = v.last_mut() {
                if let Some(d) = r.strip_prefix("duration_ms: ") {
                    u.ms = d.parse().ok();
                } else if !u.passou && !r.starts_with("type:") && !r.starts_with("location:") {
                    u.erro.push_str(r);
                    u.erro.push('\n');
                }
                if let Some(a) = r.strip_prefix("location: ") {
                    u.arquivo = Some(a.trim_matches('\'').into());
                }
            }
        } else if let Some((passou, n)) = r
            .strip_prefix("ok ")
            .map(|n| (true, n))
            .or_else(|| r.strip_prefix("not ok ").map(|n| (false, n)))
        {
            let n = n.split_once(" - ").map_or(n, |(_, n)| n);
            let (n, pulou) = n.split_once(" # SKIP").map_or((n, false), |(n, _)| (n, true));
            // Um teste de fora repete o resultado dos de dentro: fica so quem esta mais fundo.
            while v.last().is_some_and(|(r, _)| *r > recuo) && v.last().is_some_and(|(_, p)| p.nome.is_empty()) {
                v.pop();
            }
            let grupo = v.iter().rev().take_while(|(r, _)| *r > recuo).count() > 0;
            if grupo {
                for (r, p) in v.iter_mut().rev().take_while(|(r, _)| *r > recuo) {
                    p.nome = format!("{n} › {}", p.nome);
                    *r = recuo;
                }
                dentro = false;
                continue;
            }
            v.push((
                recuo,
                Prova {
                    nome: n.into(),
                    passou,
                    pulou,
                    ms: None,
                    erro: String::new(),
                    arquivo: None,
                },
            ));
        }
    }
    v.into_iter().map(|(_, p)| p).collect()
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn le_tap_com_grupo() {
        let v = ler(
            "node",
            "TAP version 13\n# Subtest: frete\n    # Subtest: limite\n    ok 1 - limite\n      ---\n      duration_ms: 1.5\n      ...\n    not ok 2 - cupom\n      ---\n      error: 'esperava 0'\n      ...\n    1..2\nnot ok 1 - frete\n  ---\n  duration_ms: 3\n  ...\nok 2 - solto # SKIP\n",
        );
        assert_eq!(
            v.iter().map(|p| (p.nome.as_str(), p.passou, p.pulou)).collect::<Vec<_>>(),
            [
                ("frete › limite", true, false),
                ("frete › cupom", false, false),
                ("solto", true, true)
            ]
        );
        assert!(v[1].erro.contains("esperava 0"));
        assert_eq!(v[0].ms, Some(1.5));
    }
    #[test]
    fn le_cargo_e_pytest() {
        let v = ler(
            "cargo",
            "running 2 tests\ntest a::certo ... ok\ntest a::errado ... FAILED\n\nfailures:\n\n---- a::errado stdout ----\nassertion failed: 1 == 2\n\nfailures:\n    a::errado\n",
        );
        assert_eq!(v.len(), 2);
        assert_eq!(v[1].erro, "assertion failed: 1 == 2");
        let v = ler(
            "pytest",
            "PASSED t/test_a.py::test_um\nFAILED t/test_a.py::test_dois - assert 1 == 2\n1 failed, 1 passed",
        );
        assert_eq!(
            (v.len(), v[1].erro.as_str(), v[1].arquivo.as_deref()),
            (2, "assert 1 == 2", Some("t/test_a.py"))
        );
    }
    #[test]
    fn le_jest_no_meio_de_avisos() {
        let v = ler(
            "jest",
            "aviso {x}\n{\"numTotalTests\":1,\"success\":false,\"testResults\":[{\"name\":\"a.test.js\",\"assertionResults\":[{\"fullName\":\"soma\",\"status\":\"failed\",\"failureMessages\":[\"\\u001b[31mruim\\u001b[0m\"]}]}]}",
        );
        assert_eq!((v[0].nome.as_str(), v[0].erro.as_str()), ("soma", "ruim"));
    }
}
