// 점눈 우주선 연결 서버
// herdr 상태를 주기적으로 읽고, 바뀔 때마다 웹소켓으로 내보낸다.
// herdr에 쓰는 일은 채팅 입력창(/api/send, 단체방 포함), '새 대화' 버튼(/api/new-chat), '한도 확인' 버튼(/api/limits) 셋뿐이고,
// 나머지(단체방 모아 보기, 오늘 쓴 토큰, 결과물, 모델 이름 포함)는 모두 읽기다.
// 결재함(/api/approvals)은 herdr가 아니라, 물어보고 기다리는 guard.js에게 답을 돌려준다.
//
//   node server.js          실제 herdr 읽기
//   node server.js --demo   herdr 없이 가짜 상태로 화면만 확인
//   node server.js --tailscale   이 PC와, 테일스케일로 이어진 내 기기에서만 접속 허용
//   달콩(외부 AI 비서) 전용 입구는 dalcong.js 가 다른 포트(4318)에 따로 연다. 이 서버의 주소들은 터널에 연결하지 않는다.
//   환경 변수: PORT(기본 4317), HOST(기본 127.0.0.1, 쉼표로 여러 개), HERDR_SESSION(기본 default), POLL_MS(기본 700)

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const DEMO = process.argv.includes('--demo');
const { readState, readPane, sendPrompt, sendKeys, openAgentPane } = DEMO ? require('./demo') : require('./herdr');
const { demoTick } = DEMO ? require('./demo') : {};
const { SETUP_SCREEN, STATUS_KO } = require('./herdr');
const crew = require('./crew');
const room = require('./room');
const { toBubbles } = require('./bubbles');
const usage = require('./usage');
const dalcong = require('./dalcong');
const approvals = require('./approvals');
const results = require('./results');
const quota = require('./quota');
const models = require('./models');
const guard = require('./guard');

const PORT = Number(process.env.PORT || 4317);
const TAILSCALE = process.argv.includes('--tailscale');
// 서버가 요청을 받는 주소 목록. 0.0.0.0(모든 주소)은 쓰지 않는다.
const HOSTS = (process.env.HOST || '127.0.0.1').split(',').map((h) => h.trim()).filter(Boolean);
const SESSION = process.env.HERDR_SESSION || 'default';
const POLL_MS = Number(process.env.POLL_MS || 700);

// 접속을 허용할 주소(Host). 다른 기기에서 보려면 ALLOW_HOSTS에 쉼표로 추가한다.
const ALLOW_HOSTS = new Set(['127.0.0.1', 'localhost', ...(process.env.ALLOW_HOSTS || '').split(',').map((h) => h.trim()).filter(Boolean)]);
const MAX_TEXT = 4000;

// --tailscale: 이 PC의 테일스케일 주소를 알아내 그 주소에서도 받는다.
// 테일스케일 주소(100.x.x.x)에만 묶으므로 같은 와이파이의 기기나 공용 인터넷에서는 닿지 않는다.
function addTailscale() {
  const { execFileSync } = require('child_process');
  const bins = [process.env.TAILSCALE_BIN, 'tailscale', 'C:\\Program Files\\Tailscale\\tailscale.exe', '/Applications/Tailscale.app/Contents/MacOS/Tailscale'].filter(Boolean);
  for (const bin of bins) {
    try {
      const st = JSON.parse(execFileSync(bin, ['status', '--json'], { windowsHide: true, timeout: 5000, encoding: 'utf8' }));
      const ip = (st.Self.TailscaleIPs || []).find((a) => /^100\.\d+\.\d+\.\d+$/.test(a));
      if (st.BackendState !== 'Running' || !ip) throw new Error('테일스케일이 연결되어 있지 않습니다.');
      HOSTS.push(ip);
      ALLOW_HOSTS.add(ip);
      const name = String(st.Self.DNSName || '').replace(/\.$/, '');
      if (name) ALLOW_HOSTS.add(name);
      return { ip, name };
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  throw new Error('tailscale 프로그램을 찾지 못했습니다.');
}
let tailnet = null;
if (TAILSCALE) {
  try {
    tailnet = addTailscale();
  } catch (e) {
    console.error(`테일스케일 주소를 열지 못했습니다: ${e.message}`);
    process.exit(1);
  }
}

let current = null; // 마지막으로 읽은 상태
let currentKey = '';

const TYPES = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.json': 'application/json; charset=utf-8' };
const PAGES = { '/': 'public/ship.html', '/text': 'public/text.html' };

function sendFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('없는 주소입니다.');
    }
    // 다른 웹페이지가 이 화면을 안에 끼워 넣고 버튼을 누르게 하지 못하게 한다.
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache',
                         'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'" });
    res.end(data);
  });
}

