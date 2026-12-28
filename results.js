// 결과물: 승무원이 일을 시작할 때와 끝냈을 때의 작업 폴더를 견주어, 새로 생기거나 바뀐 파일을 찾는다.
// 폴더를 읽기만 한다. herdr와 git에는 아무것도 하지 않는다(git 저장소가 아니어도 된다).
// 화면은 번호로만 파일을 달라고 할 수 있어서, 목록에 없는 파일은 볼 수 없다.

const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');

const MAX_FILES = 8000; // 이보다 큰 폴더는 견주지 않는다
const MAX_MS = 5000;
const MAX_TEXT = 200 * 1024; // 이보다 큰 글은 줄 수를 세거나 미리 보지 않는다
const MAX_KEEP = 24 * 1024 * 1024; // 폴더 하나에서 기억해 둘 글의 양
const MAX_LIST = 60;
const SKIP_DIR = /^(\..*|node_modules|__pycache__|venv|env|target|vendor|coverage|AppData)$/i;
const IMAGE = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.svg': 'image/svg+xml' };
// 이름만 봐도 비밀이 들었을 것 같은 파일: 내용을 읽지도 않는다.
const SECRET_NAME = /^\.env(\..+)?$|\.env$|\.(pem|key|p12|pfx|jks|keystore|kdbx|ppk|asc|ovpn)$|^id_(rsa|dsa|ecdsa|ed25519)|^\.(npmrc|netrc|pgpass|htpasswd|git-credentials)$|(^|[._-])(secrets?|credentials?|passwords?|passwd|tokens?|apikeys?|api[_-]keys?|service[_-]?account)([._-]|$)|비밀번호|비번|암호|토큰|인증키/i;
const SECRET_TEXT = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(gh[pousr]_\w{20,}|github_pat_\w{20,}|sk-[\w-]{20,}|sk_live_\w{10,}|xox[abprs]-[\w-]{10,}|AKIA[A-Z0-9]{16}|AIza[\w-]{30,}|glpat-[\w-]{15,})/;
const SECRET_OK = /\.(example|sample|template)$/i;
const secretName = (rel) => rel.split('/').some((p) => SECRET_NAME.test(p)) && !SECRET_OK.test(rel);

const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const tooWide = (dir) => same(dir, path.parse(path.resolve(dir)).root) || same(dir, os.homedir()) || same(dir, path.dirname(os.homedir()));

const memory = new Map(); // 폴더 → 지난번에 읽은 Map(상대 경로 → { size, mtime, text, secret })
// 폴더를 훑는다. 지난번과 크기·시각이 같은 파일은 다시 읽지 않는다. 너무 크면 null.
async function scan(root) {
  if (!root || tooWide(root)) return null;
  const old = memory.get(root) || new Map();
  const now = new Map();
  const until = Date.now() + MAX_MS;
  let kept = 0;
  const dirs = [''];
  while (dirs.length) {
    const rel = dirs.pop();
    let entries;
    try { entries = await fsp.readdir(path.join(root, rel), { withFileTypes: true }); } catch (e) { if (!rel) return null; continue; }
    for (const e of entries) {
      const name = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP_DIR.test(e.name)) dirs.push(name); continue; }
      if (!e.isFile()) continue; // 바로 가기(링크)는 따라가지 않는다
      if (now.size >= MAX_FILES || Date.now() > until) return null;
      const full = path.join(root, name);
      let st;
      try { st = await fsp.stat(full); } catch { continue; }
      const was = old.get(name);
      if (was && was.size === st.size && was.mtime === st.mtimeMs) { now.set(name, was); kept += was.text ? was.size : 0; continue; }
      const f = { size: st.size, mtime: st.mtimeMs, text: null, secret: secretName(name) };
      if (!f.secret && st.size <= MAX_TEXT && kept + st.size <= MAX_KEEP && !(IMAGE[path.extname(name).toLowerCase()] && !/\.svg$/i.test(name))) {
        try {
          const buf = await fsp.readFile(full);
          if (!buf.subarray(0, 4096).includes(0)) {
            const text = buf.toString('utf8');
            if (SECRET_TEXT.test(text)) f.secret = true;
            else { f.text = text; kept += st.size; }
          }
        } catch { /* 쓰는 중인 파일은 크기만 안다 */ }
      }
      now.set(name, f);
    }
  }
  memory.set(root, now);
  return now;
}

