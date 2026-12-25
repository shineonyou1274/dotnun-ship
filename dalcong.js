// 외부 AI 비서 전용 입구.
// 우주선 화면 서버(4317)와 따로, 이 PC 안(127.0.0.1)에서만 듣는 작은 서버를 하나 더 연다.
// 여기에는 자리마다 health·status 주소만 있고, 터미널을 읽거나 글을 보내는 길은 아예 없다.
// 바깥에서 들어오게 하려면 이 포트만 터널에 연결한다 (start-dalcong-tunnel.ps1).
//
//   자리: crew.config.json 에서 "external": true 인 승무원. 자리마다 토큰이 따로 있고, 자기 자리만 바꿀 수 있다.
//   주소: /api/crew/<id>/health, /api/crew/<id>/status   (달콩은 /api/dalcong/health, /api/dalcong/status 도 된다)
//
//   node dalcong.js --make-token [id]   .env 에 그 자리의 토큰을 만든다 (id 를 빼면 dalcong, 이미 있으면 그대로 둔다)
//   .env: DALCONG_TOKEN(달콩), CREW_TOKEN_<ID 대문자>(그 밖의 자리), DALCONG_PORT(기본 4318)
//         토큰은 32자 이상. 서버를 켤 때 토큰이 하나도 없으면 이 입구를 열지 않는다.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ENV_PATH = path.join(__dirname, '.env');
const ID_RE = /^[a-z][a-z0-9_]{0,31}$/;
const envKey = (id) => (id === 'dalcong' ? 'DALCONG_TOKEN' : 'CREW_TOKEN_' + id.toUpperCase());
const STATES = ['working', 'idle', 'done'];
const MAX_MESSAGE = 200;
const MAX_TASK = 60;

// .env 의 KEY=값 줄을 읽는다. 파일이 바뀌면 다시 읽으므로, 토큰을 새로 만들어도 서버를 다시 켜지 않아도 된다.
let envCache = { mtime: -1, vars: {} };
function readEnv() {
  let mtime = 0;
  try {
    mtime = fs.statSync(ENV_PATH).mtimeMs;
  } catch {
    // 파일이 없으면 빈 값으로 본다.
  }
  if (mtime === envCache.mtime) return envCache.vars;
  const vars = {};
  if (mtime) {
    for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m) vars[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  envCache = { mtime, vars };
  return vars;
}
const envValue = (key) => process.env[key] || readEnv()[key] || '';
const tokenOf = (id) => {
  const t = ID_RE.test(id) ? envValue(envKey(id)) : '';
  return t.length >= 32 ? t : '';
};

function makeToken(id) {
  if (!ID_RE.test(id)) return console.error('자리 id 는 영문 소문자로 시작하고 소문자·숫자·밑줄만 쓸 수 있습니다.');
  const key = envKey(id);
  if (tokenOf(id)) return console.log(`.env 에 ${key} 이(가) 이미 있습니다. 그대로 둡니다.`);
  const token = crypto.randomBytes(32).toString('hex'); // 64자
  let raw = '';
  try {
    raw = fs.readFileSync(ENV_PATH, 'utf8');
  } catch {
    // 파일이 없으면 새로 만든다.
  }
  raw = raw.split(/\r?\n/).filter((l) => !new RegExp(`^\\s*${key}\\s*=`).test(l)).join('\n').replace(/\n+$/, '');
  fs.writeFileSync(ENV_PATH, (raw ? raw + '\n' : '') + `${key}=${token}\n`);
  console.log(`.env 에 ${key} 을(를) 만들었습니다. (값은 .env 파일을 열어 확인하세요)`);
}

function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}

function sameToken(given, token) {
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(token).digest();
  return crypto.timingSafeEqual(a, b);
}

const clean = (s) => String(s).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();