// 이 화면은 터미널 출력을 보여 주고 글도 보내므로, 다른 웹사이트가 몰래 요청하지 못하게 막는다.
function trusted(req) {
  const host = String(req.headers.host || '').replace(/:\d+$/, '');
  if (!ALLOW_HOSTS.has(host)) return false;
  const origin = req.headers.origin;
  if (!origin) return req.method === 'GET'; // 주소창으로 직접 연 경우
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req, max = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.setEncoding('utf8'); // 한글이 나뉘어 도착해도 깨지지 않게
    req.on('data', (c) => {
      data += c;
      if (data.length > max) reject(new Error('요청이 너무 큽니다.'));
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function readObject(req, max) {
  const body = JSON.parse(await readBody(req, max));
  if (!body || typeof body !== 'object') throw new Error('형식이 맞지 않습니다.');
  return body;
}

function explain(e) {
  if (e.code === 'agent_blocked')
    return '승무원이 승인·질문 화면에서 기다리고 있어 글을 보낼 수 없습니다. 터미널에서 직접 답해 주세요.';
  if (e.code === 'agent_not_ready') return 'AI가 아직 글을 받을 준비가 되지 않았습니다. 방금 켰다면 조금 뒤 다시 보내고, 계속 안 되면 터미널에서 그 칸을 열어 로그인이나 처음 설정을 마쳐 주세요.';
  if (e.code === 'agent_not_found' || e.code === 'pane_not_found') return '그 칸에 에이전트가 없습니다.';
  return e.message;
}

const readStyled = (paneId) => readPane(SESSION, paneId, 200, 'recent_unwrapped', 'ansi');

// 물어보는 쪽(guard.js)은 이 PC 안에서만 온다.
const fromThisPc = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

// 결재함: guard.js가 올리고(POST /api/approvals) 답을 기다리며(GET …/wait), 함장이 화면에서 답한다(POST …/decide).
async function handleApprovals(req, res, url, query) {
  if (url === '/api/approvals/wait' && req.method === 'GET') {
    if (!fromThisPc(req)) return json(res, 403, { error: '허용되지 않은 접속입니다.' });
    const state = approvals.check(query.get('id'));
    return state ? json(res, 200, { state }) : json(res, 404, { error: '없는 결재입니다.' });
  }
  if (req.method !== 'POST' || !['/api/approvals', '/api/approvals/decide'].includes(url)) return json(res, 404, { error: '없는 주소입니다.' });
  if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 415, { error: '형식이 맞지 않습니다.' });
  let body;
  try {
    body = await readObject(req, 1024 * 1024);
  } catch {
    return json(res, 400, { error: '요청을 읽지 못했습니다.' });
  }
  if (url === '/api/approvals') {
    if (!fromThisPc(req)) return json(res, 403, { error: '허용되지 않은 접속입니다.' });
    const item = await approvals.add({ key: String(body.key || ''), tool: String(body.tool || ''), input: body.input || {}, cwd: String(body.cwd || ''), paneId: String(body.paneId || ''), reason: String(body.reason || '') });
    if (!item) return json(res, 400, { error: '물어볼 작업이 아닙니다.' });
    const who = current && current.crew.find((c) => c.paneId && c.paneId === item.paneId);
    if (who) Object.assign(item, { crewId: who.id, crewName: who.name });
    console.log(new Date().toLocaleTimeString('ko-KR'), `결재 올라옴 → ${item.crewName || item.paneId}: ${item.title}`);
    publish();
    return json(res, 200, { id: item.id });
  }
  const item = approvals.get(String(body.id || ''));
  if (!item || item.state !== 'pending' || typeof body.allow !== 'boolean') return json(res, 409, { error: '이미 끝났거나 없는 결재입니다.' });
  if (body.allow && item.force && body.again !== true) return json(res, 409, { error: '강제로 올리는 작업은 한 번 더 확인해야 합니다.' });
  approvals.decide(item.id, body.allow);
  console.log(new Date().toLocaleTimeString('ko-KR'), `결재 ${body.allow ? '허용' : '거절'} → ${item.crewName || item.paneId}: ${item.title}`);
  publish();
  return json(res, 200, { ok: true });
}

// 결과물 미리 보기: 결과 번호와 파일 순서로만 달라고 할 수 있다.
async function handleResult(req, res, url, query) {
  const id = query.get('id');
  const i = Number(query.get('i'));
  if (url === '/api/result/file') {
    const file = results.preview(id, i);
    return file ? json(res, 200, file) : json(res, 404, { error: '미리 볼 수 없는 파일입니다. 승무원이 새 일을 마쳤다면 목록이 바뀌었을 수 있습니다.' });
  }
  const pic = url === '/api/result/image' && (await results.image(id, i).catch(() => null));
  if (!pic) return json(res, 404, { error: '미리 볼 수 없는 그림입니다.' });
  // svg 안의 스크립트가 돌지 못하게 한다.
  res.writeHead(200, { 'Content-Type': pic.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'" });
  res.end(pic.body);
}

// 채팅: 승무원에게 연결된 칸의 최근 출력 읽기 / 글 보내기
async function handleApi(req, res, url, query) {
  if (url.startsWith('/api/approvals')) return handleApprovals(req, res, url, query);
  if (url.startsWith('/api/result/') && req.method === 'GET') return handleResult(req, res, url, query);
  if (url === '/api/chat' && req.method === 'GET') {
    const paneId = crew.paneOf(query.get('crew'));
    const news = paneId ? null : crew.externalHistory(query.get('crew'));
    if (news) return json(res, 200, { paneId: null, bubbles: [], external: true, log: news });
    if (!paneId) return json(res, 200, { paneId: null, bubbles: [] });
    if (asking) return json(res, 503, { error: '한도를 확인하는 중입니다.' });
    try {
      const who = current && current.crew.find((c) => c.paneId === paneId);
      return json(res, 200, { paneId, bubbles: toBubbles(await readStyled(paneId), who && who.agent), result: results.summary(paneId) });
    } catch (e) {
      return json(res, 502, { error: explain(e) });
    }
  }
  if (url === '/api/send' && req.method === 'POST') {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 415, { error: '형식이 맞지 않습니다.' });
    let body;
    try {
      body = await readObject(req);
    } catch {
      return json(res, 400, { error: '요청을 읽지 못했습니다.' });
    }
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) return json(res, 400, { error: '보낼 글이 비어 있습니다.' });
    if (text.length > MAX_TEXT) return json(res, 400, { error: `글이 너무 깁니다 (최대 ${MAX_TEXT}자).` });
    if (Array.isArray(body.crew)) return sendToMany(res, body.crew, text);
    const paneId = crew.paneOf(body.crew);
    if (!paneId) return json(res, 409, { error: '이 승무원에게 연결된 칸이 없습니다.' });
    // 설정 화면에 글을 보내면 Enter가 눌려 아무 항목이나 골라질 수 있다.
    if (current && current.zones.some((z) => z.id === paneId && z.setup)) return json(res, 409, { error: explain({ code: 'agent_not_ready' }) });
    try {
      await sendPrompt(SESSION, paneId, text);
      const who = current && current.crew.find((c) => c.id === body.crew);
      if (who) room.sent(who, paneId, text);
      console.log(new Date().toLocaleTimeString('ko-KR'), `보냄 → ${body.crew} (${paneId}): ${text.slice(0, 60)}`);
      return json(res, 200, { ok: true, paneId });
    } catch (e) {
      return json(res, 502, { error: explain(e) });
    }
  }
  if (url === '/api/new-chat' && req.method === 'POST') {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 415, { error: '형식이 맞지 않습니다.' });
    if (opening) return json(res, 409, { error: '새 대화를 여는 중입니다. 잠시만 기다려 주세요.' });
    const member = crew.newChatMember();
    if (!member) return json(res, 409, { error: "crew.config.json에 '새 대화'를 맡을 승무원(newChat)이 없습니다." });
    // 폴더: 화면에서 고른 것이 있으면 서버가 아는 목록(설정의 projects, 열려 있는 칸의 폴더)에 있을 때만 쓴다.
    let asked = '';
    let askedKind = '';
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      asked = String(body.cwd || '');
      askedKind = String(body.agent || '');
    } catch {
      return json(res, 400, { error: '요청을 읽지 못했습니다.' });
    }
    // AI 종류: 화면에서 고른 것이 있으면 서버가 아는 목록에 있을 때만 쓴다.
    let kind = crew.newChatAgent();
    if (askedKind) {
      kind = crew.newChatKind(askedKind);
      if (!kind) return json(res, 400, { error: '고를 수 있는 AI 목록에 없는 종류입니다.' });
    }
    let cwd = crew.newChatCwd();
    if (asked) {
      cwd = crew.projectPath(asked);
      if (!cwd) return json(res, 400, { error: '고를 수 있는 폴더 목록에 없는 폴더입니다.' });
    }
    if (!DEMO && !(fs.existsSync(cwd) && fs.statSync(cwd).isDirectory())) return json(res, 400, { error: `폴더가 없습니다: ${cwd}` });
    opening = true;
    try {
      const name = `ship-${Date.now().toString(36)}`; // herdr 안에서 겹치지 않는 에이전트 이름
      // Claude Code에는 '한 번 멈춤'(guard.js)을 그 대화에만 붙여 켠다. 사용자의 AI 설정 파일은 건드리지 않는다.
      const args = kind === 'claude' && guardFile ? ['--settings', guardFile] : [];
      const opened = await openAgentPane(SESSION, { cwd, label: member.name, name, kind, args });
      crew.reserve(opened.paneId, member.id);
      console.log(new Date().toLocaleTimeString('ko-KR'), `새 대화 → ${member.id} (${opened.paneId}) ${kind} ${cwd}${opened.ready ? '' : ' / ' + opened.problem}`);
      return json(res, 200, { ok: true, crew: member.id, crewName: member.name, ...opened });
    } catch (e) {
      return json(res, 502, { error: explain(e) });
    } finally {
      opening = false;
    }
  }
  if (url === '/api/rename' && req.method === 'POST') {
    // 승무원 이름 바꾸기: 이 폴더의 crew.config.json만 고친다. herdr에는 아무것도 보내지 않는다.
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 415, { error: '형식이 맞지 않습니다.' });
    let body;
    try {
      body = await readObject(req);
    } catch {
      return json(res, 400, { error: '요청을 읽지 못했습니다.' });
    }
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 12 || /[\u0000-\u001f\u007f]/.test(name)) return json(res, 400, { error: '이름은 1~12자로 적어 주세요.' });
    if (DEMO) return json(res, 409, { error: '시연 모드에서는 이름을 바꿀 수 없습니다.' });
    try {
      crew.rename(String(body.crew || ''), name);
      console.log(new Date().toLocaleTimeString('ko-KR'), `이름 바꿈 → ${body.crew}: ${name}`);
      return json(res, 200, { ok: true, name });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }
  if (url === '/api/usage' && req.method === 'GET') {
    const t = usage.tokensToday();
    const can = (current ? current.crew : []).filter((c) => c.paneId && usage.LIMIT_COMMANDS[c.agent])
      .map((c) => ({ crew: c.id, crewName: c.name, sprite: c.sprite, agent: c.agent, paneId: c.paneId, resting: ['idle', 'done'].includes(c.status), last: limits.get(c.agent) || null }));
    return json(res, 200, { tokens: t.rows, tokensAt: t.at, limits: can });
  }
  if (url === '/api/limits' && req.method === 'POST') {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 415, { error: '형식이 맞지 않습니다.' });
    let body;
    try {
      body = await readObject(req);
    } catch {
      return json(res, 400, { error: '요청을 읽지 못했습니다.' });
    }
    const c = current && current.crew.find((x) => x.id === body.crew);
    const how = c && usage.LIMIT_COMMANDS[c.agent];
    if (!c || !c.paneId || !how) return json(res, 409, { error: '이 승무원에게는 한도를 물어볼 수 없습니다.' });
    if (!['idle', 'done'].includes(c.status)) return json(res, 409, { error: `${c.name}이(가) 쉬는 중일 때만 물어볼 수 있습니다.` });
    if (asking) return json(res, 409, { error: '다른 한도를 확인하는 중입니다. 잠시만 기다려 주세요.' });
    asking = true;
    try {
      const result = await askLimits(c, how);
      limits.set(c.agent, result);
      publish();
      console.log(new Date().toLocaleTimeString('ko-KR'), `한도 확인 → ${c.id} (${c.paneId}): ${result.items.map((i) => `${i.label} ${i.percent}%`).join(', ') || '읽지 못함'}`);
      return json(res, 200, result);
    } catch (e) {
      return json(res, 502, { error: explain(e) });
    } finally {
      asking = false;
    }
  }
  if (url === '/api/room' && req.method === 'GET') {
    return json(res, 200, { messages: room.since(Number(query.get('after')) || 0) });
  }
  json(res, 404, { error: '없는 주소입니다.' });
}
let opening = false;

