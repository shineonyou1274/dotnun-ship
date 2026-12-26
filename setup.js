// 처음 설정: 필요한 프로그램이 있는지 확인하고, 몇 가지를 물어 crew.config.json을 만든다.
//   node setup.js                                  묻고 답하며 정한다
//   node setup.js --agent codex --name claude=보리  묻지 않고 적은 것만 바꾼다 (AI에게 설치를 맡길 때 쓴다)
//       --agent: '새 대화'로 켤 AI, --name: 승무원id=새 이름 (여러 번 쓸 수 있다). 둘 다 없이 --list만 쓰면 지금 설정을 보여 준다.
// 이 스크립트는 아무것도 설치하지 않고, herdr에도 아무것도 쓰지 않는다. 이 폴더의 crew.config.json만 고친다.

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { execFileSync } = require('child_process');

const CONFIG_PATH = path.join(__dirname, 'crew.config.json');

// 고를 수 있는 AI: herdr가 알아보는 종류 이름(kind), 화면에 보일 이름, 실행 명령
const AGENTS = [
  { kind: 'claude', label: 'Claude Code', cmd: 'claude' },
  { kind: 'codex', label: 'Codex', cmd: 'codex' },
  { kind: 'opencode', label: 'opencode', cmd: 'opencode' },
  { kind: 'gemini', label: 'Gemini CLI', cmd: 'gemini' },
  { kind: 'agy', label: 'Antigravity', cmd: 'agy' },
];

function has(cmd) {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function tailscaleFound() {
  if (has('tailscale')) return true;
  return ['C:\\Program Files\\Tailscale\\tailscale.exe', '/Applications/Tailscale.app/Contents/MacOS/Tailscale'].some((p) => fs.existsSync(p));
}

function readConfig() {
  return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^\uFEFF/, ''));
}
function setMain(config, main) {
  config.newChatAgent = main.kind;
  for (const c of config.crew) if (c.newChat && /^새 대화/.test(c.agentLabel || '새 대화')) c.agentLabel = `새 대화 · ${main.label}`;
}

// 묻지 않고 바꾸기. 하나라도 잘못되면 아무것도 저장하지 않는다.
function fromArgs(args) {
  const config = readConfig();
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--list') continue;
    const value = args[i + 1] || '';
    if (args[i] === '--agent') {
      const main = AGENTS.find((a) => a.kind === value);
      if (!main) throw new Error(`--agent 는 ${AGENTS.map((a) => a.kind).join(', ')} 중 하나여야 합니다.`);
      setMain(config, main);
    } else if (args[i] === '--name') {
      const [, id, name] = value.match(/^([^=]+)=(.+)$/) || [];
      const c = config.crew.find((x) => x.id === id);
      if (!c) throw new Error(`--name 은 승무원id=새 이름 으로 적어 주세요. id: ${config.crew.map((x) => x.id).join(', ')}`);
      if (!name.trim() || name.trim().length > 12) throw new Error('이름은 1~12자로 적어 주세요.');
      c.name = name.trim();
    } else throw new Error(`모르는 항목입니다: ${args[i]}`);
    i++;
  }
  if (args.some((a) => a !== '--list')) {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n');
    console.log('crew.config.json에 저장했습니다.');
  }
  console.log(`새 대화로 켤 AI: ${config.newChatAgent || 'claude'}`);
  console.log(`이 PC에 있는 AI: ${AGENTS.filter((a) => has(a.cmd)).map((a) => a.kind).join(', ') || '없음'}`);
  for (const c of config.crew) console.log(`  ${c.id}: ${c.name} (${c.agentLabel || ''}, ${c.color})`);
}

async function main() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  // 줄을 차례로 받는다 (입력을 파일이나 다른 명령에서 넘겨받아도 빠뜨리지 않는다).
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (q) => {
    process.stdout.write(q);
    const { value } = await lines.next();
    return (value || '').trim();
  };

  console.log('\n점눈 우주선 처음 설정\n');
  console.log('1) 필요한 프로그램');
  const herdr = has('herdr');
  const tail = tailscaleFound();
  console.log(`   herdr   : ${herdr ? '있음' : '없음 → README의 설치 방법을 따라 주세요. 없으면 화면에 승무원이 연결되지 않습니다.'}`);
  console.log(`   테일스케일    : ${tail ? '있음' : '없음 → 폰에서 볼 때만 필요합니다.'}`);
  const installed = AGENTS.filter((a) => has(a.cmd));
  console.log(`   설치된 AI 도구: ${installed.length ? installed.map((a) => a.label).join(', ') : '찾지 못함'}`);

  let config;
  try {
    config = readConfig();
  } catch (e) {
    console.error(`\ncrew.config.json을 읽지 못했습니다: ${e.message}`);
    process.exit(1);
  }

  console.log("\n2) 메인 AI: '새 대화' 버튼을 누르면 실행할 AI를 고릅니다.");
  AGENTS.forEach((a, i) => console.log(`   ${i + 1}. ${a.label}${has(a.cmd) ? '' : ' (이 PC에서 찾지 못함)'}`));
  const nowKind = config.newChatAgent || 'claude';
  const nowIndex = Math.max(0, AGENTS.findIndex((a) => a.kind === nowKind));
  const picked = await ask(`   번호 (그냥 Enter = ${AGENTS[nowIndex].label}): `);
  const main = AGENTS[Number(picked) - 1] || AGENTS[nowIndex];
  setMain(config, main);

  console.log('\n3) 승무원 이름: 바꾸려면 새 이름을 쓰고, 그대로 두려면 Enter를 누르세요.');
  for (const c of config.crew) {
    const name = await ask(`   ${c.color} 승무원 (${c.agentLabel}) [${c.name}]: `);
    if (name) c.name = name;
  }

  console.log("\n4) '새 대화'로 여는 칸의 작업 폴더");
  const cwd = await ask(`   폴더 경로 (그냥 Enter = ${config.newChatCwd || '사용자 홈 폴더'}): `);
  if (cwd) {
    if (fs.existsSync(cwd)) config.newChatCwd = cwd;
    else console.log('   그 폴더가 없어서 바꾸지 않았습니다.');
  }
  rl.close();

  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n');
  console.log('\ncrew.config.json에 저장했습니다. 나중에 이 파일을 직접 고쳐도 됩니다.');
  console.log('\n켜는 방법');
  const ext = { win32: 'cmd', darwin: 'command' }[process.platform]; // 두 번 눌러 켜는 파일
  console.log(`   이 PC에서만 보기 : ${ext ? `start.${ext} 를 두 번 누르기` : 'npm start'}  → http://127.0.0.1:4317`);
  console.log(`   폰에서도 보기    : ${ext ? `start-phone.${ext} 를 두 번 누르기` : 'npm run start:phone'} (테일스케일이 켜져 있어야 합니다)\n`);
}

if (process.argv.length > 2) {
  try {
    fromArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
} else main();
