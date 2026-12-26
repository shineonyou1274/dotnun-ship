# 점눈 우주선 켜기 (윈도우). start.cmd 나 start-phone.cmd 를 두 번 누르면 실행됩니다.
#   -Phone : 테일스케일로 폰에서도 볼 수 있게 켭니다.
#   -Demo  : herdr 없이 시연 화면으로 켭니다.
# herdr가 꺼져 있으면 새 창으로 켭니다. 이미 켜져 있으면 건드리지 않습니다.
param([switch]$Phone, [switch]$Demo)

Set-Location $PSScriptRoot
$port = if ($env:PORT) { [int]$env:PORT } else { 4317 }
$url = "http://127.0.0.1:$port"

function Test-Tool($name) { [bool](Get-Command $name -ErrorAction SilentlyContinue) }
function Test-Ship { try { (Invoke-WebRequest "$url/state" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { $false } }

if (Test-Ship) {
  Write-Host "우주선이 이미 켜져 있습니다. 브라우저를 엽니다: $url"
  Start-Process $url
  exit 0
}
if (-not (Test-Tool node)) {
  Write-Host 'Node.js를 찾지 못했습니다. install.cmd 를 먼저 실행해 주세요. 방금 설치했다면 창을 닫고 다시 실행해 주세요.'
  exit 1
}
if (-not (Test-Path 'node_modules\ws')) {
  Write-Host '필요한 꾸러미를 설치합니다…'
  npm.cmd install
  if ($LASTEXITCODE -ne 0) { Write-Host '꾸러미를 설치하지 못했습니다. 인터넷 연결을 확인해 주세요.'; exit 1 }
}

if (-not $Demo -and -not (Test-Tool herdr)) {
  Write-Host 'herdr가 없어서 시연 화면으로 켭니다. 진짜로 쓰려면 install.cmd 로 herdr를 설치해 주세요.'
  $Demo = $true
}
if (-not $Demo) {
  $on = $false
  try { $on = [bool]((herdr session list --json | Out-String | ConvertFrom-Json).sessions | Where-Object { $_.name -eq 'default' -and $_.running }) } catch {}
  if (-not $on) {
    Write-Host 'herdr를 새 창으로 켭니다. 그 창은 닫지 말고 두세요.'
    Start-Process herdr
  }
}

# 서버가 응답하면 브라우저를 연다 (서버는 이 창에서 돈다)
$opener = "for (`$i = 0; `$i -lt 60; `$i++) { try { Invoke-WebRequest '$url/state' -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process '$url'; break } catch { Start-Sleep -Milliseconds 500 } }"
if (-not $env:SHIP_NO_BROWSER) { Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile', '-Command', $opener }

Write-Host ''
Write-Host '끄려면 이 창에서 Ctrl+C 를 누르세요.'
if (-not $Demo) { Write-Host "아직 켜 둔 AI가 없으면, 화면의 '＋ 새 대화' 버튼을 누르세요." }
Write-Host ''
$serverArgs = @('server.js')
if ($Demo) { $serverArgs += '--demo' } elseif ($Phone) { $serverArgs += '--tailscale' }
node @serverArgs
exit $LASTEXITCODE
