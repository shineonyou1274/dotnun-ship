# 점눈 우주선

내 AI 친구들을 귀여운 우주선 승무원으로 한눈에 보고 대화하는 화면입니다.

![점눈 우주선 화면](images/preview.png)

## 이런 화면이에요

- AI가 일하는 중이면 승무원이 일하는 그림으로, 답을 기다리면 함장을 부르는 그림으로, 쉬는 중이면 수면 캡슐 그림으로 바뀝니다.
- 일이 하나 끝날 때마다 화물칸에 상자가 하나씩 쌓입니다.
- 승무원을 누르면 그 칸의 최근 대화가 채팅처럼 보이고, 입력창으로 말을 보낼 수 있습니다.
- '단체방'을 누르면 승무원들이 새로 한 말이 한곳에 시간순으로 모입니다. 서버를 켠 뒤에 나온 말만 모이고, 보기만 할 수 있습니다.
- 승무원 목록의 ✎를 누르면 화면에서 바로 이름을 바꿀 수 있습니다.
- '사용량'을 누르면 오늘 쓴 토큰(Claude Code, Codex, opencode의 기록 파일을 읽음)과 Claude Code의 한도(5시간·주간)를 볼 수 있습니다.
- '새 대화' 버튼으로 새 칸을 열고 AI를 실행할 수 있습니다. 어떤 AI로 열지, 어느 프로젝트 폴더에서 열지 고를 수 있습니다.
- 테일스케일을 쓰면 폰에서도 같은 화면을 볼 수 있습니다.