// 단체방 입력창: 고른 승무원 가운데 쉬고 있는 승무원에게만 같은 글을 보낸다.
// 일하는 중이거나 함장의 답을 기다리는 칸에 보내면 하던 일에 글이 섞이므로 건너뛰고, 누가 왜 못 받았는지 돌려준다.
async function sendToMany(res, ids, text) {
  if (asking) return json(res, 503, { error: '한도를 확인하는 중입니다. 잠시 뒤에 다시 보내 주세요.' });
  const got = [];
  const missed = [];
  await Promise.all([...new Set(ids)].map(async (id) => {
    const c = current && current.crew.find((x) => x.id === id);
    if (!c) return;
    if (!c.paneId) return missed.push({ crew: c.id, name: c.name, reason: '연결된 칸 없음' });
    if (!['idle', 'done'].includes(c.status)) return missed.push({ crew: c.id, name: c.name, reason: c.statusKo });
    try {
      await sendPrompt(SESSION, c.paneId, text);
      room.echo(c.paneId, text);
      got.push(c);
    } catch (e) {
      missed.push({ crew: c.id, name: c.name, reason: explain(e) });
    }
  }));
  if (got.length) {
    room.sentAll(got, text);
    console.log(new Date().toLocaleTimeString('ko-KR'), `단체방에서 보냄 → ${got.map((c) => `${c.id} (${c.paneId})`).join(', ')}: ${text.slice(0, 60)}`);
  }
  return json(res, 200, { sent: got.map((c) => c.id), missed });
}

