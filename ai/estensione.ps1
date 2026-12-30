# Prepara l'estensione per Claude Desktop: target\ai\postilla.mcpb. Si installa trascinandola in Impostazioni > App desktop > Estensioni.
$ErrorActionPreference = 'Stop'
$radice = Split-Path $PSScriptRoot; $out = "$radice\target\ai\postilla.mcpb"
# Nel programma non deve finire il percorso della cartella di chi compila
$env:RUSTFLAGS = "-C target-feature=+crt-static --remap-path-prefix=$env:USERPROFILE=~"
$env:CL = "/d1trimfile:$env:USERPROFILE\"
Push-Location $radice
try { cargo build --release --locked --bin postilla-ai; if ($LASTEXITCODE) { throw 'cargo build' } } finally { Pop-Location }
New-Item (Split-Path $out) -ItemType Directory -Force | Out-Null
Remove-Item $out -ErrorAction Ignore
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::Open($out, 'Create')
try {
  foreach ($f in @{ 'manifest.json' = "$PSScriptRoot\manifest.json"; 'icona.png' = "$radice\negozio\immagini\Square44x44Logo.targetsize-256.png"; 'server/postilla-ai.exe' = "$radice\target\release\postilla-ai.exe" }.GetEnumerator()) {
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.Value, $f.Key)
  }
} finally { $zip.Dispose() }
Write-Host "Pronta: $out"