승무원은 [herdr](https://herdr.dev)에서 돌고 있는 AI 에이전트(Claude Code, Codex, Gemini CLI 같은 AI 도구)입니다.

## 처음이라면 이 순서로

1. **내려받기**: ZIP을 받아 압축을 풉니다. → [1. 내려받기](#1-내려받기)
2. **설치**: 폴더에서 설치 도우미를 한 번 실행합니다. → [2. 설치](#2-설치)
3. **구경**: 시연 화면이 뜨는지 봅니다. → [3. 시연 화면 보기](#3-시연-화면-보기)
4. **진짜로 쓰기**: herdr에서 AI를 켜고 우주선을 켭니다. → [4. 내 AI와 연결하기](#4-내-ai와-연결하기)

구경만 하려면 [Node.js](https://nodejs.org) 18 이상만 있으면 되고, 3번까지만 하면 됩니다.

## 준비물

| 프로그램 | 쓰임 | 꼭 필요한가 |
|---|---|---|
| [Node.js](https://nodejs.org) 18 이상 | 이 화면의 서버를 돌립니다 | 예 |
| [herdr](https://herdr.dev/docs/install/) (터미널용) | AI 에이전트 칸을 관리합니다 | 예 (시연 화면만 볼 때는 아니요) |
| AI 도구 (Claude Code, Codex, opencode, Gemini CLI 등) | 승무원이 되는 에이전트 | 하나 이상 |
| [테일스케일](https://tailscale.com) | 폰에서 볼 때 | 아니요 |

AI 도구와 테일스케일의 로그인은 각자 계정으로 직접 해야 합니다.

herdr 홈페이지에는 데스크톱 앱(Herdr App)도 있지만, 이 화면은 터미널에서 쓰는 herdr(Herdr TUI)로 만들고 시험했습니다. 아래 설치 도우미는 터미널용을 설치합니다.

## 1. 내려받기

**ZIP으로 받기 (git이 없어도 됩니다)**

1. 이 페이지 위쪽의 초록색 **Code** 버튼 → **Download ZIP**을 누릅니다.
2. 받은 `dotnun-ship-main.zip`을 마우스 오른쪽 클릭 → **압축 풀기**를 누릅니다. 압축을 풀지 않고 안에서 바로 실행하면 안 됩니다.
3. 압축을 푼 폴더를 엽니다. 안에 `dotnun-ship-main` 폴더가 하나 더 있으면 그 안으로 들어갑니다. **`install.ps1`과 `package.json`이 보이는 폴더**가 맞는 곳입니다.

**git으로 받기**

```powershell
git clone https://github.com/shineonyou1274/dotnun-ship.git
cd dotnun-ship
```

## 2. 설치

### 윈도우

1. `install.ps1`이 보이는 폴더의 빈 곳에서 **Shift를 누른 채 마우스 오른쪽 클릭** → **PowerShell 창 여기에서 열기**(윈도우 11은 **터미널에서 열기**)를 고릅니다.
2. 열린 창에 아래 한 줄을 붙여넣고 Enter를 누릅니다.

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1
```

설치 도우미는 아래 일을 합니다. 묻는 말에 답하면 되고, 잘 모르겠으면 이름과 폴더는 그냥 Enter를 눌러도 됩니다.

1. Node.js, herdr, 테일스케일이 있는지 확인하고, 없으면 하나씩 물어본 뒤 설치합니다. 설치하려면 `y`를 누릅니다.
2. 필요한 꾸러미를 설치합니다(`npm install`).
3. 메인 AI와 승무원 이름을 물어보고 `crew.config.json`에 저장합니다.

Claude Code 같은 AI 도구는 설치해 주지 않습니다. 각 도구의 공식 안내대로 따로 설치하고 로그인해 주세요.

### 맥·리눅스

아직 시험하지 못했습니다. herdr와 테일스케일을 각 공식 사이트의 안내대로 먼저 설치한 뒤, 폴더에서 아래를 실행합니다.

```
npm install
npm run setup
```

## 3. 시연 화면 보기

같은 창에서 아래를 실행하고, 브라우저에서 http://127.0.0.1:4317 을 엽니다. herdr나 AI 도구가 없어도 가짜 승무원들이 움직입니다.

```powershell
npm.cmd run demo
```

설치 도우미를 쓰지 않고 구경만 할 때는 `npm.cmd install`을 먼저 한 번 실행합니다. 다 봤으면 PowerShell 창에서 **Ctrl+C**를 눌러 끕니다.

> **왜 `npm`이 아니라 `npm.cmd`인가요?** 윈도우 PowerShell에서 `npm`이라고만 쓰면 "이 시스템에서 스크립트를 실행할 수 없으므로…" 오류가 나는 PC가 많습니다. `npm.cmd`는 그런 PC에서도 됩니다. 맥·리눅스에서는 `npm`으로 씁니다.

## 4. 내 AI와 연결하기

창을 두 개 씁니다. 하나는 herdr, 하나는 우주선 서버입니다.

1. **herdr 켜기**: 새 PowerShell 창에서 `herdr`를 실행합니다.
2. **AI 켜기**: herdr 칸 안에서 쓰는 AI의 명령을 실행합니다. 예: `claude`, `codex`, `opencode`, `gemini`. 로그인하라고 나오면 먼저 마칩니다.
3. **AI를 더 태우기 (선택)**: 칸에서 마우스 오른쪽 클릭으로 칸을 나누거나 새 탭을 만들고, 거기서 다른 AI를 실행합니다.
4. **우주선 켜기**: `package.json`이 있는 폴더에서 다른 PowerShell 창을 열고 아래를 실행합니다. 시연 화면이 켜져 있으면 먼저 Ctrl+C로 끕니다.

```powershell
npm.cmd start
```

5. 브라우저에서 http://127.0.0.1:4317 을 엽니다. 켜 둔 AI가 승무원으로 나타나면 성공입니다. 승무원을 누르면 대화할 수 있습니다.

| 명령 | 뜻 | 주소 |
|---|---|---|
| `npm.cmd start` | 이 PC에서만 보기 | http://127.0.0.1:4317 |
| `npm.cmd run start:phone` | 폰에서도 보기 (테일스케일) | 실행하면 주소가 화면에 나옵니다 |
| `npm.cmd run demo` | herdr 없이 구경하기 | http://127.0.0.1:4317 |

**끄기**: 우주선 서버 창에서 Ctrl+C를 누릅니다. herdr의 AI들은 그대로 돌아갑니다.

**다음에 다시 켜기**: PC를 껐다 켰다면 4번만 다시 하면 됩니다. 설치는 다시 하지 않습니다.

## 안 될 때

| 이런 일이 생기면 | 이렇게 해 보세요 |
|---|---|
| "이 시스템에서 스크립트를 실행할 수 없으므로…" | `npm` 대신 `npm.cmd`로 씁니다. `.ps1` 파일은 `powershell -ExecutionPolicy Bypass -File 파일이름`으로 실행합니다 |
| `package.json`을 찾을 수 없다는 오류 (`ENOENT`) | 다른 폴더에서 실행한 것입니다. `package.json`이 보이는 폴더에서 창을 다시 엽니다 |
| `Cannot find module 'ws'` | `npm.cmd install`을 실행합니다 |
| 방금 설치한 `node`나 `herdr` 명령을 찾지 못함 | PowerShell 창을 닫고 새로 엽니다 |
| `EADDRINUSE` | 우주선이 이미 켜져 있습니다. 먼저 켠 창에서 Ctrl+C로 끕니다 |
| 화면은 뜨는데 승무원이 "연결된 칸 없음" | herdr 칸에서 AI가 실행 중인지, 그 AI가 설정의 `agents`에 적힌 종류인지 봅니다 |
| 폰에서 안 열림 | PC와 폰의 테일스케일이 켜져 있는지, `start:phone`으로 켰는지 봅니다. 그래도 안 되면 아래 방화벽 안내를 봅니다 |

## 새 버전으로 바꾸기

- **ZIP으로 받았다면**: 새 ZIP을 다른 폴더에 풀고, 쓰던 폴더의 `crew.config.json`(있으면 `.env`도)을 새 폴더에 복사한 뒤 `npm.cmd install`을 실행합니다.
- **git으로 받았다면**: 폴더에서 `git pull`을 하고 `npm.cmd install`을 실행합니다. `crew.config.json`을 고쳐서 `git pull`이 멈추면 `git stash` → `git pull` → `git stash pop` 순서로 합니다.

바꾼 뒤에는 서버를 껐다 켜고 브라우저를 새로 고칩니다.

## 폰에서 보기

1. PC와 폰에 테일스케일을 설치하고 같은 계정으로 로그인합니다.
2. PC에서 `npm.cmd run start:phone`을 실행합니다.
3. 화면에 나온 `http://100.x.x.x:4317` 주소를 폰 브라우저에 입력합니다.

서버는 이 PC 자신(127.0.0.1)과 테일스케일 주소에서만 접속을 받습니다. 같은 와이파이의 다른 기기나 공용 인터넷에서는 열리지 않습니다.

폰에서 열리지 않으면 윈도우 방화벽이 막고 있을 수 있습니다. 관리자 PowerShell에서 아래 규칙을 추가하면 테일스케일 연결로 들어오는 4317번 포트만 허용됩니다.

```powershell
New-NetFirewallRule -DisplayName "dotnun-ship 4317 (Tailscale)" -Direction Inbound -Protocol TCP -LocalPort 4317 -InterfaceAlias Tailscale -Action Allow
```

## 승무원 설정

`crew.config.json` 한 파일에서 바꿉니다. 저장하면 화면에 바로 반영됩니다. 묻고 답하는 방식으로 바꾸려면 `npm.cmd run setup`을 다시 실행합니다.

| 항목 | 뜻 |
|---|---|
| `newChatAgent` | '새 대화' 버튼이 실행할 AI (`claude`, `codex`, `opencode`, `gemini`, `agy` 등) |
| `newChatAgents` | '새 대화' 옆에서 고를 수 있는 AI 목록. 예: `["claude", "codex"]`. 적지 않으면 `newChatAgent`와 승무원들이 맡는 종류가 나옵니다 |
| `newChatCwd` | '새 대화'에서 폴더를 고르지 않았을 때 쓰는 작업 폴더. 비워 두면 사용자 홈 폴더 |
| `projects` | '새 대화'에서 고를 수 있는 프로젝트 폴더 목록. 예: `[{"name": "내 작업", "path": "C:\\Projects\\my_work"}]`. 지금 열려 있는 칸의 폴더는 적지 않아도 목록에 나옵니다 |
| `crew[].name` | 승무원 이름 |
| `crew[].agents` | 이 승무원이 맡는 에이전트 종류. 같은 종류 칸이 여럿이면 먼저 열린 칸 하나만 붙습니다 |
| `crew[].newChat` | `true`이면 '새 대화' 버튼으로 연 칸을 맡습니다. 새 대화를 또 열면 새 칸으로 옮겨 가고, 이전 칸은 닫히지 않고 '못 태운 칸'에 남습니다 |
| `crew[].agentLabel` | 이름 아래에 작게 보이는 글 |
| `crew[].color` | 그림 색: 분홍, 초록, 파랑, 노랑, 연보라, 주황, 청록, 빨강 |
| `crew[].room` | 방: `topLeft`, `topRight`, `bottomLeft`, `bottomRight`, `bridge` |

## 외부 AI 비서 연결 (선택)

터미널 칸 없이, 바깥에 있는 AI 비서가 "지금 무엇을 하는지"만 알려 오는 승무원 자리를 둘 수 있습니다. 설정 파일에 `"external": true`인 승무원이 그 자리이고, 여러 명을 둘 수 있습니다. 자리마다 토큰이 따로 있어서 자기 자리만 바꿀 수 있습니다.

- 전용 입구는 화면 서버(4317)와 다른 포트(4318)에 따로 열리고, 이 PC 안(127.0.0.1)에서만 받습니다.
- 그 입구에는 자리마다 아래 세 주소만 있습니다. 터미널을 읽거나 글을 보내는 길은 없습니다.
- 모든 요청에 `Authorization: Bearer <그 자리의 토큰>` 헤더가 필요합니다. 소식을 보낼 때(POST)는 `Content-Type: application/json` 헤더도 필요합니다. 토큰이 하나도 없으면 입구를 열지 않습니다.

| 주소 | 하는 일 |
|---|---|
| `GET /api/crew/<id>/health` | 연결 확인 |
| `GET /api/crew/<id>/status` | 지금 상태·말풍선·바뀐 시각 |
| `POST /api/crew/<id>/status` | `{"state": "working\|idle\|done", "message": "말풍선", "task": "작업 이름"}` 을 받아 화면에 반영. `message`는 200자, `task`는 60자까지 |

id가 `dalcong`인 자리는 `/api/dalcong/health`, `/api/dalcong/status`로도 됩니다.

켜는 순서:

1. `npm.cmd run dalcong:token` — `.env`에 `dalcong` 자리의 토큰을 만듭니다 (한 번만). 다른 자리는 설정 파일에 승무원을 적은 뒤 `node dalcong.js --make-token <id>`.
2. 서버를 켭니다 (`npm.cmd start` 또는 `npm.cmd run start:phone`). 이미 켜져 있었다면 껐다 켭니다.
3. 바깥에서 들어오게 하려면 `powershell -ExecutionPolicy Bypass -File start-dalcong-tunnel.ps1` — 4318 포트만 Cloudflare 무료 터널에 연결하고, 나온 주소를 `tunnel-url.txt`에 적습니다. `cloudflared`가 필요합니다 (`winget install --id Cloudflare.cloudflared -e`). 이 스크립트는 `dalcong` 자리의 토큰으로 입구를 확인하므로, 다른 자리만 쓰더라도 설정의 `dalcong` 자리와 1번의 토큰이 있어야 합니다.

잘 되는지 이 PC에서 먼저 시험해 보세요. `여기에_토큰`을 `.env`에 있는 값으로 바꾸고 PowerShell에 붙여넣으면 승무원의 말풍선이 바뀝니다. 바깥의 비서에게는 `http://127.0.0.1:4318` 대신 터널 주소를 알려 주면 됩니다.

```powershell
$token = '여기에_토큰'
$body = '{"state": "working", "message": "자료를 찾는 중이에요", "task": "자료 조사"}'
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:4318/api/crew/dalcong/status' -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($body))
```

터널 주소는 켤 때마다 바뀝니다. `.env`와 `tunnel-url.txt`는 저장소에 올라가지 않습니다. 토큰이 새어 나갔다면 `.env`에서 그 줄을 지우고 1번부터 다시 하면 됩니다.

## herdr에 하는 일

이 서버가 herdr에 쓰는 일은 세 가지뿐입니다.

- 채팅 입력창: 고른 칸의 에이전트에게 글을 보냅니다.
- '새 대화' 버튼: '점눈 우주선' 작업 공간에 새 칸을 열고 AI를 실행합니다. 폴더는 설정의 `projects`와 열려 있는 칸의 폴더 가운데서만 고를 수 있습니다.
- '한도 확인' 버튼: 쉬고 있는 Claude Code 칸에 `/usage` 명령을 보내 화면을 읽고, Esc로 그 창을 닫습니다.

칸을 닫거나 비우는 일, herdr 설정을 바꾸는 일은 하지 않습니다. 나머지는 모두 읽기입니다.

이 화면에 접속할 수 있는 사람은 내 에이전트에게 글을 보낼 수 있습니다. 주소를 공용 인터넷에 열지 마세요.

## 시험한 환경

- 윈도우 11, Node.js 22, herdr 0.9.5
- herdr의 버전이 바뀌면 연결 방식이 달라져 동작하지 않을 수 있습니다.

## 폴더 구성

| 파일 | 내용 |
|---|---|
| `server.js` | 웹 서버와 웹소켓 |
| `herdr.js` | herdr 연결 (읽기, 글 보내기, 새 칸 열기) |
| `crew.js` | 승무원과 칸 짝짓기, 화물칸 상자 |
| `room.js` | 단체방: 승무원들이 새로 한 말 모으기 |
| `usage.js` | 사용량: 오늘 쓴 토큰 읽기, 한도 화면 풀어내기 |
| `dalcong.js` | 외부 AI 비서 전용 입구 (4318 포트, 토큰 필요) |
| `start-dalcong-tunnel.ps1` | 그 입구만 Cloudflare 터널에 연결 |
| `crew.config.json` | 승무원 설정 |
| `setup.js` | 처음 설정 |
| `install.ps1` | 윈도우 설치 도우미 |
| `public/ship.html` | 우주선 화면 |
| `public/text.html` | 글자 확인 화면 |
| `images/` | 우주선 그림(`ship.png`), 잘라 둔 승무원 그림(`cut/`), README 맨 위의 화면 사진(`preview.png`). 그림은 이 저장소 주인이 직접 만들었습니다 |
| `tools/cut_sprites.py` | 원본 그림에서 승무원을 한 명씩 잘라 내는 도구. 원본 그림은 저장소에 없어서, 자기 그림으로 바꿀 때만 씁니다 |

## 사용 조건

- **코드**: MIT 라이선스입니다. 자유롭게 쓰고 고치고 나눠도 됩니다. ([LICENSE](LICENSE))
- **그림**: `images/` 폴더의 그림은 MIT가 아닙니다. 이 프로젝트 안에서만 쓸 수 있고, 따로 떼어 쓰려면 허락이 필요합니다. ([images/LICENSE.md](images/LICENSE.md))