// 한도 확인: 쉬고 있는 칸에 사용량을 보여 달라는 명령을 보내고, 나온 화면을 읽는다.
// 화면을 덮는 창이 뜨는 에이전트는 아래로 내려 나머지도 읽은 뒤 Esc로 창을 닫는다.
const limits = new Map(); // 에이전트 종류 → 마지막으로 확인한 결과 (같은 계정이면 칸마다 같다)
let asking = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function askLimits(c, how) {
  // 다른 읽기(단체방 모으기)가 끝나기를 기다린다. 확인하는 동안에는 이 화면 말고는 칸을 읽지 않는다.
  for (let i = 0; collecting && i < 40; i++) await sleep(250);
  const before = await readPane(SESSION, c.paneId, 200, 'visible');
  await sendPrompt(SESSION, c.paneId, how.command);
  let text = '';
  try {
    // 화면이 바뀔 때까지(최대 8초쯤) 기다린다.
    for (let i = 0; i < 8; i++) {
      await sleep(1000);
      text = await readPane(SESSION, c.paneId, 200, 'visible');
      if (text !== before && /\d\s*%/.test(text.slice(-1200))) break;
    }
    if (how.dialog) {
      for (let i = 0; i < 6; i++) { // 두 줄씩 내려 가며 읽어, 창이 좁아 가려진 항목도 모은다
        await sendKeys(SESSION, c.paneId, ['down', 'down']);
        await sleep(350);
        text += '\n\n' + (await readPane(SESSION, c.paneId, 200, 'visible'));
      }
    }
  } finally {
    if (how.dialog) await sendKeys(SESSION, c.paneId, ['esc']);
  }
  // 명령을 보낸 뒤에 나온 부분만 본다.
  const cut = text.lastIndexOf(how.command);
  const items = usage.parseLimits(how.dialog || cut < 0 ? text : text.slice(cut), how.label);
  if (!items.length) console.log(`한도 화면을 풀지 못했습니다 (${c.paneId}):\n${text.slice(-600)}`);
  return { at: Date.now(), crewName: c.name, paneId: c.paneId, items };
}

