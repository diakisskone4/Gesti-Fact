# Construit l'installateur Windows de Gesti-Fact : desktop\release\Gesti-Fact-Setup-<version>.exe
# Prérequis (sur le PC de compilation uniquement) : Python 3.11 à 3.13, Node.js 20+
#   powershell -ExecutionPolicy Bypass -File desktop\build-setup.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Step($text) { Write-Host "`n=== $text ===" -ForegroundColor Cyan }
function Check($what) { if ($LASTEXITCODE -ne 0) { throw "Échec : $what" } }

# 1. Interface web (Expo) compilée pour le bureau : API servie sur la même origine
Step 'Interface (Expo web)'
Push-Location "$root\frontend"
if (-not (Test-Path node_modules)) { npm install; Check 'npm install (frontend)' }
if (Test-Path dist) { Remove-Item -Recurse -Force dist }
$env:EXPO_PUBLIC_DESKTOP = '1'
npx expo export -p web; Check 'expo export'
Remove-Item Env:EXPO_PUBLIC_DESKTOP
Pop-Location

# 2. Serveur local (Django + SQLite) compilé en .exe
Step 'Serveur local (PyInstaller)'
Push-Location "$root\backend"
if (-not (Test-Path .venv)) { py -3.11 -m venv .venv; Check 'création du venv' }
.\.venv\Scripts\python -m pip install -q -r requirements.txt waitress pyinstaller; Check 'pip install'
.\.venv\Scripts\pyinstaller gestifact-server.spec --noconfirm; Check 'pyinstaller'
Pop-Location

# 3. Application Electron + installateur NSIS
Step 'Installateur (electron-builder)'
Push-Location "$root\desktop"
if (-not (Test-Path node_modules)) { npm install; Check 'npm install (desktop)' }
npm run dist; Check 'electron-builder'
Pop-Location

Step 'Terminé'
Get-ChildItem "$root\desktop\release\*.exe" | ForEach-Object { Write-Host $_.FullName -ForegroundColor Green }