// ---------- 줄 비교 ----------
const linesOf = (t) => { const l = t.replace(/\r\n?/g, '\n').split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };
// 돌려주는 값: [{ t: ' ' | '+' | '-', s: 줄 }]
function lineDiff(a, b) {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const x = a.slice(head, a.length - tail), y = b.slice(head, b.length - tail);
  const out = a.slice(0, head).map((s) => ({ t: ' ', s }));
  if (x.length * y.length > 4e6) { // 너무 많이 바뀌었으면 통째로 바뀐 것으로 본다
    x.forEach((s) => out.push({ t: '-', s }));
    y.forEach((s) => out.push({ t: '+', s }));
  } else {
    const w = y.length + 1;
    const len = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) len[i * w + j] = x[i] === y[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { out.push({ t: ' ', s: x[i] }); i++; j++; }
      else if (j >= y.length || (i < x.length && len[(i + 1) * w + j] >= len[i * w + j + 1])) out.push({ t: '-', s: x[i++] });
      else out.push({ t: '+', s: y[j++] });
    }
  }
  return out.concat(a.slice(a.length - tail).map((s) => ({ t: ' ', s })));
}
// 바뀐 곳과 앞뒤 세 줄만 남긴다.
function hunks(diff) {
  const near = new Uint8Array(diff.length);
  diff.forEach((d, i) => { if (d.t !== ' ') for (let k = Math.max(0, i - 3); k <= Math.min(diff.length - 1, i + 3); k++) near[k] = 1; });
  const out = [];
  let a = 0, b = 0;
  diff.forEach((d, i) => {
    if (d.t !== '+') a++;
    if (d.t !== '-') b++;
    if (!near[i]) return;
    if (i && !near[i - 1]) out.push({ t: '@', s: '' });
    out.push({ t: d.t, s: d.s, n: d.t === '-' ? a : b });
  });
  return out;
}

const viewOf = (name, f) => {
  if (!f || f.secret) return 'none';
  const ext = path.extname(name).toLowerCase();
  if (IMAGE[ext]) return 'image';
  if (f.text == null) return 'none';
  return ext === '.md' || ext === '.markdown' ? 'md' : ext === '.html' || ext === '.htm' ? 'html' : 'text';
};

let seq = Date.now();
function compare(root, before, after, info) {
  const files = [];
  for (const [name, f] of after) {
    const was = before.get(name);
    if (was && (was === f || (was.text != null && was.text === f.text) || (was.size === f.size && was.mtime === f.mtime))) continue;
    files.push({ path: name, kind: was ? 'edit' : 'new', size: f.size, was, now: f });
  }
  for (const [name, was] of before) if (!after.has(name)) files.push({ path: name, kind: 'gone', size: 0, was, now: null });
  if (!files.length) return null;
  files.sort((a, b) => (a.kind === 'gone') - (b.kind === 'gone') || a.path.localeCompare(b.path));
  const more = Math.max(0, files.length - MAX_LIST);
  for (const f of files.splice(MAX_LIST)) { f.was = null; }
  for (const f of files) {
    f.secret = !!((f.was && f.was.secret) || (f.now && f.now.secret));
    f.view = f.secret ? 'none' : viewOf(f.path, f.now);
    const old = f.kind === 'new' ? '' : f.was.text;
    const now = f.kind === 'gone' ? '' : f.now.text;
    if (!f.secret && old != null && now != null) {
      f.diff = lineDiff(linesOf(old), linesOf(now));
      f.add = f.diff.filter((d) => d.t === '+').length;
      f.del = f.diff.filter((d) => d.t === '-').length;
      f.diff = hunks(f.diff);
    }
    f.text = f.secret ? null : now;
    delete f.was;
    delete f.now;
  }
  return { id: String(++seq), root, at: Date.now(), files, more, ...info };
}