// 단체방: 승무원이 붙은 칸들의 출력을 차례로 읽어(읽기만 한다) 새로 나온 말을 모은다.
const ROOM_MS = Number(process.env.ROOM_MS || 4000);
let collecting = false;
async function collect() {
  if (collecting || asking || !current || !current.herdr.running) return;
  collecting = true;
  try {
    const live = new Set();
    for (const c of current.crew) {
      if (!c.paneId) continue;
      live.add(c.paneId);
      try {
        const text = await readStyled(c.paneId);
        models.look(c.paneId, c.agent, text);
        room.observe(c, c.paneId, text, ['idle', 'done', 'blocked'].includes(c.status));
      } catch {
        // 읽지 못한 칸은 다음 차례에 다시 읽는다.
      }
    }
    room.prune(live);
  } finally {
    collecting = false;
  }
}

function handle(req, res) {
  if (!trusted(req)) return json(res, 403, { error: '허용되지 않은 접속입니다.' });
  const [rawPath, rawQuery] = req.url.split('?');
  let url;
  try {
    url = decodeURIComponent(rawPath);
  } catch {
    return json(res, 400, { error: '잘못된 주소입니다.' });
  }
  if (url.startsWith('/api/'))
    return handleApi(req, res, url, new URLSearchParams(rawQuery || '')).catch((e) => {
      console.error(`요청 처리 실패 ${url}: ${e.message}`);
      if (!res.headersSent) json(res, 500, { error: '서버에서 처리하지 못했습니다.' });
    });
  if (req.method !== 'GET') return json(res, 405, { error: '허용되지 않은 요청입니다.' });
  if (PAGES[url]) return sendFile(res, path.join(__dirname, PAGES[url]));
  if (url === '/state') return json(res, 200, shown);
  // 그림은 images 폴더 안의 png만 내보낸다.
  if (/^\/images\/[\w\-/]+\.png$/.test(url)) return sendFile(res, path.join(__dirname, url));
  json(res, 404, { error: '없는 주소입니다.' });
}

