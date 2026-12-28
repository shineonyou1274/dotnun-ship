# 점눈 우주선

내 AI 친구들을 귀여운 우주선 승무원으로 한눈에 보고 일을 맡기는 관제실입니다.

**[소개 페이지 보기](https://shineonyou1274.github.io/dotnun-ship/)**

![점눈 우주선 화면](images/preview.png)

## 쉬운 설치 3단계

**윈도우**

1. **받아서 풀기**: [우주선 내려받기](https://github.com/shineonyou1274/dotnun-ship/archive/refs/heads/main.zip)를 누르고, 받은 파일을 오른쪽 클릭해 **압축 풀기**를 고릅니다.
2. **실행 파일 누르기**: 푼 폴더에서 `install.cmd`를 두 번 누르고 묻는 말에 답합니다. 없는 프로그램은 하나씩 물어보고 설치합니다.
3. **브라우저 열기**: 설치가 끝나고 Enter를 누르면 우주선이 열립니다. **＋ 새 대화**를 눌러 첫 승무원을 부르세요.

다음부터는 `start.cmd`만 두 번 누르면 됩니다.

**맥**은 터미널에 아래 한 줄을 붙여넣습니다. 맥에서는 시연 화면까지만 확인했습니다.

```bash
cd ~ && curl -L -o dotnun-ship.zip https://github.com/shineonyou1274/dotnun-ship/archive/refs/heads/main.zip && unzip dotnun-ship.zip && cd dotnun-ship-main && bash install.command
```

## 자세한 설정 안내

궁금한 것만 눌러서 펼쳐 보세요.

<details>
<summary><b>이런 화면이에요</b></summary>

- AI가 일하는 중이면 승무원이 일하는 그림으로, 답을 기다리면 함장을 부르는 그림으로, 쉬는 중이면 수면 캡슐 그림으로 바뀝니다.
- 일이 하나 끝날 때마다 화물칸에 상자가 하나씩 쌓입니다.
- 승무원을 누르면 그 칸의 최근 대화가 채팅처럼 보이고, 입력창으로 말을 보낼 수 있습니다.
- 글을 쓰는 대신 마이크(🎤)로 말해서 입력할 수도 있습니다.
- '단체방'을 누르면 승무원들이 새로 한 말이 한곳에 시간순으로 모입니다. 서버를 켠 뒤에 나온 말만 모입니다. 여기서 말하면 쉬고 있는 승무원 모두에게 한 번에 갑니다. 일하는 중이거나 함장을 부르는 승무원은 건너뛰고, 빼고 싶은 승무원은 입력창 위에서 뺄 수 있습니다. 받은 AI가 모두 답하므로 사용량도 그만큼 듭니다.
- 승무원 목록의 ✎를 누르면 화면에서 바로 이름을 바꿀 수 있습니다.
- '사용량'을 누르면 오늘 쓴 토큰(Claude Code, Codex, opencode의 기록 파일을 읽음)과 Claude Code의 한도(5시간·주간)를 볼 수 있습니다.
- '새 대화' 버튼으로 새 칸을 열고 AI를 실행할 수 있습니다. 어떤 AI로 열지, 어느 프로젝트 폴더에서 열지 고를 수 있습니다.
- 테일스케일을 쓰면 폰에서도 같은 화면을 볼 수 있습니다.
- 승무원 이름 옆에 실제로 쓰는 모델 이름이 보입니다. 알 수 없으면 AI 이름만 보입니다.
- 승무원 목록의 작은 고리는 구독의 남은 사용량(5시간·주간)입니다. 승무원을 누르면 다시 채워지는 시각도 보입니다. Codex와 Antigravity(agy)는 저절로 확인하고, Claude Code는 '사용량'에서 '한도 확인'을 누르면 보입니다. 알 수 없으면 '확인 불가'로 나오거나 보이지 않습니다. 로그인 토큰이나 인증 파일은 읽지 않습니다.
- 일이 끝나면 대화 아래 '결과물'에 새로 만들거나 고친 파일이 모입니다. 누르면 문서·웹페이지·그림과 바뀐 줄을 화면 안에서 봅니다. `.env`나 열쇠처럼 민감해 보이는 파일은 열지 않습니다.
- 쓰다 만 글은 승무원마다 브라우저에 저장되고, 보내면 지워집니다.

승무원은 [herdr](https://herdr.dev)에서 돌고 있는 AI 에이전트(Claude Code, Codex, Gemini CLI 같은 AI 도구)입니다.

</details>

<details>
<summary><b>밖으로 나가는 일은 한 번 멈춤 (결재함)</b></summary>

승무원이 아래 일을 하려고 하면 바로 실행하지 않고 우주선 오른쪽 위에 **결재 대기**가 뜹니다. 무엇을, 어디에, 왜 하려는지 보고 **이번만 허용**이나 **거절**을 누릅니다.

- 저장소에 올리기(`git push`)
- 배포
- 메일이나 메시지 보내기
- 파일을 한꺼번에 지우기

강제로 올리기(`--force`)는 한 번 더 확인합니다. 30분 동안 답이 없으면 실행하지 않습니다.

**되는 범위**

- Claude Code만 됩니다. Codex, opencode, Gemini 등에는 아직 붙지 않습니다.
- '＋ 새 대화'로 연 Claude Code에는 저절로 붙습니다. 터미널에서 직접 켠 Claude Code에도 붙이려면 `npm.cmd run guard:on`을 한 번 실행합니다. 내 Claude Code 설정 파일(`~/.claude/settings.json`)에 한 항목을 더하고, 고치기 전 파일은 `.bak`으로 남깁니다. 이미 켜져 있던 Claude Code는 껐다 켜야 합니다. 끄기는 `npm.cmd run guard:off`, 확인은 `npm.cmd run guard:status`입니다.
- 우주선이 꺼져 있으면 Claude Code가 터미널 칸에서 직접 묻습니다.
- 명령의 모양을 보고 알아채는 장치입니다. 실수를 줄여 주지만 모든 위험을 막지는 못합니다.

</details>

<details>
<summary><b>준비물과 필요한 프로그램</b></summary>

| 프로그램 | 쓰임 | 꼭 필요한가 |
|---|---|---|
| [Node.js](https://nodejs.org) 18 이상 | 이 화면의 서버를 돌립니다 | 예 |
| [herdr](https://herdr.dev/docs/install/) (터미널용) | AI 에이전트 칸을 관리합니다 | 예 (시연 화면만 볼 때는 아니요) |
| AI 도구 (Claude Code, Codex, opencode, Gemini CLI 등) | 승무원이 되는 에이전트 | 하나 이상 |
| [테일스케일](https://tailscale.com) | 폰에서 볼 때 | 아니요 |

AI 도구와 테일스케일의 로그인은 각자 계정으로 직접 해야 합니다.

herdr 홈페이지에는 데스크톱 앱(Herdr App)도 있지만, 이 화면은 터미널에서 쓰는 herdr(Herdr TUI)로 만들고 시험했습니다. 아래 설치 도우미는 터미널용을 설치합니다.

</details>

<details>
<summary><b>AI에게 설치 맡기기</b></summary>

PC에서 명령을 실행할 수 있는 AI 도구(Claude Code, Codex 등)가 이미 있다면, 아래 글을 그대로 복사해 붙여넣으세요. 웹 채팅창의 AI는 PC에 설치할 수 없습니다.

```text
내 윈도우 PC에 '점눈 우주선'을 설치해 줘.
저장소: https://github.com/shineonyou1274/dotnun-ship

먼저 저장소의 README.md를 읽고, 아래 순서대로 해 줘.
1. Node.js 18 이상, herdr, 테일스케일, 그리고 AI 도구(claude, codex, opencode, gemini, agy)가 있는지 확인하고 결과를 알려 줘. 이미 있는 것은 다시 설치하거나 설정을 바꾸지 마.
2. 없는 것은 무엇을 어디서 설치하는지 말하고, 내가 좋다고 하면 설치해 줘.
   - Node.js: winget install --id OpenJS.NodeJS.LTS -e
   - herdr(터미널용): powershell -ExecutionPolicy Bypass -c "irm https://herdr.dev/install.ps1 | iex"
   - 테일스케일(폰에서도 볼 때만. 필요한지 나에게 물어봐): winget install --id Tailscale.Tailscale -e
   - AI 도구가 하나도 없을 때만: 어떤 것을 쓸지 나에게 물어보고 공식 설치 방법을 알려 줘.
   관리자 허용 창이 뜨면 내가 직접 누를게. 약관 동의를 묻거나 네가 실행할 수 없으면, 내가 PowerShell에 붙여넣을 명령을 알려 줘.
   설치한 뒤 명령을 못 찾으면 PATH를 다시 읽어 봐. 그래도 안 되면 AI 도구를 껐다 켜라고 알려 줘.
3. 저장소를 내 사용자 폴더 아래 dotnun-ship 폴더에 받아 줘. 같은 폴더가 이미 있으면 덮어쓰지 말고 나에게 물어봐.
   - git이 있으면 git clone. 없으면 https://github.com/shineonyou1274/dotnun-ship/archive/refs/heads/main.zip 을 받아 풀어 줘. git을 새로 설치할 필요는 없어.
   - ZIP 안에는 dotnun-ship-main 폴더가 한 겹 더 있어. package.json이 dotnun-ship 폴더 바로 안에 오게 해 줘.
4. 그 폴더에서 npm.cmd install을 실행해 줘. install.ps1은 사람이 답하는 설치 도우미라서 네가 실행하지 마.
5. 그 폴더에서 node setup.js --list 로 승무원 목록을 보여 주고 두 가지를 물어봐 줘.
   - '새 대화' 버튼으로 켤 AI 하나 (내 PC에 있는 것 중에서)
   - 이름을 바꿀 승무원 (그대로 둬도 돼)
   답을 들으면 이렇게 저장해 줘: node setup.js --agent codex --name claude=보리 --name codex=콩이
   (--name은 승무원id=새 이름. 바꿀 것만 적으면 돼.)
6. 로그인, 비밀번호 입력, 약관 동의는 하지 말고 내가 할 수 있게 방법만 알려 줘. 방화벽과 보안 설정은 바꾸지 마.
7. 다 되면 start.cmd(이 PC에서만) 또는 start-phone.cmd(폰에서도, 테일스케일에 로그인되어 있어야 함)를 내가 두 번 누르도록 폴더 위치를 알려 줘. 우주선을 네가 켜지는 마.
중간에 실패하면 멈추고, 오류 내용과 다음에 할 일을 쉽게 설명해 줘.
```

</details>

<details>
<summary><b>내려받기와 설치 자세히 (윈도우·맥·리눅스)</b></summary>

### 내려받기

**ZIP으로 받기 (git이 없어도 됩니다)**

1. 이 페이지 위쪽의 초록색 **Code** 버튼 → **Download ZIP**을 누릅니다.
2. 받은 `dotnun-ship-main.zip`을 마우스 오른쪽 클릭 → **압축 풀기**를 누릅니다. 압축을 풀지 않고 안에서 바로 실행하면 안 됩니다.
3. 압축을 푼 폴더를 엽니다. 안에 `dotnun-ship-main` 폴더가 하나 더 있으면 그 안으로 들어갑니다. **`install.ps1`과 `package.json`이 보이는 폴더**가 맞는 곳입니다.

**git으로 받기**

```powershell
git clone https://github.com/shineonyou1274/dotnun-ship.git
cd dotnun-ship
```

### 설치

#### 윈도우

`install.cmd`를 두 번 누릅니다. "Windows의 PC 보호" 창이 뜨면 **추가 정보** → **실행**을 누릅니다(인터넷에서 받은 파일이라 뜨는 창입니다).

명령으로 하려면 이 폴더에서 연 PowerShell에 아래 한 줄을 붙여넣습니다.

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1
```

설치 도우미는 아래 일을 합니다. 없는 프로그램은 하나씩 물어보고, `y`를 눌러야 설치합니다. 이름과 폴더는 잘 모르겠으면 그냥 Enter를 누르세요.

1. Node.js, herdr, 테일스케일(폰에서 볼 때만)이 있는지 확인합니다.
2. AI 도구가 하나도 없으면 Claude Code를 설치할지 물어봅니다. 다른 AI 도구를 쓰려면 각 도구의 공식 안내대로 설치하세요.
3. 필요한 꾸러미를 설치합니다(`npm install`).
4. 메인 AI와 승무원 이름을 물어보고 `crew.config.json`에 저장합니다.
5. 지금 켤지 물어봅니다. Enter를 누르면 우주선이 켜지고 브라우저가 열립니다.

#### 맥

맥에서는 시연 화면까지 확인했습니다. 진짜 herdr와 AI를 연결하는 것, 아래 `.command` 파일을 맥에서 실행하는 것은 아직 확인하지 못했습니다.

터미널 앱을 열고(⌘+스페이스 → `터미널` → Enter) 아래를 한 줄씩 붙여넣습니다. 내려받기, 압축 풀기, 설치 도우미 실행을 차례로 합니다.

```bash
cd ~
curl -L -o dotnun-ship.zip https://github.com/shineonyou1274/dotnun-ship/archive/refs/heads/main.zip
unzip dotnun-ship.zip
cd dotnun-ship-main
bash install.command
```

설치 도우미가 하는 일은 윈도우와 같습니다. 다만 Node.js는 Homebrew(맥용 프로그램 설치 도구)가 있을 때만 대신 설치하고, 없으면 받을 곳을 알려 줍니다. 테일스케일은 받을 곳만 알려 줍니다.

다음부터는 사용자 폴더의 `dotnun-ship-main` 폴더에서 `start.command`를 두 번 누릅니다. 폰에서도 보려면 `start-phone.command`를 누릅니다.

**"열 수 없음" 창이 뜨면**: 브라우저로 받은 파일은 맥이 두 번 눌러 여는 것을 막을 수 있습니다. 보안 설정을 풀지 말고 창을 닫은 뒤, 터미널에 `bash `(뒤에 한 칸 띄움)를 치고 `start.command` 파일을 터미널 창으로 끌어다 놓은 다음 Enter를 누르세요.

<a id="맥에서-herdr가-멈출-때"></a>
**맥에서 herdr가 멈출 때**: 브라우저로 직접 받은 herdr 파일은 맥이 실행을 막을 수 있습니다. 보안 설정을 풀지 말고 막힌 파일을 지운 뒤, [공식 안내](https://herdr.dev/docs/install/)의 방법으로 다시 설치하세요. Homebrew가 있으면 `brew install herdr`, 없으면 `curl -fsSL https://herdr.dev/install.sh | sh`입니다. `herdr --version`을 쳐서 버전이 나오면 됩니다.

#### 리눅스

아직 시험하지 못했습니다. herdr와 테일스케일을 각 공식 사이트의 안내대로 먼저 설치한 뒤, 폴더에서 아래를 실행합니다.

```
npm install
npm run setup
```

</details>

<details>
<summary><b>켜고 쓰기, 마이크, 시연 화면</b></summary>

맥에서는 `start.cmd` 대신 `start.command`, `start-phone.cmd` 대신 `start-phone.command`를 누릅니다.

| 두 번 누를 파일 | 뜻 | 주소 |
|---|---|---|
| `start.cmd` | 이 PC에서만 보기 | http://127.0.0.1:4317 |
| `start-phone.cmd` | 폰에서도 보기 (테일스케일) | 실행하면 주소가 창에 나옵니다 |

1. `start.cmd`를 두 번 누릅니다. herdr가 꺼져 있으면 새 창으로 켜 주고, 준비되면 브라우저를 엽니다. 검은 창 두 개(herdr, 우주선 서버)는 닫지 말고 두세요.
2. 화면에서 AI와 폴더를 고르고 **＋ 새 대화**를 누릅니다. 30초쯤 걸릴 수 있습니다.
3. AI를 처음 켜면 화면 색 고르기, 로그인, "이 폴더를 믿나요?"를 물어봅니다. 그러면 승무원이 함장을 부르고, 우주선이 어느 칸인지 알려 줍니다. herdr 창의 '점눈 우주선' 작업 공간에서 그 칸을 열어 직접 답해 주세요. 한 번 답하면 다음부터는 바로 대화할 수 있습니다.
4. 승무원을 누르고 말을 걸어 보세요.

herdr 칸에서 직접 `claude`, `codex` 같은 명령으로 켠 AI도 승무원으로 나타납니다.

**끄기**: 우주선 서버 창에서 Ctrl+C를 누릅니다. herdr의 AI들은 그대로 돌아갑니다. PC를 껐다 켰다면 `start.cmd`만 다시 누르면 됩니다.

#### 마이크로 말하기

크롬이나 엣지에서 쓸 수 있습니다.

1. 승무원을 고르고 입력창 옆의 🎤를 누릅니다. 처음에는 브라우저가 마이크를 허용할지 물어봅니다.
2. 말하면 입력창에 글로 적힙니다. 다 말했으면 🎤를 한 번 더 누릅니다.
3. 맞게 적혔는지 보고 Enter나 **보내기**를 누릅니다. 저절로 보내지지는 않습니다.

폰에서는 브라우저가 이 주소(`http://100.x.x.x`)의 마이크를 막습니다. 입력창을 누르고 폰 자판에 있는 마이크로 말해 주세요.

🎤로 말한 소리는 글로 바꾸기 위해 브라우저 회사의 음성 인식으로 보내집니다(크롬은 구글). 개인 정보는 말하지 마세요.

#### 시연 화면만 보기

herdr나 AI 도구 없이 [Node.js](https://nodejs.org) 18 이상만 있으면 가짜 승무원들이 움직이는 화면을 볼 수 있습니다. 이 폴더에서 연 PowerShell에서 실행합니다.

```powershell
powershell -ExecutionPolicy Bypass -File start.ps1 -Demo
```

맥에서는 이 폴더에서 연 터미널에 아래를 넣습니다.

```bash
bash start.command --demo
```

#### 명령으로 켜기

`npm.cmd install`을 한 번 한 뒤 `npm.cmd start`, `npm.cmd run start:phone`, `npm.cmd run demo` 중 하나를 실행합니다. 이때는 herdr와 브라우저를 직접 열어야 합니다. 맥·리눅스에서는 `npm.cmd` 대신 `npm`으로 씁니다.

윈도우 PowerShell에서 `npm`이라고만 쓰면 "이 시스템에서 스크립트를 실행할 수 없으므로…" 오류가 나는 PC가 많아 `npm.cmd`로 적었습니다.

</details>

<details>
<summary><b>안 될 때</b></summary>

| 이런 일이 생기면 | 이렇게 해 보세요 |
|---|---|
| "이 시스템에서 스크립트를 실행할 수 없으므로…" | `npm` 대신 `npm.cmd`로 씁니다. `.ps1` 파일은 `powershell -ExecutionPolicy Bypass -File 파일이름`으로 실행합니다 |
| `package.json`을 찾을 수 없다는 오류 (`ENOENT`) | 다른 폴더에서 실행한 것입니다. `package.json`이 보이는 폴더에서 창을 다시 엽니다 |
| `Cannot find module 'ws'` | `npm.cmd install`을 실행합니다 |
| 방금 설치한 `node`나 `herdr` 명령을 찾지 못함 | PowerShell 창을 닫고 새로 엽니다 |
| `EADDRINUSE` | 우주선이 이미 켜져 있습니다. 브라우저에서 http://127.0.0.1:4317 을 열거나, 먼저 켠 창에서 Ctrl+C로 끕니다 |
| 화면은 뜨는데 승무원이 "연결된 칸 없음" | herdr 칸에서 AI가 실행 중인지, 그 AI가 설정의 `agents`에 적힌 종류인지 봅니다 |
| 폰에서 안 열림 | PC와 폰의 테일스케일이 켜져 있는지, `start-phone.cmd`로 켰는지 봅니다. 그래도 안 되면 아래 방화벽 안내를 봅니다 |

</details>

<details>
<summary><b>새 버전으로 바꾸기</b></summary>

- **ZIP으로 받았다면**: 새 ZIP을 다른 폴더에 풀고, 쓰던 폴더의 `crew.config.json`(있으면 `.env`도)을 새 폴더에 복사한 뒤 `npm.cmd install`을 실행합니다.
- **git으로 받았다면**: 폴더에서 `git pull`을 하고 `npm.cmd install`을 실행합니다. `crew.config.json`을 고쳐서 `git pull`이 멈추면 `git stash` → `git pull` → `git stash pop` 순서로 합니다.

바꾼 뒤에는 서버를 껐다 켜고 브라우저를 새로 고칩니다.

</details>

<details>
<summary><b>폰에서 보기</b></summary>

1. PC와 폰에 테일스케일을 설치하고 같은 계정으로 로그인합니다.
2. PC에서 `start-phone.cmd`를 두 번 누릅니다.
3. 화면에 나온 `http://100.x.x.x:4317` 주소를 폰 브라우저에 입력합니다.

서버는 이 PC 자신(127.0.0.1)과 테일스케일 주소에서만 접속을 받습니다. 같은 와이파이의 다른 기기나 공용 인터넷에서는 열리지 않습니다.

폰에서 열리지 않으면 윈도우 방화벽이 막고 있을 수 있습니다. 관리자 PowerShell에서 아래 규칙을 추가하면 테일스케일 연결로 들어오는 4317번 포트만 허용됩니다.

```powershell
New-NetFirewallRule -DisplayName "dotnun-ship 4317 (Tailscale)" -Direction Inbound -Protocol TCP -LocalPort 4317 -InterfaceAlias Tailscale -Action Allow
```

</details>

<details>
<summary><b>승무원 설정</b></summary>

`crew.config.json` 한 파일에서 바꿉니다. 저장하면 화면에 바로 반영됩니다. 묻고 답하는 방식으로 바꾸려면 `npm.cmd run setup`을 다시 실행합니다.

| 항목 | 뜻 |
|---|---|
| `newChatAgent` | '새 대화' 버튼이 실행할 AI (`claude`, `codex`, `opencode`, `gemini`, `agy` 등) |
| `newChatAgents` | '새 대화' 옆에서 고를 수 있는 AI 목록. 예: `["claude", "codex"]`. 적지 않으면 `newChatAgent`와 승무원들이 맡는 종류가 나옵니다 |
| `newChatCwd` | '새 대화'에서 폴더를 고르지 않았을 때 쓰는 작업 폴더. 비워 두면 사용자 홈 폴더 |
| `projects` | '새 대화'에서 고를 수 있는 프로젝트 폴더 목록. 예: `[{"name": "내 작업", "path": "C:\\Projects\\my_work"}]`. 지금 열려 있는 칸의 폴더는 적지 않아도 목록에 나옵니다 |
| `crew[].name` | 승무원 이름 |
| `crew[].agents` | 이 승무원이 맡는 에이전트 종류. 같은 종류 칸이 여럿이면 먼저 열린 칸 하나만 붙습니다 |
| `crew[].newChat` | `true`이면 '새 대화' 버튼으로 연 칸을 맡습니다. 여럿이면 첫 번째 승무원이 가장 나중에 연 칸을 맡고, 이전 칸은 나머지 승무원이 이어받습니다. 자리가 모자라면 닫히지 않고 '못 태운 칸'에 남습니다 |
| `crew[].agentLabel` | 이름 아래에 작게 보이는 글 |
| `crew[].color` | 그림 색: 분홍, 초록, 파랑, 노랑, 연보라, 주황, 청록, 빨강 |
| `crew[].room` | 방: `topLeft`, `topRight`, `bottomLeft`, `bottomRight`, `bridge` |

</details>

<details>
<summary><b>외부 AI 비서 연결 (선택)</b></summary>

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

</details>

<details>
<summary><b>herdr에 하는 일과 안전</b></summary>

이 서버가 herdr에 쓰는 일은 세 가지뿐입니다.

- 채팅 입력창: 고른 칸의 에이전트에게 글을 보냅니다. 단체방에서는 고른 여러 칸에 같은 글을 보냅니다.
- '새 대화' 버튼: '점눈 우주선' 작업 공간에 새 칸을 열고 AI를 실행합니다. 폴더는 설정의 `projects`와 열려 있는 칸의 폴더 가운데서만 고를 수 있습니다.
- '한도 확인' 버튼: 쉬고 있는 Claude Code 칸에 `/usage` 명령을 보내 화면을 읽고, Esc로 그 창을 닫습니다.

'새 대화'로 Claude Code를 켤 때는 '한 번 멈춤' 설정 파일을 함께 넘깁니다. 결재함의 허용과 거절은 herdr를 거치지 않습니다.

칸을 닫거나 비우는 일, herdr 설정을 바꾸는 일은 하지 않습니다. 나머지는 모두 읽기입니다.

이 화면에 접속할 수 있는 사람은 내 에이전트에게 글을 보낼 수 있습니다. 주소를 공용 인터넷에 열지 마세요.

</details>

<details>
<summary><b>시험한 환경</b></summary>

- 윈도우 11, Node.js 22, herdr 0.9.5
- 맥: 시연 화면과, 흉내 낸 herdr를 붙인 실제 모드(새 대화, 글 보내기, 이름 바꾸기)까지. 진짜 herdr·AI 연결, 폰에서 보기, `.command` 파일은 아직 확인하지 못했습니다.
- 마이크: 크롬에서 음성 인식이 켜지는 것과, 흉내 낸 인식 결과가 입력창에 적히는 것까지. 실제 목소리로는 아직 확인하지 못했습니다.
- 한 번 멈춤: 흉내 낸 요청으로 허용·거절·무응답과 우주선이 꺼진 경우까지. 로그인한 Claude Code가 실제로 멈추는 것은 아직 확인하지 못했습니다.
- herdr의 버전이 바뀌면 연결 방식이 달라져 동작하지 않을 수 있습니다.

</details>

<details>
<summary><b>폴더 구성</b></summary>

| 파일 | 내용 |
|---|---|
| `server.js` | 웹 서버와 웹소켓 |
| `herdr.js` | herdr 연결 (읽기, 글 보내기, 새 칸 열기) |
| `crew.js` | 승무원과 칸 짝짓기, 화물칸 상자 |
| `bubbles.js` | 칸 출력을 누가 한 말인지 나누기 |
| `room.js` | 단체방: 승무원들이 새로 한 말과 모두에게 보낸 말 모으기 |
| `usage.js` | 사용량: 오늘 쓴 토큰 읽기, 한도 화면 풀어내기 |
| `quota.js`, `models.js` | 남은 사용량과 모델 이름 알아내기 |
| `results.js` | 결과물: 일이 끝난 뒤 바뀐 파일 찾기와 미리보기 |
| `risk.js`, `approvals.js`, `guard.js` | 한 번 멈춤: 물어볼 일 가려내기, 결재함, Claude Code에 붙는 장치 |
| `demo.js` | 시연 화면의 가짜 자료 |
| `dalcong.js` | 외부 AI 비서 전용 입구 (4318 포트, 토큰 필요) |
| `start-dalcong-tunnel.ps1` | 그 입구만 Cloudflare 터널에 연결 |
| `crew.config.json` | 승무원 설정 |
| `setup.js` | 처음 설정 |
| `install.cmd`, `install.ps1` | 윈도우 설치 도우미 |
| `start.cmd`, `start-phone.cmd`, `start.ps1` | 윈도우에서 두 번 눌러 켜기 |
| `install.command`, `start.command`, `start-phone.command` | 맥에서 설치하고 켜기 |
| `public/ship.html` | 우주선 화면 |
| `public/text.html` | 글자 확인 화면 |
| `docs/` | 소개 페이지 |
| `images/` | 우주선 그림(`ship.png`), 잘라 둔 승무원 그림(`cut/`), README 맨 위의 화면 사진(`preview.png`). 그림은 이 저장소 주인이 직접 만들었습니다 |
| `tools/cut_sprites.py` | 원본 그림에서 승무원을 한 명씩 잘라 내는 도구. 원본 그림은 저장소에 없어서, 자기 그림으로 바꿀 때만 씁니다 |

</details>

## 사용 조건

- **코드**: MIT 라이선스입니다. 자유롭게 쓰고 고치고 나눠도 됩니다. ([LICENSE](LICENSE))
- **그림**: `images/`와 `docs/images/` 폴더의 그림은 MIT가 아닙니다. 이 프로젝트 안에서만 쓸 수 있고, 따로 떼어 쓰려면 허락이 필요합니다. ([images/LICENSE.md](images/LICENSE.md))
