use super::*;

fn pasta(nome: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("concat-filme-{}-{nome}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    // Um segundo de apito e uma foto, feitos aqui.
    let mut w = vec![];
    let n = 48000u32 * 4;
    for (a, b) in [(&b"RIFF"[..], (36 + n).to_le_bytes()), (b"WAVEfmt ", 16u32.to_le_bytes())] {
        w.extend_from_slice(a);
        w.extend(b);
    }
    w.extend([1, 0, 2, 0]);
    w.extend(48000u32.to_le_bytes());
    w.extend((48000u32 * 4).to_le_bytes());
    w.extend([4, 0, 16, 0]);
    w.extend_from_slice(b"data");
    w.extend(n.to_le_bytes());
    for i in 0..48000 {
        let x = ((f64::from(i) * 0.06).sin() * 12000.0) as i16;
        w.extend(x.to_le_bytes());
        w.extend(x.to_le_bytes());
    }
    std::fs::write(d.join("apito.wav"), w).unwrap();
    let vermelho: Vec<u8> = [200, 20, 20, 255].repeat(160 * 90);
    std::fs::write(d.join("foto.jpg"), jpeg(160, 90, &vermelho, 90).unwrap()).unwrap();
    d
}

#[test]
fn monta_corta_salva_e_abre() {
    let d = pasta("monta");
    let a = d.join("corte.video.json");
    let mut x = Filme::novo(&a, &d, 320, 180, 30.0).unwrap();
    assert!(!x.sujo());
    let m = x.faz("file.import", json!({ "paths": ["foto.jpg", "apito.wav"] })).unwrap()["items"].clone();
    x.faz(
        "timeline.place",
        json!({ "item": m[0], "track": "V1", "time": { "q": 0 }, "duration": { "seconds": 2 } }),
    )
    .unwrap();
    x.faz("timeline.place", json!({ "item": m[1], "track": "A1", "time": { "q": 0 } }))
        .unwrap();
    x.faz("timeline.razor", json!({ "time": { "q": 30 }, "track": "V1" })).unwrap();
    let e = x.estado().unwrap();
    assert_eq!(e["video"][0]["clipes"].as_array().unwrap().len(), 2);
    assert_eq!(e["video"][0]["clipes"][1]["de"], 30);
    assert_eq!(e["dura"], 60);
    assert!(x.sujo());

    let r = x.retrato().unwrap();
    let (w, h, px) = r.quadro(10, 0.5).unwrap();
    assert_eq!((w, h), (160, 90));
    let meio = &px[(45 * 160 + 80) * 4..][..3];
    assert!(meio[0] > 150 && meio[1] < 60, "{meio:?}");
    assert!(r.som(4800, 480).iter().any(|s| s.abs() > 0.1));
    assert!(r.onda(m[1].as_u64().unwrap(), 50).iter().any(|v| *v > 60));
    assert_eq!(r.tira(m[0].as_u64().unwrap(), &[0.0], 40).len(), 1);

    x.salvar().unwrap();
    assert!(!x.sujo());
    let t = std::fs::read_to_string(&a).unwrap();
    assert!(
        t.contains("\"foto.jpg\"") && !t.contains(&*d.to_string_lossy()),
        "caminho da maquina no arquivo"
    );
    let y = Filme::abrir(&a, &d).unwrap();
    assert_eq!(y.estado().unwrap()["video"], e["video"]);
}
#[test]
fn varios_passos_um_desfazer() {
    let d = pasta("passos");
    let mut x = Filme::novo(&d.join("a.video.json"), &d, 320, 180, 30.0).unwrap();
    let r = x
        .passos(vec![
            (
                "graphics.newText".into(),
                json!({ "text": "Oi", "size": 40, "seconds": 2, "time": { "q": 0 }, "newClip": true }),
            ),
            ("effects.apply".into(), json!({ "clips": ["$0.clip"], "effect": "gaussian_blur" })),
        ])
        .unwrap();
    let id = r[0]["clip"].as_u64().unwrap();
    let c = x.clipe(id, 0).unwrap();
    assert_eq!(c["tipo"], "texto");
    assert!(
        c["efeitos"]
            .as_array()
            .unwrap()
            .iter()
            .any(|e| e["id"] == "gaussian_blur" && e["fixo"] == false),
        "{c}"
    );
    x.faz("edit.undo", json!({})).unwrap();
    assert_eq!(x.estado().unwrap()["dura"], 0, "um desfazer leva os dois passos");
    x.faz("edit.redo", json!({})).unwrap();
    // Um passo ruim desfaz os anteriores.
    let antes = x.estado().unwrap()["video"].clone();
    assert!(
        x.passos(vec![
            (
                "graphics.newText".into(),
                json!({ "text": "B", "time": { "q": 90 }, "newClip": true })
            ),
            ("effects.apply".into(), json!({ "clips": [id], "effect": "nao_existe" })),
        ])
        .is_err()
    );
    assert_eq!(x.estado().unwrap()["video"], antes);
}
#[test]
fn arquivo_de_fora_nao_entra_por_comando() {
    let d = pasta("fora");
    let mut x = Filme::novo(&d.join("a.video.json"), &d, 320, 180, 30.0).unwrap();
    for p in ["../x.mp4", "/etc/hostname", "C:\\x.mp4"] {
        assert!(x.faz("file.import", json!({ "paths": [p] })).is_err(), "{p}");
    }
    for c in ["file.saveAs", "file.open", "prefs.set", "file.exportMedia", "script.create"] {
        assert!(x.faz(c, json!({})).is_err(), "{c}");
    }
}
#[test]
fn le_o_projeto_antigo() {
    let d = pasta("antigo");
    let a = d.join("velho.video.json");
    std::fs::write(
        &a,
        json!({ "tipo": "concat/video", "w": 640, "h": 360, "fps": 30, "trilhas": [
            { "clipes": [{ "de": 0.5, "dura": 1, "item": { "tipo": "texto", "texto": "Titulo", "x": 20, "y": 20, "w": 300, "h": 80, "tamanho": 48, "cor": "#ffcc00" } }] },
            { "clipes": [{ "de": 0, "dura": 2, "item": { "tipo": "imagem", "src": "foto.jpg", "x": 0, "y": 0, "w": 640, "h": 360 } }] },
            { "clipes": [{ "de": 0, "dura": 1, "som": "apito.wav", "volume": 50 }] }
        ] })
        .to_string(),
    )
    .unwrap();
    let x = Filme::abrir(&a, &d).unwrap();
    let e = x.estado().unwrap();
    assert_eq!(e["video"][0]["clipes"][0]["tipo"], "foto");
    assert_eq!(e["video"][1]["clipes"][0]["nome"], "Titulo");
    assert_eq!(e["video"][1]["clipes"][0]["de"], 15);
    assert_eq!(e["audio"][0]["clipes"].as_array().unwrap().len(), 1);
    assert!(!x.sujo());
    // A foto cobre a tela inteira.
    let (_, _, px) = x.retrato().unwrap().quadro(0, 0.5).unwrap();
    assert!(px[0] > 150, "canto {:?}", &px[..4]);
}
#[test]
fn grava_um_mp4() {
    let d = pasta("grava");
    let mut x = Filme::novo(&d.join("a.video.json"), &d, 320, 180, 30.0).unwrap();
    let m = x.faz("file.import", json!({ "paths": ["foto.jpg", "apito.wav"] })).unwrap()["items"].clone();
    x.faz(
        "timeline.place",
        json!({ "item": m[0], "track": "V1", "time": { "q": 0 }, "duration": { "seconds": 1 } }),
    )
    .unwrap();
    x.faz("timeline.place", json!({ "item": m[1], "track": "A1", "time": { "q": 0 } }))
        .unwrap();
    let saida = d.join("a.mp4");
    let t = x.grava(&saida, json!({ "format": "h264" })).unwrap();
    for _ in 0..600 {
        let j = x.anda(t);
        if j["finished"] == true {
            assert!(j["result"]["error"].is_null(), "{j}");
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    assert_eq!(&std::fs::read(&saida).unwrap()[4..8], b"ftyp");
}

#[test]
fn a_fila_encosta_empurra_e_nao_apaga_ninguem() {
    let d = pasta("fila");
    let mut x = Filme::novo(&d.join("c.video.json"), &d, 320, 180, 30.0).unwrap();
    let m = x.faz("file.import", json!({ "paths": ["foto.jpg", "apito.wav"] })).unwrap()["items"].clone();
    for i in 0..3 {
        x.faz(
            "timeline.place",
            json!({ "item": m[0], "track": "V1", "time": { "q": i * 30 }, "duration": { "seconds": 1 } }),
        )
        .unwrap();
        x.faz("timeline.place", json!({ "item": m[1], "track": "A1", "time": { "q": i * 30 } }))
            .unwrap();
    }
    let de = |x: &Filme, k: &str, t: usize| -> Vec<(u64, i64)> {
        x.estado().unwrap()[k][t]["clipes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| (c["id"].as_u64().unwrap(), c["de"].as_i64().unwrap()))
            .collect()
    };
    let (v, a) = (de(&x, "video", 0), de(&x, "audio", 0));
    for i in 0..3 {
        x.faz("clip.link", json!({ "clips": [v[i].0, a[i].0] })).unwrap();
    }
    // Uma musica na mesma trilha do som, bem onde o terceiro som cairia, e um texto em cima.
    x.faz("timeline.place", json!({ "item": m[1], "track": "A1", "time": { "q": 100 } }))
        .unwrap();
    let musica = de(&x, "audio", 0).last().unwrap().0;
    x.faz(
        "graphics.newText",
        json!({ "text": "oi", "seconds": 1, "time": { "q": 65 }, "track": 1, "newClip": true }),
    )
    .unwrap();
    let texto = de(&x, "video", 1)[0];

    // Apagar o do meio fecha o vao so na fila e nos sons dela.
    x.passos(vec![
        ("timeline.delete".into(), json!({ "clips": [v[1].0, a[1].0], "ripple": false })),
        ("fila.encosta".into(), json!({})),
    ])
    .unwrap();
    assert_eq!(de(&x, "video", 0), [(v[0].0, 0), (v[2].0, 30)]);
    assert_eq!(de(&x, "audio", 0), [(a[0].0, 0), (a[2].0, 30), (musica, 100)]);
    assert_eq!(de(&x, "video", 1)[0], texto);
    x.faz("edit.undo", json!({})).unwrap();
    assert_eq!(de(&x, "video", 0), v, "um desfazer so");

    // Trocar de ordem, e colar no meio de um clipe: ninguem e partido.
    x.faz("fila.encosta", json!({ "ordem": [v[2].0, v[0].0, v[1].0] })).unwrap();
    assert_eq!(de(&x, "video", 0), [(v[2].0, 0), (v[0].0, 30), (v[1].0, 60)]);
    assert_eq!(de(&x, "audio", 0)[..3], [(a[2].0, 0), (a[0].0, 30), (a[1].0, 60)]);
    x.faz("fila.guarda", json!({ "clips": [v[0].0, a[0].0] })).unwrap();
    let n = x.faz("fila.cola", json!({ "em": 50, "fila": true })).unwrap();
    assert_eq!(n["clips"].as_array().unwrap().len(), 2);
    let f = de(&x, "video", 0);
    assert_eq!(f.iter().map(|c| c.1).collect::<Vec<_>>(), [0, 30, 60, 90]);
    assert_eq!((f[0].0, f[1].0, f[3].0), (v[2].0, v[0].0, v[1].0));
    // O som que bateria na musica foi para outra trilha; a musica ficou.
    assert!(de(&x, "audio", 0).contains(&(musica, 100)));
    assert_eq!(de(&x, "audio", 1).iter().map(|c| c.1).collect::<Vec<_>>(), [90]);
    // Fora da fila, colar acha uma trilha livre, mesmo com o original ja apagado.
    x.faz("fila.guarda", json!({ "clips": [texto.0] })).unwrap();
    x.faz("timeline.delete", json!({ "clips": [texto.0], "ripple": false })).unwrap();
    x.faz("fila.cola", json!({ "em": 10, "fila": false })).unwrap();
    assert_eq!(de(&x, "video", 1)[0].1, 10);
}
