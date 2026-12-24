// 외부 AI 비서(달콩) 전용 입구.
// 우주선 화면 서버(4317)와 따로, 이 PC 안(127.0.0.1)에서만 듣는 작은 서버를 하나 더 연다.
// 여기에는 /api/dalcong/* 세 가지만 있고, 터미널을 읽거나 글을 보내는 길은 아예 없다.
// 바깥에서 들어오게 하려면 이 포트만 터널에 연결한다 (start-dalcong-tunnel.ps1).
//
//   node dalcong.js --make-token   .env 에 DALCONG_TOKEN 을 만든다 (이미 있으면 그대로 둔다)
//   환경 변수(.env): DALCONG_TOKEN(32자 이상, 없으면 이 서버를 열지 않는다), DALCONG_PORT(기본 4318)

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ENV_PATH = path.join(__dirname, '.env');
const CREW_ID = 'dalcong';
const STATES = ['working', 'idle', 'done'];
const MAX_MESSAGE = 200;
const MAX_TASK = 60;

// .env 의 KEY=값 줄을 읽어 환경 변수로 올린다. 이미 있는 환경 변수는 건드리지 않는다.
function loadEnv() {
  let raw;
  try {
    raw = fs.readFileSync(ENV_PATH, 'utf8');
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

function makeToken() {
  loadEnv();
  if ((process.env.DALCONG_TOKEN || '').length >= 32) {
    console.log('.env 에 DALCONG_TOKEN 이 이미 있습니다. 그대로 둡니다.');
    return;
  }
  const token = crypto.randomBytes(32).toString('hex'); // 64자
  let raw = '';
  try {
    raw = fs.readFileSync(ENV_PATH, 'utf8');
  } catch {
    // 파일이 없으면 새로 만든다.
  }
  raw = raw.split(/\r?\n/).filter((l) => !/^\s*DALCONG_TOKEN\s*=/.test(l)).join('\n').replace(/\n+$/, '');
  fs.writeFileSync(ENV_PATH, (raw ? raw + '\n' : '') + `DALCONG_TOKEN=${token}\n`);
  console.log('.env 에 DALCONG_TOKEN 을 만들었습니다. (값은 .env 파일을 열어 확인하세요)');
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

// crew: crew.js (setExternal, getExternal 을 쓴다)
function start(crew) {
  loadEnv();
  const token = process.env.DALCONG_TOKEN || '';
  const port = Number(process.env.DALCONG_PORT || 4318);
  if (!token) return null; // 쓰지 않는 사람에게는 포트를 열지 않는다
  if (token.length < 32) {
    console.error('DALCONG_TOKEN 이 32자보다 짧아 달콩 전용 입구를 열지 않았습니다.');
    return null;
  }

  // 틀린 토큰이 잇달아 오면 잠시 모두 막는다.
  let fails = [];
  const tooMany = () => {
    const now = Date.now();
    fails = fails.filter((t) => now - t < 60000);
    return fails.length >= 20;
  };

  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0];
    if (tooMany()) return json(res, 429, { ok: false, error: 'too many failed attempts' });
    const m = /^Bearer\s+(\S+)\s*$/.exec(req.headers.authorization || '');
    if (!m || !sameToken(m[1], token)) {
      fails.push(Date.now());
      return json(res, 401, { ok: false, error: 'unauthorized' });
    }
    if (url === '/api/dalcong/health' && req.method === 'GET') return json(res, 200, { ok: true, crew: CREW_ID });
    if (url !== '/api/dalcong/status') return json(res, 404, { ok: false, error: 'not found' });
    if (req.method === 'GET') {
      const now = crew.getExternal(CREW_ID);
      if (!now) return json(res, 404, { ok: false, error: 'crew.config.json 에 external 승무원 dalcong 이 없습니다.' });
      return json(res, 200, { ok: true, crew: CREW_ID, ...now });
    }
    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method not allowed' });
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 415, { ok: false, error: 'Content-Type: application/json 이 필요합니다.' });
    let data = '';
    let over = false;
    req.on('data', (c) => {
      data += c;
      if (data.length > 8 * 1024) over = true;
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
      const now = crew.setExternal(CREW_ID, { state: body.state, message, task });
      if (!now) return json(res, 404, { ok: false, error: 'crew.config.json 에 external 승무원 dalcong 이 없습니다.' });
      console.log(new Date().toLocaleTimeString('ko-KR'), `달콩 → ${body.state}${task ? ' / ' + task : ''}${message ? ' / ' + message.slice(0, 60) : ''}`);
      json(res, 200, { ok: true, crew: CREW_ID, ...now });
    });
  });
  server.on('error', (e) => console.error(`달콩 전용 입구(127.0.0.1:${port})를 열지 못했습니다: ${e.message}`));
  server.listen(port, '127.0.0.1', () => console.log(`달콩 전용 입구: http://127.0.0.1:${port}/api/dalcong/ (토큰 필요, 이 PC 안에서만 받음)`));
  return server;
}

module.exports = { start, loadEnv };

if (require.main === module) {
  if (process.argv.includes('--make-token')) makeToken();
  else console.log('쓰는 법: node dalcong.js --make-token');
}
