; A tela do instalador do Concat: uma janela so, sem cabecalho nem botoes do Windows. O gato, a marca,
; "Instalar" e "Outra pasta"; depois a mesma tela com a barra. Cada peca e uma imagem de arte/, em cinco
; escalas, um pixel do arquivo por pixel da tela (gerar.mjs desenha, bmp.mjs converte antes do build).
;
; Cores sao COLORREF: 0xAABBCC em SetCtlColors e RGB, nas mensagens da barra e BGR.

!include LogicLib.nsh
!include nsDialogs.nsh
!include WinMessages.nsh

; Medidas em px de 100 %. As mesmas de TELA e CAIXAS em gerar.mjs.
!define TELA_L 680
!define TELA_A 420
!define TELA_FUNDO 0x08080F
!define TELA_TEXTO 0xFFFFFF

Var TelaDpi
Var TelaEscala  ; a pasta da arte: 100, 125, 150, 175 ou 200
Var TelaPasta   ; onde as imagens foram extraidas
Var TelaDlg
Var TelaFundo
Var TelaGato
Var TelaBotao
Var TelaOutra
Var TelaOnde    ; a pasta escolhida, quando nao e a de sempre
Var TelaLetra
Var TelaAberto  ; imagens do gato: olhos abertos e fechados
Var TelaFechado
Var TelaPasso
Var TelaMove    ; 0 com as animacoes do Windows desligadas
Var TelaX
Var TelaY
Var TelaW
Var TelaH

; px de 100 % para px da tela: (v * dpi + 48) / 96
!macro TelaPx v out
  IntOp ${out} ${v} * $TelaDpi
  IntOp ${out} ${out} + 48
  IntOp ${out} ${out} / 96
!macroend

; Mede uma caixa em $TelaX $TelaY $TelaW $TelaH. O tamanho sai dos cantos, como em gerar.mjs.
!macro TelaMede x y w h
  !define /redef /math _TELA_X1 ${x} + ${w}
  !define /redef /math _TELA_Y1 ${y} + ${h}
  !insertmacro TelaPx ${x} $TelaX
  !insertmacro TelaPx ${y} $TelaY
  !insertmacro TelaPx ${_TELA_X1} $TelaW
  !insertmacro TelaPx ${_TELA_Y1} $TelaH
  IntOp $TelaW $TelaW - $TelaX
  IntOp $TelaH $TelaH - $TelaY
!macroend

; Carrega uma imagem no tamanho da caixa medida. Em escala fora das cinco, o Windows estica a mais proxima.
!macro TelaCarrega nome out
  System::Call 'user32::LoadImage(p0, t "$TelaPasta\${nome}.bmp", i 0, i $TelaW, i $TelaH, i 0x10) p.s'
  Pop ${out}
!macroend

; Uma peca na caixa medida. Sem `pai`, e da pagina do nsDialogs (e o clique vale); com `pai`, da pagina de instalacao.
!macro TelaPeca pai nome out
  !insertmacro TelaCarrega ${nome} $R9
  !if "${pai}" == ""
    ${NSD_CreateBitmap} $TelaX $TelaY $TelaW $TelaH ""
    Pop ${out}
  !else
    System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "", i 0x5400010E, i $TelaX, i $TelaY, i $TelaW, i $TelaH, p ${pai}, p 0, p 0, p 0) p.s'
    Pop ${out}
  !endif
  SendMessage ${out} 0x0172 0 $R9 ; STM_SETIMAGE
!macroend

; O fundo fica atras; cada peca recorta as irmas.
!macro TelaFundoAtras
  System::Call 'user32::SetWindowPos(p $TelaFundo, p 1, i 0, i 0, i 0, i 0, i 0x13)'
!macroend

!macro TelaExtrai escala
  File "${TAURIDIR}\target\instalador\${escala}\*.bmp"
!macroend