const wss = new WebSocketServer({ noServer: true });
function upgrade(req, socket, head) {
  if (req.url.split('?')[0] !== '/ws' || !trusted(req)) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
}

// 터미널에서 읽은 상태에 이 서버가 아는 것(결재, 모델 이름, 사용량)을 붙인다.
function dress(state) {
  const box = approvals.list();
  const crewNow = state.crew.map((c) => {
    if (!c.paneId || !c.agent) return c;
    const z = state.zones.find((x) => x.id === c.paneId) || {};
    const model = z.model || models.modelOf(c.paneId, c.agent, z.sessionId);
    const waits = box.pending.some((a) => a.paneId === c.paneId);
    return { ...c, model, quota: z.quota || quota.gauge(c.agent, model, limits.get(c.agent)), ...(waits ? { pose: 'blocked', statusKo: '결재 기다림' } : {}) };
  });
  return { ...state, crew: crewNow, approvals: box };
}
// 상태가 달라졌으면 화면에 알린다.
let shown = null;
let shownKey = '';
function publish(changes = []) {
  if (!current) return;
  const next = dress(current);
  const key = JSON.stringify(next);
  if (key === shownKey) return;
  shown = next;
  shownKey = key;
  broadcast({ type: 'state', at: Date.now(), ...next, changes });
}