// ---------- 승무원마다 지켜보기 ----------
const jobs = new Map(); // 칸 id → { cwd, status, base(약속), late, shared }
const done = new Map(); // 칸 id → 마지막 결과
let line = Promise.resolve(); // 폴더 읽기는 한 번에 하나씩
const inLine = (fn) => (line = line.then(fn, fn).catch((e) => { console.error(`결과물을 살피지 못했습니다: ${e.message}`); return null; }));

function observe(crew, changed) {
  const live = new Set();
  const busy = (c) => c.status === 'working' || c.status === 'blocked';
  for (const c of crew) {
    if (!c.paneId || !c.cwd || !c.agent) continue;
    live.add(c.paneId);
    let j = jobs.get(c.paneId);
    if (!j || !same(j.cwd, c.cwd)) {
      // 처음 본 칸: 미리 한 번 읽어 둔다. 이미 일하는 중이었다면 앞부분은 알 수 없다.
      j = { cwd: c.cwd, on: busy(c), late: busy(c), shared: false, base: inLine(() => scan(c.cwd)) };
      jobs.set(c.paneId, j);
      continue;
    }
    if (j.on) j.shared = j.shared || crew.some((x) => x !== c && x.paneId && x.cwd && busy(x) && same(x.cwd, c.cwd));
    if (!j.on && c.status === 'working') Object.assign(j, { on: true, late: false, shared: false, base: inLine(() => scan(c.cwd)) });
    else if (j.on && (c.status === 'idle' || c.status === 'done')) {
      j.on = false;
      const { base, late, shared, cwd } = j;
      inLine(async () => {
        const before = await base;
        const after = before && (await scan(cwd));
        if (!before || !after) return;
        const r = compare(cwd, before, after, { late, shared });
        if (r) { done.set(c.paneId, r); if (changed) changed(); }
      });
    }
  }
  for (const id of jobs.keys()) if (!live.has(id)) { jobs.delete(id); done.delete(id); }
  const roots = new Set([...jobs.values()].map((j) => j.cwd));
  for (const r of memory.keys()) if (!roots.has(r)) memory.delete(r);
}

function summary(paneId) {
  const r = done.get(paneId);
  if (!r) return null;
  return { id: r.id, at: r.at, late: r.late, shared: r.shared, more: r.more,
    files: r.files.map((f) => ({ path: f.path, kind: f.kind, size: f.size, view: f.view, secret: f.secret, add: f.add ?? null, del: f.del ?? null })) };
}
function fileOf(id, i) {
  for (const r of done.values()) if (r.id === id && r.files[i] && !r.files[i].secret) return { r, f: r.files[i] };
  return null;
}
// 미리 보기에 쓸 글과 바뀐 줄
function preview(id, i) {
  const hit = fileOf(id, i);
  if (!hit) return null;
  const { f } = hit;
  return { path: f.path, kind: f.kind, size: f.size, view: f.view, text: f.text, diff: (f.diff || []).slice(0, 4000), add: f.add ?? null, del: f.del ?? null };
}
// 그림 파일은 그대로 내보낸다. 그 사이 링크로 바뀌었거나 폴더 밖을 가리키면 내보내지 않는다.
async function image(id, i) {
  const hit = fileOf(id, i);
  if (!hit || hit.f.view !== 'image') return null;
  if (hit.f.data) return hit.f.data;
  const root = await fsp.realpath(hit.r.root);
  const full = await fsp.realpath(path.join(root, hit.f.path));
  if (!full.startsWith(root + path.sep) || (await fsp.stat(full)).size > 20 * 1024 * 1024) return null;
  return { type: IMAGE[path.extname(full).toLowerCase()], body: await fsp.readFile(full) };
}
const put = (paneId, result) => done.set(paneId, result); // 시연용

module.exports = { observe, summary, preview, image, compare, scan, put };