Function TelaPreparar
  System::Call 'user32::GetDpiForWindow(p $HWNDPARENT) i.r0'
  ${If} $0 < 96
    System::Call 'user32::GetDC(p 0) p.r1'
    System::Call 'gdi32::GetDeviceCaps(p r1, i 88) i.r0'
    System::Call 'user32::ReleaseDC(p 0, p r1)'
  ${EndIf}
  ${If} $0 < 96
    StrCpy $0 96
  ${EndIf}
  StrCpy $TelaDpi $0

  ${If} $TelaDpi <= 96
    StrCpy $TelaEscala 100
  ${ElseIf} $TelaDpi <= 120
    StrCpy $TelaEscala 125
  ${ElseIf} $TelaDpi <= 144
    StrCpy $TelaEscala 150
  ${ElseIf} $TelaDpi <= 168
    StrCpy $TelaEscala 175
  ${Else}
    StrCpy $TelaEscala 200
  ${EndIf}

  InitPluginsDir
  StrCpy $TelaPasta "$PLUGINSDIR\tela"
  SetOutPath $TelaPasta
  ${Select} $TelaEscala
    ${Case} 100
      !insertmacro TelaExtrai 100
    ${Case} 125
      !insertmacro TelaExtrai 125
    ${Case} 150
      !insertmacro TelaExtrai 150
    ${Case} 175
      !insertmacro TelaExtrai 175
    ${CaseElse}
      !insertmacro TelaExtrai 200
  ${EndSelect}

  ; A area da janela passa a ser a da tela, com o centro onde estava.
  System::Call '*(i, i, i, i) p.r9'
  System::Call 'user32::GetWindowRect(p $HWNDPARENT, p r9)'
  System::Call '*$9(i.r1, i.r2, i.r3, i.r4)'
  System::Call 'user32::GetClientRect(p $HWNDPARENT, p r9)'
  System::Call '*$9(i, i, i.r5, i.r6)'
  System::Free $9
  IntOp $3 $3 - $1
  IntOp $4 $4 - $2
  IntOp $5 $3 - $5
  IntOp $6 $4 - $6
  !insertmacro TelaPx ${TELA_L} $7
  !insertmacro TelaPx ${TELA_A} $8
  IntOp $5 $5 + $7
  IntOp $6 $6 + $8
  IntOp $0 $3 - $5
  IntOp $0 $0 / 2
  IntOp $1 $1 + $0
  IntOp $0 $4 - $6
  IntOp $0 $0 / 2
  IntOp $2 $2 + $0
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r1, i r2, i r5, i r6, i 0x14)'
  GetDlgItem $0 $HWNDPARENT 1018
  System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i 0, i r7, i r8, i 0x14)'

  ; Sem cabecalho, linhas e botoes. O Avancar sai da vista mas continua la: Enter instala, Esc cancela.
  ${ForEach} $0 1034 1039 + 1
    GetDlgItem $1 $HWNDPARENT $0
    ShowWindow $1 ${SW_HIDE}
  ${Next}
  GetDlgItem $1 $HWNDPARENT 1028
  ShowWindow $1 ${SW_HIDE}
  GetDlgItem $1 $HWNDPARENT 1256
  ShowWindow $1 ${SW_HIDE}
  GetDlgItem $1 $HWNDPARENT 2
  ShowWindow $1 ${SW_HIDE}
  GetDlgItem $1 $HWNDPARENT 3
  ShowWindow $1 ${SW_HIDE}
  GetDlgItem $1 $HWNDPARENT 1
  System::Call 'user32::SetWindowPos(p r1, p 0, i -4000, i -4000, i 0, i 0, i 0x15)'
  SetCtlColors $HWNDPARENT ${TELA_TEXTO} ${TELA_FUNDO}

  StrCpy $TelaMove 1
  System::Call 'user32::SystemParametersInfo(i 0x1042, i 0, *i .r0, i 0) i.r1' ; SPI_GETCLIENTAREAANIMATION
  ${If} $1 <> 0
  ${AndIf} $0 = 0
    StrCpy $TelaMove 0
  ${EndIf}

  ; Barra de titulo escura e, no Windows 11, na cor da tela.
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 35, *i 0x0F0808, i 4)'
FunctionEnd

Function TelaEntrada
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  nsDialogs::Create 1018
  Pop $TelaDlg
  ${If} $TelaDlg == error
    Abort
  ${EndIf}
  SetCtlColors $TelaDlg ${TELA_TEXTO} ${TELA_FUNDO}

  !insertmacro TelaMede 0 0 ${TELA_L} ${TELA_A}
  !insertmacro TelaPeca "" fundo $TelaFundo
  !insertmacro TelaMede 40 90 240 240
  !insertmacro TelaPeca "" gato-0 $TelaGato
  StrCpy $TelaAberto $R9
  !insertmacro TelaCarrega gato-1 $TelaFechado
  !insertmacro TelaMede 400 224 200 48
  !insertmacro TelaPeca "" botao $TelaBotao
  !insertmacro TelaMede 400 288 200 28
  !insertmacro TelaPeca "" pasta $TelaOutra
  !insertmacro TelaMede 340 320 320 18
  ${NSD_CreateLabel} $TelaX $TelaY $TelaW $TelaH ""
  Pop $TelaOnde
  ${NSD_AddStyle} $TelaOnde 0x4001 ; SS_CENTER, SS_PATHELLIPSIS
  CreateFont $TelaLetra "Segoe UI" 8
  SendMessage $TelaOnde ${WM_SETFONT} $TelaLetra 1
  SetCtlColors $TelaOnde 0xA6A6B4 ${TELA_FUNDO}
  ShowWindow $TelaOnde ${SW_HIDE}
  !insertmacro TelaFundoAtras

  ${NSD_OnClick} $TelaBotao TelaInstalar
  ${NSD_OnClick} $TelaOutra TelaOutraPasta
  ${If} $TelaMove = 1
    StrCpy $TelaPasso 0
    ${NSD_CreateTimer} TelaPisca 140
  ${EndIf}
  nsDialogs::Show
  ${NSD_KillTimer} TelaPisca
FunctionEnd