function send(ws, msg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}
function broadcast(msg) {
  for (const ws of wss.clients) send(ws, msg);
}

wss.on('connection', (ws) => {
  ws.on('error', () => {}); // 잘못된 데이터가 오면 그 연결만 끊긴다
  if (shown) send(ws, { type: 'state', at: Date.now(), ...shown, changes: [] });
});

// 이전 상태와 비교해 무엇이 바뀌었는지 뽑는다.
function diff(prev, next) {
  const changes = [];
  const before = new Map((prev ? prev.zones : []).map((z) => [z.id, z]));
  for (const z of next.zones) {
    const old = before.get(z.id);
    if (!old) changes.push({ kind: 'opened', id: z.id, to: z.statusKo });
    else if (old.status !== z.status || old.agent !== z.agent)
      changes.push({ kind: 'status', id: z.id, agent: z.agent, from: old.statusKo, to: z.statusKo });
    before.delete(z.id);
  }
  for (const id of before.keys()) changes.push({ kind: 'closed', id });
  if (prev && prev.herdr.running !== next.herdr.running)
    changes.push({ kind: 'herdr', to: next.herdr.running ? '터미널 켜짐' : '터미널 꺼짐' });
  return changes;
}

// 터미널은 처음 설정·로그인·폴더 확인 화면을 '쉬는 중'으로 알려 주기도 한다.
// 그 칸의 화면을 읽어(읽기만 한다) 사람의 답을 기다리는 것이면 '막힘'으로 바꿔 함장을 부른다.
// 설정 화면이 아닌 채로 10초가 지난 칸은 준비된 것으로 보고 더 읽지 않는다.
const SETUP_LOOK_MS = 2000;
const setupLooks = new Map(); // 터미널 id와 AI 종류 → { at, cleanSince, setup, done }
async function lookForSetup(z) {
  const key = `${z.terminalId}|${z.agent}`;
  const look = setupLooks.get(key) || { at: 0, cleanSince: 0, setup: false, done: false };
  setupLooks.set(key, look);
  const now = Date.now();
  if (look.done || now - look.at < SETUP_LOOK_MS) return look.setup;
  look.at = now;
  try {
    look.setup = SETUP_SCREEN.test(await readPane(SESSION, z.id, 200, 'visible'));
    // 대화하다가 같은 말이 나온 것은 설정 화면이 아니다 (번호 고르기는 대화로 치지 않는다).
    if (look.setup) look.setup = !toBubbles(await readStyled(z.id), z.agent).some((b) => b.who === 'captain' && !/^\d+\./.test(b.text));
  } catch {
    return look.setup; // 읽지 못했으면 다음에 다시 본다
  }
  if (look.setup) look.cleanSince = 0;
  else if (!look.cleanSince) look.cleanSince = now;
  else if (now - look.cleanSince > 10000) look.done = true;
  return look.setup;
}
async function markSetup(read) {
  if (DEMO || !read.herdr.running) return;
  const live = new Set(read.zones.map((z) => `${z.terminalId}|${z.agent}`));
  for (const key of setupLooks.keys()) if (!live.has(key)) setupLooks.delete(key);
  await Promise.all(read.zones.map(async (z) => {
    if (!z.agent || !['idle', 'done', 'unknown'].includes(z.status) || !(await lookForSetup(z))) return;
    read.counts[z.status === 'unknown' ? 'other' : 'resting']--;
    read.counts.blocked++;
    Object.assign(z, { status: 'blocked', statusKo: STATUS_KO.blocked, setup: true });
  }));
}

