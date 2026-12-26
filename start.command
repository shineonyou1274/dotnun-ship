#!/bin/bash
# 점눈 우주선 켜기 (맥). 두 번 누르거나 터미널에서:  bash start.command
#   --phone : 테일스케일로 폰에서도 볼 수 있게 켭니다.
#   --demo  : herdr 없이 시연 화면으로 켭니다.
# herdr가 꺼져 있으면 새 창으로 켭니다. 이미 켜져 있으면 건드리지 않습니다.
# 맥에 들어 있는 오래된 bash(3.2)에서도 돌도록 쓴다. 변수 바로 뒤에 한글이 오면 꼭 ${ } 로 감싼다.

cd "$(dirname "$0")" || exit 1
export PATH="${PATH}:${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin"
URL="http://127.0.0.1:${PORT:-4317}"
PHONE=0
DEMO=0
for arg in "$@"; do
  case "${arg}" in
    --phone) PHONE=1 ;;
    --demo) DEMO=1 ;;
    *) echo "모르는 항목입니다: ${arg}"; exit 1 ;;
  esac
done

has() { command -v "$1" >/dev/null 2>&1; }
ship_on() { curl -s -f -m 2 -o /dev/null "${URL}/state"; }

# herdr 명령을 실행하되 10초 안에 끝나지 않으면 그만둔다 (맥이 실행을 막으면 끝없이 멈춰 있을 수 있다)
ask_herdr() {
  local out pid i code
  out="$(mktemp)" || return 1
  herdr "$@" >"${out}" 2>/dev/null </dev/null &
  pid=$!
  i=0
  while kill -0 "${pid}" 2>/dev/null; do
    if [ "${i}" -ge 20 ]; then
      disown "${pid}" 2>/dev/null
      kill -9 "${pid}" 2>/dev/null
      rm -f "${out}"
      return 124
    fi
    sleep 0.5
    i=$((i + 1))
  done
  wait "${pid}"
  code=$?
  cat "${out}"
  rm -f "${out}"
  return "${code}"
}

if ship_on; then
  echo "우주선이 이미 켜져 있습니다. 브라우저를 엽니다: ${URL}"
  open "${URL}"
  exit 0
fi
if ! has node; then
  echo "Node.js를 찾지 못했습니다. install.command 를 먼저 실행해 주세요. 방금 설치했다면 창을 닫고 다시 실행해 주세요."
  exit 1
fi
if [ ! -d node_modules/ws ]; then
  echo "필요한 꾸러미를 설치합니다…"
  npm install || { echo "꾸러미를 설치하지 못했습니다. 인터넷 연결을 확인해 주세요."; exit 1; }
fi

if [ "${DEMO}" = 0 ] && ! has herdr; then
  echo "herdr가 없어서 시연 화면으로 켭니다. 진짜로 쓰려면 install.command 로 herdr를 설치해 주세요."
  DEMO=1
fi
if [ "${DEMO}" = 0 ]; then
  sessions="$(ask_herdr session list --json)"
  code=$?
  if [ "${code}" -ne 0 ]; then
    echo "herdr가 있지만 실행되지 않습니다 (코드 ${code}). 맥이 실행을 막았을 수 있습니다."
    echo "보안 설정은 풀지 말고, README의 '맥에서 herdr가 멈출 때'를 봐 주세요. 지금은 시연 화면으로 켭니다."
    DEMO=1
  elif ! printf '%s' "${sessions}" | node -e 'let d="";process.stdin.on("data",(c)=>d+=c).on("end",()=>{try{process.exit(JSON.parse(d).sessions.some((s)=>s.name==="default"&&s.running)?0:1)}catch{process.exit(1)}})'; then
    echo "herdr를 새 창으로 켭니다. 그 창은 닫지 말고 두세요."
    osascript -e 'on run argv' -e 'tell application "Terminal" to do script quoted form of item 1 of argv' -e 'end run' "$(command -v herdr)" >/dev/null \
      || echo "새 창을 열지 못했습니다. 터미널을 하나 더 열고 herdr 라고 쳐 주세요."
  fi
fi

# 서버가 응답하면 브라우저를 연다 (서버는 이 창에서 돈다)
if [ -z "${SHIP_NO_BROWSER}" ]; then
  (
    i=0
    while [ "${i}" -lt 60 ]; do
      if ship_on; then open "${URL}"; break; fi
      sleep 0.5
      i=$((i + 1))
    done
  ) &
fi

echo ""
echo "끄려면 이 창에서 Control+C 를 누르세요."
[ "${DEMO}" = 0 ] && echo "아직 켜 둔 AI가 없으면, 화면의 '＋ 새 대화' 버튼을 누르세요."
echo ""
if [ "${DEMO}" = 1 ]; then
  exec node server.js --demo
elif [ "${PHONE}" = 1 ]; then
  exec node server.js --tailscale
else
  exec node server.js
fi