; O gato pisca a cada quatro segundos.
Function TelaPisca
  IntOp $TelaPasso $TelaPasso + 1
  ${If} $TelaPasso = 28
    SendMessage $TelaGato 0x0172 0 $TelaFechado
  ${ElseIf} $TelaPasso > 28
    SendMessage $TelaGato 0x0172 0 $TelaAberto
    StrCpy $TelaPasso 0
  ${EndIf}
FunctionEnd

Function TelaInstalar
  SendMessage $HWNDPARENT 0x408 1 0 ; o mesmo que o Avancar
FunctionEnd

Function TelaOutraPasta
  nsDialogs::SelectFolderDialog "" $INSTDIR
  Pop $0
  ${If} $0 == error
  ${OrIf} $0 == ""
    Return
  ${EndIf}
  StrCpy $1 $0 1 -1
  ${If} $1 == "\"
    StrCpy $0 $0 -1
  ${EndIf}
  ; Dentro da pasta escolhida, o app fica na pasta dele.
  StrLen $1 "\${PRODUCTNAME}"
  IntOp $1 0 - $1
  StrCpy $2 $0 "" $1
  ${If} $2 != "\${PRODUCTNAME}"
    StrCpy $0 "$0\${PRODUCTNAME}"
  ${EndIf}
  StrCpy $INSTDIR $0
  ${NSD_SetText} $TelaOnde $INSTDIR
  ShowWindow $TelaOnde ${SW_SHOW}
FunctionEnd

Function TelaInstalando
  FindWindow $9 "#32770" "" $HWNDPARENT
  SetCtlColors $9 ${TELA_TEXTO} ${TELA_FUNDO}
  ; A pagina de instalacao nasce no tamanho do NSIS: passa a ocupar a janela.
  !insertmacro TelaPx ${TELA_L} $4
  !insertmacro TelaPx ${TELA_A} $5
  System::Call 'user32::SetWindowPos(p r9, p 0, i 0, i 0, i r4, i r5, i 0x14)'

  ; Voltar e Cancelar reaparecem ao trocar de pagina. O texto e a lista de arquivos ficam de fora.
  GetDlgItem $1 $HWNDPARENT 3
  ShowWindow $1 ${SW_HIDE}
  GetDlgItem $1 $HWNDPARENT 2
  ShowWindow $1 ${SW_HIDE}
  GetDlgItem $1 $9 1006
  ShowWindow $1 ${SW_HIDE}
  GetDlgItem $1 $9 1016
  ShowWindow $1 ${SW_HIDE}
  GetDlgItem $1 $9 1027
  ShowWindow $1 ${SW_HIDE}

  !insertmacro TelaMede 0 0 ${TELA_L} ${TELA_A}
  !insertmacro TelaPeca $9 fundo $TelaFundo
  !insertmacro TelaMede 40 90 240 240
  !insertmacro TelaPeca $9 gato-2 $TelaGato
  !insertmacro TelaCarrega gato-3 $TelaFechado

  ; A barra do Windows, sem tema nem borda, no amarelo da acao principal.
  GetDlgItem $1 $9 1004
  System::Call 'uxtheme::SetWindowTheme(p r1, w "", w "")'
  System::Call 'user32::GetWindowLong(p r1, i -16) i.r2'
  IntOp $2 $2 & 0xFF7FFFFF ; WS_BORDER
  IntOp $2 $2 | 0x04000001 ; WS_CLIPSIBLINGS, PBS_SMOOTH
  System::Call 'user32::SetWindowLong(p r1, i -16, i r2)'
  System::Call 'user32::GetWindowLong(p r1, i -20) i.r2'
  IntOp $2 $2 & 0xFFFDFDFF ; WS_EX_STATICEDGE, WS_EX_CLIENTEDGE
  System::Call 'user32::SetWindowLong(p r1, i -20, i r2)'
  SendMessage $1 0x2001 0 0x362626 ; PBM_SETBKCOLOR
  SendMessage $1 0x0409 0 0x1EECF5 ; PBM_SETBARCOLOR
  !insertmacro TelaMede 400 244 200 8
  System::Call 'user32::SetWindowPos(p r1, p 0, i $TelaX, i $TelaY, i $TelaW, i $TelaH, i 0x34)'
  !insertmacro TelaFundoAtras
FunctionEnd

; Terminou: o gato sorri antes de a janela fechar. Na atualizacao e no modo sem janela, sem espera.
Function TelaPronto
  ${If} ${Silent}
  ${OrIf} $TelaGato == ""
    Return
  ${EndIf}
  SendMessage $TelaGato 0x0172 0 $TelaFechado
  ${IfThen} $PassiveMode <> 1 ${|} Sleep 700 ${|}
FunctionEnd

; Sem botoes na janela, uma falha ficaria parada na barra.
Function .onInstFailed
  ${IfNot} ${Silent}
    MessageBox MB_ICONSTOP|MB_OK "Não deu para instalar. Feche o Concat e tente de novo."
  ${EndIf}
FunctionEnd
