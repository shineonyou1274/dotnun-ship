#!/bin/bash
# 점눈 우주선 설치 도우미 (맥). 터미널에서:  bash install.command
# 필요한 프로그램이 있는지 확인하고, 없으면 하나씩 물어본 뒤 설치합니다.
# 로그인(테일스케일, AI 도구)은 대신 하지 않습니다. 맥 보안 설정과 herdr 설정도 건드리지 않습니다.

cd "$(dirname "$0")" || exit 1
export PATH="${PATH}:${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin"

has() { command -v "$1" >/dev/null 2>&1; }
confirm() {
  local answer
  read -r -p "$1 (y/N) " answer
  case "${answer}" in [yY]*) return 0 ;; *) return 1 ;; esac
}
# 내려받기가 끝까지 성공했을 때만 실행한다
run_script() {
  local file code
  file="$(mktemp)" || return 1
  if curl -fsSL "$1" -o "${file}"; then "$2" "${file}"; code=$?; else code=1; fi
  rm -f "${file}"
  [ "${code}" = 0 ] || echo "설치하지 못했습니다: $1"
  return "${code}"
}

echo ""
echo "점눈 우주선 설치 도우미"
echo ""

# 1. Node.js
if has node; then
  echo "Node.js: 있음 ($(node -v))"
elif has brew && confirm "Node.js가 없습니다. Homebrew로 설치할까요?"; then
  brew install node
  hash -r
fi
if ! has node; then
  echo "Node.js가 있어야 합니다. https://nodejs.org 에서 맥용(.pkg)을 받아 설치한 뒤, 터미널을 새로 열고 다시 실행해 주세요."
  exit 1
fi

# 2. herdr (공식 안내: https://herdr.dev/docs/install/)
if has herdr; then
  echo "herdr: 있음"
elif has brew; then
  if confirm "herdr가 없습니다. Homebrew로 설치할까요?"; then brew install herdr; fi
elif confirm "herdr가 없습니다. 공식 설치 스크립트(https://herdr.dev/install.sh)를 내려받아 실행할까요?"; then
  run_script https://herdr.dev/install.sh sh
fi
hash -r
has herdr || echo "herdr 없이도 시연 화면은 볼 수 있습니다. 설치 방법: https://herdr.dev/docs/install/"

# 3. 테일스케일 (폰에서 볼 때만 필요)
if has tailscale || [ -e /Applications/Tailscale.app ]; then
  echo "테일스케일: 있음"
else
  echo "테일스케일: 없음 (폰에서도 볼 때만 필요합니다. https://tailscale.com/download 에서 맥과 폰에 설치하고 같은 계정으로 로그인하세요.)"
fi

# 4. AI 도구: 하나도 없으면 Claude Code를 권한다 (공식 설치 스크립트: https://claude.ai/install.sh)
if ! has claude && ! has codex && ! has opencode && ! has gemini && ! has agy; then
  if confirm "AI 도구가 없습니다. Claude Code를 공식 설치 스크립트(https://claude.ai/install.sh)로 설치할까요?"; then
    run_script https://claude.ai/install.sh bash
    hash -r
    if has claude && confirm "지금 Claude Code를 켜서 처음 설정과 로그인을 할까요? 마친 뒤 /exit 를 입력하면 설치가 이어집니다."; then
      claude
    fi
  else
    echo "AI 도구가 하나는 있어야 승무원이 나타납니다. 시연 화면은 없어도 볼 수 있습니다."
  fi
fi

# 5. 이 폴더에 필요한 꾸러미 설치
echo ""
echo "필요한 꾸러미를 설치합니다 (npm install)…"
npm install || { echo "npm install에 실패했습니다."; exit 1; }

# 6. 처음 설정 (메인 AI, 승무원 이름)
node setup.js

# 7. 바로 켜 보기
echo ""
read -r -p "지금 우주선을 켤까요? (Y/n) " answer
case "${answer}" in
  [nN]*) echo "나중에 이 폴더의 start.command 를 두 번 누르면 켜집니다." ;;
  *) exec /bin/bash ./start.command ;;
esac
