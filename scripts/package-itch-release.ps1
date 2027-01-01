$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $root

Write-Host '=== [1/3] Ejecutando build de produccion portable (base: ./) ===' -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { throw 'npm run build fallo.' }

Write-Host '=== [2/3] Ejecutando suite completa de tests Vitest ===' -ForegroundColor Cyan
npx vitest run
if ($LASTEXITCODE -ne 0) { throw 'vitest fallo.' }

Write-Host '=== [3/3] Empaquetando dist/ en ZIP listo para itch.io / Web ===' -ForegroundColor Cyan
$pkg = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$ver = $pkg.version
$releaseDir = Join-Path $root 'release'
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

$zipPath = Join-Path $releaseDir "The-Light-in-the-Darkness-v$ver-web-itch.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

Compress-Archive -Path (Join-Path $root 'dist\*') -DestinationPath $zipPath -CompressionLevel Optimal
$sizeMb = [Math]::Round((Get-Item $zipPath).Length / 1MB, 2)

Write-Host "PAQUETE GENERADO CON EXITO: $zipPath ($sizeMb MB)" -ForegroundColor Green
Write-Host 'Listo para subir directo a itch.io (Kind: HTML, Embed in page, 1280x720, SharedArrayBuffer OFF).' -ForegroundColor Yellow
