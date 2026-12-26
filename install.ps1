# 점눈 우주선 설치 도우미 (윈도우)
#   install.cmd 를 두 번 누르거나:  powershell -ExecutionPolicy Bypass -File install.ps1
# 필요한 프로그램이 있는지 확인하고, 없으면 하나씩 물어본 뒤 설치합니다.
# 로그인(테일스케일, AI 도구)은 대신 하지 않습니다. 방화벽과 herdr 설정도 건드리지 않습니다.

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Test-Tool($name) { [bool](Get-Command $name -ErrorAction SilentlyContinue) }
function Confirm-Step($question) { (Read-Host "$question (y/N)") -match '^[yY]' }
function Update-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}

Write-Host "`n점눈 우주선 설치 도우미`n"

# 1. Node.js
if (Test-Tool node) {
  Write-Host "Node.js: 있음 ($(node -v))"
} elseif (Confirm-Step 'Node.js가 없습니다. winget으로 설치할까요?') {
  winget install --id OpenJS.NodeJS.LTS -e
  Update-Path
} else {
  Write-Host 'Node.js가 있어야 합니다. https://nodejs.org 에서 설치한 뒤 다시 실행해 주세요.'
  exit 1
}
if (-not (Test-Tool node)) {
  Write-Host 'Node.js를 설치했지만 아직 명령을 찾지 못했습니다. PowerShell 창을 새로 열고 다시 실행해 주세요.'
  exit 1
}

# 2. herdr (공식 설치 스크립트: https://herdr.dev)
if (Test-Tool herdr) {
  Write-Host "herdr: 있음 ($(herdr --version))"
} elseif (Confirm-Step 'herdr가 없습니다. 공식 설치 스크립트(https://herdr.dev/install.ps1)를 내려받아 실행할까요?') {
  Invoke-RestMethod https://herdr.dev/install.ps1 | Invoke-Expression
  Update-Path
} else {
  Write-Host 'herdr 없이도 시연 화면(npm run demo)은 볼 수 있습니다. 설치 방법: https://herdr.dev'
}

# 3. 테일스케일 (폰에서 볼 때만 필요)
$tailscale = (Test-Tool tailscale) -or (Test-Path 'C:\Program Files\Tailscale\tailscale.exe')
if ($tailscale) {
  Write-Host '테일스케일: 있음'
} elseif (Confirm-Step '테일스케일이 없습니다. 폰에서도 화면을 보려면 필요합니다. winget으로 설치할까요?') {
  winget install --id Tailscale.Tailscale -e
  Write-Host '설치 후 테일스케일을 실행해 로그인하고, 폰에도 같은 계정으로 테일스케일을 설치해 주세요.'
}

# 4. AI 도구: 하나도 없으면 Claude Code를 권한다 (공식 설치 스크립트: https://claude.ai/install.ps1)
if (-not ('claude', 'codex', 'opencode', 'gemini', 'agy' | Where-Object { Test-Tool $_ })) {
  if (Confirm-Step 'AI 도구가 없습니다. Claude Code를 공식 설치 스크립트(https://claude.ai/install.ps1)로 설치할까요?') {
    Invoke-RestMethod https://claude.ai/install.ps1 | Invoke-Expression
    Update-Path
    if ((Test-Tool claude) -and (Confirm-Step '지금 Claude Code를 켜서 처음 설정과 로그인을 할까요? 마친 뒤 /exit 를 입력하면 설치가 이어집니다.')) {
      claude
    }
  } else {
    Write-Host 'AI 도구가 하나는 있어야 승무원이 나타납니다. 시연 화면은 없어도 볼 수 있습니다.'
  }
}

# 5. 이 폴더에 필요한 꾸러미 설치
Write-Host "`n필요한 꾸러미를 설치합니다 (npm install)…"
npm.cmd install
if ($LASTEXITCODE -ne 0) { Write-Host 'npm install에 실패했습니다.'; exit 1 }

# 6. 처음 설정 (메인 AI, 승무원 이름)
node setup.js

# 7. 바로 켜 보기
if ((Read-Host "`n지금 우주선을 켤까요? (Y/n)") -notmatch '^[nN]') {
  & (Join-Path $PSScriptRoot 'start.ps1')
} else {
  Write-Host '나중에 이 폴더의 start.cmd 를 두 번 누르면 켜집니다.'
}
