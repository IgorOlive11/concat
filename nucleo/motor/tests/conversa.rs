//! Conversa inteira contra um agente de mentira, para provar processo, permissao e fechamento.
#![cfg(unix)]
use concat_motor::{Agente, Evento, Pedido, abrir};
use std::{os::unix::fs::PermissionsExt, sync::mpsc, time::Duration};

const FALSO: &str = r#"#!/bin/sh
[ -n "$ANTHROPIC_API_KEY" ] && { echo "vazou a chave" >&2; exit 9; }
read inicio
echo 'aviso que nao e json'
echo "{\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"$CLAUDE_CONFIG_DIR\"}"
read msg
echo '{"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"npm test"}}}'
read resposta
case "$resposta" in *'"behavior":"allow"'*) echo '{"type":"result","is_error":false}';; *) echo '{"type":"result","is_error":true,"result":"recusado"}';; esac
echo 'ultimo erro' >&2
"#;

#[test]
fn conversa_com_permissao_do_comeco_ao_fim() {
    let d = std::env::temp_dir().join(format!("concat-{}", std::process::id()));
    std::fs::create_dir_all(&d).unwrap();
    let bin = d.join("claude");
    std::fs::write(&bin, FALSO).unwrap();
    std::fs::set_permissions(&bin, std::fs::Permissions::from_mode(0o755)).unwrap();
    // SAFETY: este arquivo tem um teste so, entao ninguem le o ambiente ao mesmo tempo.
    unsafe {
        std::env::set_var("CONCAT_CLAUDE", &bin);
        std::env::set_var("ANTHROPIC_API_KEY", "x");
    }
    let (tx, rx) = mpsc::channel();
    let prox = || rx.recv_timeout(Duration::from_secs(5)).unwrap();
    let s = abrir(
        Pedido {
            agente: Agente::Claude,
            pasta: d.clone(),
            conta: Some("/contas/b".into()),
            modelo: None,
            retomar: None,
            papel: None,
            modo: Default::default(),
            anexos: None,
            ferramentas: None,
            remoto: None,
        },
        move |e| {
            let _ = tx.send(e);
        },
    )
    .unwrap();
    assert_eq!(
        prox(),
        Evento::Pronto {
            sessao: "/contas/b".into()
        },
        "usa a pasta da conta"
    );
    s.dizer("roda os testes", &[]).unwrap();
    let Evento::Permissao { id, alvo, .. } = prox() else {
        panic!("esperava permissao")
    };
    assert_eq!(alvo, "npm test");
    s.responder(&id, true, false).unwrap();
    assert_eq!(prox(), Evento::Fim { erro: None });
    assert_eq!(
        prox(),
        Evento::Caiu {
            motivo: "ultimo erro".into(),
            continua: false
        }
    );
    assert!(s.dizer("oi", &[]).is_err());
    let _ = std::fs::remove_dir_all(d);
}