// crew: crew.js (setExternal, getExternal, externalIds 를 쓴다)
function start(crew) {
  const port = Number(envValue('DALCONG_PORT') || 4318);
  const seats = () => crew.externalIds().filter((id) => tokenOf(id));
  if (!seats().length) return null; // 쓰지 않는 사람에게는 포트를 열지 않는다

  // 틀린 토큰이 잇달아 오면 틀린 요청만 잠시 막는다. (맞는 토큰은 막지 않는다. 터널로 오는 요청은 모두 같은 주소로 보여 사람별로 가릴 수 없다)
  let fails = [];
  const tooMany = () => {
    const now = Date.now();
    fails = fails.filter((t) => now - t < 60000);
    return fails.length >= 20;
  };

  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0];
    // 어느 자리의 주소인지 먼저 가린 뒤, 그 자리의 토큰과 맞는지 본다. (남의 토큰으로는 다른 자리를 못 바꾼다)
    const path = /^\/api\/(?:crew\/([a-z][a-z0-9_]{0,31})|(dalcong))\/(health|status)$/.exec(url);
    const id = path ? path[1] || path[2] : null;
    const token = id && crew.externalIds().includes(id) ? tokenOf(id) : '';
    const m = /^Bearer\s+(\S+)\s*$/.exec(req.headers.authorization || '');
    if (!m || !token || !sameToken(m[1], token)) {
      if (tooMany()) return json(res, 429, { ok: false, error: 'too many failed attempts' });
      fails.push(Date.now());
      return json(res, 401, { ok: false, error: 'unauthorized' });
    }
    if (path[3] === 'health') return req.method === 'GET' ? json(res, 200, { ok: true, crew: id }) : json(res, 405, { ok: false, error: 'method not allowed' });
    if (req.method === 'GET') return json(res, 200, { ok: true, crew: id, ...crew.getExternal(id) });
    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method not allowed' });
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 415, { ok: false, error: 'Content-Type: application/json 이 필요합니다.' });
    let data = '';
    let over = false;
    req.setEncoding('utf8'); // 한글이 나뉘어 도착해도 깨지지 않게
    req.on('data', (c) => {
      if (over) return; // 넘친 뒤에는 쌓지 않고 버린다
      data += c;
      if (data.length > 8 * 1024) {
        over = true;
        data = '';
      }
    });
    req.on('end', () => {
      if (over) return json(res, 413, { ok: false, error: '요청이 너무 큽니다.' });
      let body;
      try {
        body = JSON.parse(data);
      } catch {
        return json(res, 400, { ok: false, error: 'JSON 을 읽지 못했습니다.' });
      }
      if (!body || typeof body !== 'object' || !STATES.includes(body.state)) return json(res, 400, { ok: false, error: `state 는 ${STATES.join('|')} 중 하나여야 합니다.` });
      for (const k of ['message', 'task']) if (body[k] != null && typeof body[k] !== 'string') return json(res, 400, { ok: false, error: `${k} 는 글자여야 합니다.` });
      const message = clean(body.message || '');
      const task = clean(body.task || '');
      if (message.length > MAX_MESSAGE) return json(res, 400, { ok: false, error: `message 는 ${MAX_MESSAGE}자까지입니다.` });
      if (task.length > MAX_TASK) return json(res, 400, { ok: false, error: `task 는 ${MAX_TASK}자까지입니다.` });
      const now = crew.setExternal(id, { state: body.state, message, task });
      if (!now) return json(res, 404, { ok: false, error: 'not found' });
      console.log(new Date().toLocaleTimeString('ko-KR'), `바깥 소식 → ${id}: ${body.state}${task ? ' / ' + task : ''}${message ? ' / ' + message.slice(0, 60) : ''}`);
      json(res, 200, { ok: true, crew: id, ...now });
    });
  });
  server.on('error', (e) => console.error(`외부 비서 전용 입구(127.0.0.1:${port})를 열지 못했습니다: ${e.message}`));
  server.listen(port, '127.0.0.1', () => console.log(`외부 비서 전용 입구: http://127.0.0.1:${port} (자리: ${seats().join(', ')} / 토큰 필요, 이 PC 안에서만 받음)`));
  return server;
}

module.exports = { start };

if (require.main === module) {
  const i = process.argv.indexOf('--make-token');
  if (i >= 0) makeToken(process.argv[i + 1] || 'dalcong');
  else console.log('쓰는 법: node dalcong.js --make-token [자리 id]');
}
