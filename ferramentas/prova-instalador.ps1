# Prova do instalador e da atualizacao no Windows de verdade (app.yml). Faz o que a pessoa faz:
# abre o instalador, clica em Instalar, usa o app, reinicia para atualizar e, da outra vez, so fecha a janela.
# A tela do instalador e comparada, ponto a ponto, com instalador/arte/100/esperado-*.png.
# Uso: pwsh ferramentas/prova-instalador.ps1 <instalador.exe> <pasta com latest.json e o instalador assinado> [saida]
param(
  [Parameter(Mandatory)] [string] $Instalador,
  [Parameter(Mandatory)] [string] $Servidor,
  [string] $Saida = 'relatorios/instalador'
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Saida | Out-Null
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Janela {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  public static double Foge(int[] a, int[] b, int w, int h, int[] fora) {
    long ruins = 0, total = 0;
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
      bool pula = false;
      for (int k = 0; k + 3 < fora.Length; k += 4)
        if (x >= fora[k] && y >= fora[k + 1] && x < fora[k] + fora[k + 2] && y < fora[k + 1] + fora[k + 3]) pula = true;
      if (pula) continue;
      total++; int p = a[y * w + x], q = b[y * w + x];
      for (int s = 0; s <= 16; s += 8) if (Math.Abs(((p >> s) & 255) - ((q >> s) & 255)) > 40) { ruins++; break; }
    }
    return total == 0 ? 1.0 : (double)ruins / total;
  }
}
'@
[void][Janela]::SetProcessDPIAware()
$arte = Join-Path $PSScriptRoot '../app/src-tauri/instalador/arte/100'
$pasta = Join-Path $env:LOCALAPPDATA 'Concat'
$app = Join-Path $pasta 'concat.exe'
$marca = Join-Path $pasta 'uninstall.exe'

