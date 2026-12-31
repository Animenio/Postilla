# Prepara il pacchetto MSIX da caricare in Partner Center. Va eseguito su Windows, dopo: cargo build --release
#   -Exe indica un altro programma da impacchettare, al posto di target\release\postilla.exe
#   negozio\impacchetta.ps1 -Nome "12345Nome.Postilla" -Editore "CN=XXXXXXXX-..." -EditoreNome "Nome Cognome"
# I tre valori sono in Partner Center: Gestione prodotto > Identita del prodotto.
# Non serve firmare: lo Store firma il pacchetto quando lo pubblica.
param([string]$Nome, [string]$Editore, [string]$EditoreNome, [string]$Exe)
$ErrorActionPreference = 'Stop'
$prova = -not ($Nome -and $Editore -and $EditoreNome)
if ($prova) {
  if ($Nome -or $Editore -or $EditoreNome) { throw 'Servono tutti e tre i valori: Nome, Editore, EditoreNome.' }
  Write-Host 'Mancano i dati di Partner Center: preparo un pacchetto di prova, NON adatto allo Store.'
  $Nome = 'Postilla.Prova'; $Editore = 'CN=Postilla Prova'; $EditoreNome = 'Postilla (prova)'
}
$qui = $PSScriptRoot; $radice = Split-Path $qui
$versione = ((Get-Content "$radice\tauri.conf.json" -Raw | ConvertFrom-Json).version) + '.0'
if ($versione -notmatch '^[1-9]\d*\.\d+\.\d+\.0$') { throw "Lo Store non accetta la versione $versione" }
$kit = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\makeappx.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
if (-not $kit) { throw 'Manca il Windows SDK (makeappx.exe).' }
$makepri = Join-Path $kit.DirectoryName 'makepri.exe'

$dir = "$radice\target\negozio\pacchetto"
Remove-Item "$radice\target\negozio" -Recurse -Force -ErrorAction Ignore
New-Item $dir -ItemType Directory | Out-Null
if (-not $Exe) { $Exe = "$radice\target\release\postilla.exe" }
Copy-Item $Exe "$dir\Postilla.exe"
Copy-Item "$qui\immagini" $dir -Recurse
Copy-Item "$qui\testi" $dir -Recurse
$x = [IO.File]::ReadAllText("$qui\AppxManifest.xml")
$x = $x -replace '<!-- Modello.*?-->\s*', ''
foreach ($c in @{ __NOME__ = $Nome; __EDITORE__ = $Editore; __EDITORE_NOME__ = $EditoreNome; __VERSIONE__ = $versione }.GetEnumerator()) {
  $x = $x.Replace($c.Key, [Security.SecurityElement]::Escape($c.Value))
}
[IO.File]::WriteAllText("$dir\AppxManifest.xml", $x)

# L'indice delle immagini e dei testi: dice a Windows quale misura e quale lingua usare
$pri = "$radice\target\negozio\priconfig.xml"
& $makepri createconfig /cf $pri /dq en-US /pv 10.0.0 /o; if ($LASTEXITCODE) { throw 'makepri createconfig' }
# Il pacchetto e' uno solo: senza questo, le icone per gli schermi ad alta definizione finirebbero in indici a parte che Windows non legge
[IO.File]::WriteAllText($pri, ([IO.File]::ReadAllText($pri) -replace '(?s)<packaging>.*?</packaging>', ''))
& $makepri new /pr $dir /cf $pri /mn "$dir\AppxManifest.xml" /of "$dir\resources.pri" /o; if ($LASTEXITCODE) { throw 'makepri new' }
Remove-Item "$dir\testi" -Recurse -Force # ora sono nell'indice
$nomeFile = if ($prova) { "Postilla-$versione-prova.msix" } else { "Postilla-$versione.msix" }
& $kit.FullName pack /d $dir /p "$radice\target\negozio\$nomeFile" /o; if ($LASTEXITCODE) { throw 'makeappx pack' }
Write-Host "Pronto: target\negozio\$nomeFile"
