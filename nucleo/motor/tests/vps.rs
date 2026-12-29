//! A conversa que fica na VPS: o Concat fecha, o agente continua, e a tela volta do ponto certo.
#![cfg(target_os = "linux")]
use concat_motor::{Agente, Evento, Pedido, Remoto, abrir, encerrar_remota};
use std::{fs, os::unix::fs::PermissionsExt, sync::mpsc, time::Duration};

const FALSO: &str = r#"#!/bin/sh
read inicio; read msg
echo '{"type":"system","subtype":"init","session_id":"s1"}'
echo '{"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"primeiro"}}}'
read a
echo '{"type":"assistant","message":{"id":"m1","content":[{"type":"text","text":"um"}]}}'
echo '{"type":"control_request","request_id":"r2","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"segundo"}}}'
read b
echo '{"type":"result","is_error":false}'
echo 'acabou' >&2
"#;

#[test]
fn fecha_o_concat_e_o_agente_continua() {
    let d = std::env::temp_dir().join(format!("concat-vps-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(d.join(".local/bin")).unwrap();
    let poe = |p: std::path::PathBuf, t: &str| {
        fs::write(&p, t).unwrap();
        fs::set_permissions(&p, fs::Permissions::from_mode(0o755)).unwrap();
        p
    };
    poe(d.join(".local/bin/claude"), FALSO);
    let ssh = poe(d.join("ssh"), "#!/bin/sh\nfor c; do :; done\nexec sh -c \"$c\"\n");
    // SAFETY: este arquivo tem um teste so.
    unsafe {
        std::env::set_var("CONCAT_SSH", ssh);
        std::env::set_var("HOME", &d);
    }
    let remoto = |lidas| Remoto {
        maquina: "vps".into(),
        pasta: d.to_string_lossy().into(),
        conversa: "abc1".into(),
        lidas,
    };
    let liga = |lidas| {
        let (tx, rx) = mpsc::channel();
        let s = abrir(
            Pedido {
                agente: Agente::Claude,
                pasta: d.clone(),
                conta: None,
                modelo: None,
                retomar: None,
                papel: None,
                modo: Default::default(),
                anexos: None,
                ferramentas: None,
                remoto: Some(remoto(lidas)),
            },
            move |e| {
                let _ = tx.send(e);
            },
        )
        .unwrap();
        (s, rx)
    };
    let prox = |rx: &mpsc::Receiver<Evento>| rx.recv_timeout(Duration::from_secs(6)).unwrap();

    let (s, rx) = liga(0);
    s.dizer("vai", &[]).unwrap();
    assert_eq!(prox(&rx), Evento::Pronto { sessao: "s1".into() });
    assert!(matches!(prox(&rx), Evento::Permissao { alvo, .. } if alvo == "primeiro"));
    let lidas = s.lidas();
    assert_eq!(lidas, 2);
    drop(s);

    // Voltou: o que ja apareceu nao se repete, e a permissao sem resposta volta a tela.
    let (s, rx) = liga(lidas);
    let Evento::Permissao { id, alvo, .. } = prox(&rx) else {
        panic!("esperava a permissao de antes")
    };
    assert_eq!(alvo, "primeiro");
    s.responder(&id, true, false).unwrap();
    assert!(matches!(prox(&rx), Evento::Mensagem { texto, .. } if texto == "um"));
    assert!(matches!(prox(&rx), Evento::Permissao { alvo, .. } if alvo == "segundo"));
    let lidas = s.lidas();
    drop(s);

    // A primeira ja foi respondida: so a segunda volta.
    let (s, rx) = liga(lidas);
    let Evento::Permissao { id, alvo, .. } = prox(&rx) else { panic!() };
    assert_eq!(alvo, "segundo");
    s.responder(&id, true, false).unwrap();
    assert_eq!(prox(&rx), Evento::Fim { erro: None });
    assert_eq!(
        prox(&rx),
        Evento::Caiu {
            motivo: "acabou".into(),
            continua: false
        }
    );
    encerrar_remota(&remoto(0)).unwrap();
    assert!(!d.join(".concat/conversas/abc1").exists());
    let _ = fs::remove_dir_all(d);
}