function Pontos([System.Drawing.Bitmap] $b) {
  $r = New-Object System.Drawing.Rectangle 0, 0, $b.Width, $b.Height
  $d = $b.LockBits($r, 'ReadOnly', 'Format32bppArgb')
  $px = New-Object int[] ($b.Width * $b.Height)
  [System.Runtime.InteropServices.Marshal]::Copy($d.Scan0, $px, 0, $px.Length)
  $b.UnlockBits($d)
  return , $px
}
function Foto([IntPtr] $h) {
  $c = New-Object Janela+RECT; [void][Janela]::GetClientRect($h, [ref] $c)
  if ($c.R -le 0) { return $null }
  $p = New-Object Janela+POINT; [void][Janela]::ClientToScreen($h, [ref] $p)
  $b = New-Object System.Drawing.Bitmap $c.R, $c.B
  $g = [System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($p.X, $p.Y, 0, 0, $b.Size); $g.Dispose()
  return $b
}
# Fotografa ate a janela bater com o desenho, ou ate o prazo.
function Confere($p, [IntPtr] $h, [string] $nome, [int[]] $fora, [int] $prazo) {
  $e = New-Object System.Drawing.Bitmap ((Resolve-Path (Join-Path $arte "esperado-$nome.png")).Path)
  $pe = Pontos $e; $melhor = 1.0; $t = [Diagnostics.Stopwatch]::StartNew()
  while (-not $p.HasExited -and $t.ElapsedMilliseconds -lt $prazo) {
    $b = Foto $h
    if ($b -and $b.Width -eq $e.Width -and $b.Height -eq $e.Height) {
      $f = [Janela]::Foge((Pontos $b), $pe, $e.Width, $e.Height, $fora)
      if ($f -lt $melhor) { $melhor = $f; $b.Save((Join-Path $Saida "$nome.png")) }
    }
    if ($b) { $b.Dispose() }
    if ($melhor -le 0.02) { break }
    Start-Sleep -Milliseconds 40
  }
  Write-Host ('{0}: {1:P1} dos pontos fogem do desenho' -f $nome, $melhor)
  if ($melhor -gt 0.02) { throw "A tela '$nome' do instalador nao bate com o desenho." }
}
function Espera([string] $oque, [scriptblock] $f, [int] $s = 60) {
  for ($i = 0; $i -lt $s * 4; $i++) { if (& $f) { Write-Host "ok: $oque"; return }; Start-Sleep -Milliseconds 250 }
  throw "Nao aconteceu: $oque"
}
function Abertos { @(Get-Process concat -ErrorAction SilentlyContinue) }
# O navegador de dentro da janela demora a sair, e a proxima abertura se juntaria a ele.
function Fecha {
  Abertos | Stop-Process -Force
  Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}
trap {
  $t = New-Object System.Drawing.Bitmap 1024, 768
  $g = [System.Drawing.Graphics]::FromImage($t); $g.CopyFromScreen(0, 0, 0, 0, $t.Size); $g.Dispose()
  $t.Save((Join-Path $Saida 'falhou.png'))
  Get-Process concat, msedgewebview2, Concat-setup -ErrorAction SilentlyContinue | Format-Table Id, ProcessName, MainWindowTitle, StartTime | Out-String | Write-Host
  break
}

# 1. Instalar como a pessoa instala
$p = Start-Process $Instalador -PassThru
Espera 'a janela do instalador abre' { $p.Refresh(); $p.MainWindowHandle -ne 0 } 30
$h = $p.MainWindowHandle
if ([Janela]::GetDpiForWindow($h) -ne 96) { throw 'A prova compara a tela a 100 %.' }
Confere $p $h 'entrada' @() 8000
$pt = New-Object Janela+POINT; $pt.X = 500; $pt.Y = 248
[void][Janela]::ClientToScreen($h, [ref] $pt)
[void][Janela]::SetForegroundWindow($h)
[void][Janela]::SetCursorPos($pt.X, $pt.Y)
Start-Sleep -Milliseconds 200
[Janela]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [Janela]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
# Fora da conta: o gato, que sorri no fim, e a barra, que o Windows desenha.
Confere $p $h 'instalando' @(40, 90, 240, 240, 396, 240, 208, 16) 20000
for ($i = 0; $i -lt 8 -and -not $p.HasExited; $i++) { $b = Foto $h; if ($b) { $b.Save((Join-Path $Saida "fim-$i.png")); $b.Dispose() }; Start-Sleep -Milliseconds 120 }
if (-not $p.WaitForExit(120000)) { throw 'O instalador nao terminou.' }
if ($p.ExitCode -ne 0) { throw "O instalador saiu com $($p.ExitCode)." }
if (-not (Test-Path $app)) { throw "Nao instalou em $app." }
if (-not (Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Concat.lnk'))) { throw 'Sem o atalho na area de trabalho.' }
Espera 'o app abre sozinho no fim' { Abertos } 30
Start-Sleep -Seconds 3
Fecha

# 2. Atualizar. O instalador recria o uninstall.exe: apagar antes mostra que ele rodou de verdade.
$srv = Start-Process python -ArgumentList '-m', 'http.server', '8123', '--bind', '127.0.0.1', '-d', "`"$Servidor`"" -PassThru -WindowStyle Hidden
$env:CONCAT_DADOS = Join-Path $env:RUNNER_TEMP 'concat-prova'
try {
  foreach ($jeito in 'reiniciar', 'fechar') {
    Remove-Item $marca -Force
    $a = Start-Process $app -PassThru
    node (Join-Path $PSScriptRoot 'prova-atualizacao.mjs') $jeito $Saida
    if ($LASTEXITCODE -ne 0) { throw "O app nao chegou a oferecer a versao nova ($jeito)." }
    if ($jeito -eq 'fechar') { [void]$a.CloseMainWindow() }
    Espera "$($jeito): o app antigo fecha" { $a.HasExited } 30
    Espera "$($jeito): a versao nova se instala" { Test-Path $marca } 60
    if ($jeito -eq 'reiniciar') {
      Espera 'reiniciar: o app volta sozinho' { Abertos | Where-Object Id -ne $a.Id } 30
      Start-Sleep -Seconds 3
      Fecha
    } else {
      Start-Sleep -Seconds 6
      if (Abertos) { throw 'fechar: o app reabriu sem a pessoa pedir.' }
      Write-Host 'ok: fechar: o app continua fechado'
    }
  }
} finally { Stop-Process $srv -Force -ErrorAction SilentlyContinue }

# 3. Desinstalar
$d = Start-Process $marca -ArgumentList '/S' -PassThru
[void]$d.WaitForExit(60000)
Espera 'desinstalar tira o app' { -not (Test-Path $app) } 30
Write-Host "Instalador e atualizacao provados. Fotos em $Saida."