// '한 번 멈춤'을 새 대화에 붙일 설정 파일. 만들지 못하면 그 기능 없이 켠다.
let guardFile = null;
if (!DEMO) {
  try {
    guardFile = guard.sessionSettings(PORT);
  } catch (e) {
    console.error(`'한 번 멈춤'을 준비하지 못했습니다: ${e.message}`);
  }
}

let polling = false;
let misses = 0; // 터미널 상태를 잇달아 못 읽은 횟수
async function poll() {
  if (polling) return;
  polling = true;
  try {
    const read = await readState(SESSION);
    // 한두 번 못 읽은 것으로 승무원을 모두 떼어 내지 않는다. 세 번 잇달아 못 읽으면 꺼진 것으로 본다.
    misses = read.herdr.running ? 0 : misses + 1;
    if (misses && misses < 3 && current && current.herdr.running) return;
    await markSetup(read);
    const next = { ...read, ...crew.update(read) };
    const key = JSON.stringify(next);
    if (key !== currentKey) {
      const changes = diff(current, next);
      current = next;
      currentKey = key;
      publish(changes);
      for (const c of changes) console.log(new Date().toLocaleTimeString('ko-KR'), JSON.stringify(c));
    }
    if (DEMO) demoTick(approvals, results, next.crew);
    else {
      results.observe(next.crew);
      // 사용량은 화면을 보고 있는 사람이 있을 때만 묻는다.
      if (wss.clients.size) quota.refresh(next.crew.filter((c) => c.paneId).map((c) => c.agent), publish);
    }
    approvals.sweep(DEMO);
    publish();
  } catch (e) {
    console.error(`상태를 읽지 못했습니다: ${e.message}`);
  } finally {
    polling = false;
  }
}

// 주소마다 따로 듣는다 (예: 127.0.0.1 과 테일스케일 주소).
let ready = 0;
for (const host of HOSTS) {
  const server = http.createServer(handle);
  server.on('upgrade', upgrade);
  server.on('error', (e) => {
    console.error(`${host}:${PORT} 에서 서버를 열지 못했습니다: ${e.message}`);
    process.exit(1);
  });
  server.listen(PORT, host, () => {
    console.log(`점눈 우주선: http://${host}:${PORT}`);
    if (++ready < HOSTS.length) return;
    if (tailnet && tailnet.name) console.log(`폰에서는 이 주소도 됩니다: http://${tailnet.name}:${PORT}`);
    console.log(`(${DEMO ? '시연 모드: herdr에 접속하지 않음' : `herdr 세션: ${SESSION}`}, ${POLL_MS}ms마다 읽기)`);
    poll();
    setInterval(poll, POLL_MS);
    setInterval(collect, ROOM_MS);
    dalcong.start(crew);
  });
}
