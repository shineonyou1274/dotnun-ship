# 달콩(외부 AI 비서) 전용 입구(4318)만 Cloudflare 무료 터널(Quick Tunnel)에 연결합니다.
# 우주선 화면 서버(4317)는 연결하지 않습니다.
#
#   먼저:  node dalcong.js --make-token   (한 번만)  →  npm run start:phone  (서버 켜기)
#   실행:  .\start-dalcong-tunnel.ps1
#   끄기:  이 창에서 Ctrl+C
#
# 터널 주소는 켤 때마다 새로 나옵니다. 나온 주소는 tunnel-url.txt 에 적어 둡니다(저장소에는 올라가지 않습니다).

$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = 4318

# .env 에서 토큰과 포트를 읽는다
$token = ''
$envFile = Join-Path $here '.env'
if (Test-Path $envFile) {
  foreach ($line in Get-Content $envFile -Encoding UTF8) {
    if ($line -match '^\s*DALCONG_TOKEN\s*=\s*(.+?)\s*$') { $token = $Matches[1] }
    if ($line -match '^\s*DALCONG_PORT\s*=\s*(\d+)\s*$') { $port = [int]$Matches[1] }
  }
}
if ($token.Length -lt 32) {
  Write-Host '.env 에 DALCONG_TOKEN 이 없습니다. 먼저  node dalcong.js --make-token  을 실행한 뒤 서버를 다시 켜 주세요.' -ForegroundColor Red
  exit 1
}

# cloudflared 찾기
$cf = $null
$found = Get-Command cloudflared -ErrorAction SilentlyContinue
if ($found) { $cf = $found.Source }
if (-not $cf) {
  foreach ($p in @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe")) {
    if (Test-Path $p) { $cf = $p; break }
  }
}
if (-not $cf) {
  Write-Host 'cloudflared 가 없습니다. 아래 명령으로 설치한 뒤 다시 실행해 주세요.' -ForegroundColor Red
  Write-Host '  winget install --id Cloudflare.cloudflared -e'
  exit 1
}

# 달콩 전용 입구가 켜져 있는지 확인
try {
  $r = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/dalcong/health" -Headers @{ Authorization = "Bearer $token" } -TimeoutSec 5
  if (-not $r.ok) { throw '응답이 이상합니다.' }
} catch {
  Write-Host "달콩 전용 입구(127.0.0.1:$port)가 응답하지 않습니다. 우주선 서버를 먼저 켜 주세요 (npm run start:phone)." -ForegroundColor Red
  exit 1
}

$urlFile = Join-Path $here 'tunnel-url.txt'
if (Test-Path $urlFile) { Remove-Item $urlFile -Confirm:$false }
Write-Host "터널을 여는 중입니다 (대상: http://localhost:$port) ..."

try {
  & $cf tunnel --no-autoupdate --url "http://localhost:$port" 2>&1 | ForEach-Object {
    $line = "$_"
    if (-not (Test-Path $urlFile) -and $line -match 'https://[a-z0-9-]+\.trycloudflare\.com') {
      $url = $Matches[0]
      Set-Content -Path $urlFile -Value $url -Encoding ascii
      Write-Host ''
      Write-Host "공개 주소: $url" -ForegroundColor Green
      Write-Host "상태 확인: $url/api/dalcong/health   (Authorization: Bearer <DALCONG_TOKEN> 필요)"
      Write-Host '이 창을 닫거나 Ctrl+C 를 누르면 터널이 닫힙니다.'
      Write-Host ''
    } elseif ($line -match 'ERR|error|failed') {
      Write-Host $line -ForegroundColor Yellow
    }
  }
} finally {
  if (Test-Path $urlFile) { Remove-Item $urlFile -Confirm:$false }
}
