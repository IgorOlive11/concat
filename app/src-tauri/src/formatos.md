Arquivos que o Concat abre num editor visual. Escreva o JSON no projeto e a pessoa ve na hora. Ids sao opcionais. Medidas em pixels. Cores em #rrggbb.

ITEM (imagem, slide e video usam o mesmo)
{ "tipo": "texto", "x": 80, "y": 72, "w": 1120, "h": 64, "texto": "Linha 1\n- item de lista", "tamanho": 52, "peso": 400|600|700|900, "italico": false, "cor": "#ffffff", "alinha": "left|center|right", "vertical": "topo|meio|base", "entrelinha": 1.2, "fonte": "Archivo Variable" }
{ "tipo": "forma", "forma": "retangulo|elipse|linha", "x":0,"y":0,"w":200,"h":200, "fundo": "#5b5be6", "borda": "#ffffff", "bordaL": 4, "raio": 12 }
{ "tipo": "imagem", "src": "midia/foto.png", "x":0,"y":0,"w":600,"h":400, "encaixe": "cobre|cabe", "zoom": 1, "focoX": 0.5, "focoY": 0.5, "raio": 0, "filtros": { "brilho": 100, "contraste": 100, "saturacao": 100, "desfoque": 0 } }
Em todos: "giro" (graus), "opacidade" (0 a 100), "sombra", "nome". O ultimo da lista fica na frente. "src" e o caminho a partir da raiz do projeto.

nome.imagem.json
{ "tipo": "concat/imagem", "w": 1080, "h": 1080, "fundo": "#101024", "itens": [ITEM] }

nome.slides.json (1280 x 720)
{ "tipo": "concat/slides", "w": 1280, "h": 720, "fundo": "#0b0b14", "slides": [{ "fundo": "#...", "itens": [ITEM], "notas": "o que falar" }] }
Um assunto por slide, texto grande (24 ou mais), margem de 80.

nome.video.json (segundos)
{ "tipo": "concat/video", "w": 1920, "h": 1080, "fps": 30, "fundo": "#0b0b14", "trilhas": [{ "clipes": [
  { "de": 0, "dura": 4, "entra": "aparece|sobe|desliza|cresce", "sai": "aparece", "movimento": "aproxima|afasta", "item": ITEM },
  { "de": 0, "dura": 8, "corta": 2.5, "volume": 80, "item": { "tipo": "video", "src": "midia/cena.mp4", ... } },
  { "de": 0, "dura": 8, "volume": 40, "som": "midia/trilha.mp3" } ] }] }
A primeira trilha fica na frente. Clipes da mesma trilha nao se cruzam. "corta" e onde comeca dentro do arquivo.

Planilha: .csv com contas em texto (=SOMA(B2:B9)). Documento: .md. A pessoa exporta para Excel, Word, PowerPoint, PDF, PNG e MP4 pelo botao Exportar.
Painel: .concat/painel.json { "blocos": [{ "titulo": "Vendas", "tipo": "numero|barras|linha|tabela", "csv": "dados/vendas.csv", "x": "mes", "y": "valor", "conta": "soma|media|conta" }] }
