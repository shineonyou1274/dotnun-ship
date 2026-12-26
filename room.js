// 단체방: 승무원들이 각자 칸에서 한 말을 시간순으로 한곳에 모은다.
// herdr에는 아무것도 보내지 않는다. server.js가 읽어 온 칸 출력만 받아서 비교한다.
// 서버를 켠 뒤에 새로 나온 말만 모으고, 서버를 끄면 비워진다.

const { toBubbles } = require('./bubbles');

const MAX_MESSAGES = 200;
const MAX_TEXT = 1500; // 긴 말은 끝부분만 남긴다 (전체는 승무원을 골라서 본다)

const messages = [];
let seq = Date.now(); // 서버를 다시 켜도 번호가 뒤로 가지 않게 한다 (화면은 마지막으로 받은 번호 뒤만 묻는다)
const panes = new Map(); // 칸 id → { text: 직전 출력, done: 마지막으로 처리한 출력, lines: 그때의 줄들 }
const echoes = new Map(); // 칸 id → 이 화면에서 보낸 글. 칸 출력에 나타나면 한 번 건너뛴다

const squash = (s) => s.replace(/\s+/g, '');
// 비교용 열쇠. 고르기 화면에서 화살표만 옮긴 것은 같은 줄로 본다.
const lineKey = (who, line) => who + squash(line).replace(/^[❯›>](?=\d+[.)])/, '');

function add(member, paneId, who, text) {
  const t = text.length > MAX_TEXT ? '… ' + text.slice(-MAX_TEXT) : text;
  messages.push({ n: ++seq, at: Date.now(), crew: member.id, crewName: member.name, sprite: member.sprite, paneId, who, text: t });
  if (messages.length > MAX_MESSAGES) messages.shift();
}

// 말풍선을 줄로 편다 (빈 줄은 비교하지 않는다).
function flatten(bubbles) {
  const out = [];
  bubbles.forEach((b, i) => b.text.split('\n').forEach((line, j) => { if (line.trim()) out.push({ i, j, key: lineKey(b.who, line) }); }));
  return out;
}

// 이전 줄들이 지금 화면의 어디까지인지 찾아, 새 줄이 시작하는 자리(at)와 그 뒤로 짝을 못 찾은 이전 줄들(tail)을 돌려준다.
// 겹치는 곳이 없으면 at은 0, tail은 이전 줄 전부다.
// 앞쪽이 화면 밖으로 밀려나거나 끝쪽(고르기 창 등)이 사라진 것은 괜찮고, 새 줄을 건너뛰어 맞추는 것은 손해로 친다.
function newFrom(before, now) {
  let prev = now.map((_, j) => -(j + 1) * 0.5);
  prev.unshift(0);
  const rows = [prev];
  for (const a of before) {
    const row = [0];
    for (let j = 1; j <= now.length; j++) row[j] = Math.max(prev[j], row[j - 1] - 0.5, a.key === now[j - 1].key ? prev[j - 1] + 1 : -Infinity);
    prev = row;
    rows.push(row);
  }
  let best = 0;
  for (let j = 1; j < prev.length; j++) if (prev[j] > prev[best]) best = j;
  if (prev[best] <= 0) return { at: 0, tail: before };
  return { at: best, tail: before.slice(rows.findIndex((r) => r[best] === prev[best])) };
}

// 칸 출력을 한 번 읽을 때마다 부른다. settled: 승무원이 일을 멈춘 상태인가.
// 처음 본 칸은 그때 화면에 있던 말을 모두 '이미 본 것'으로 치고, 그 뒤에 새로 생긴 말만 단체방에 올린다.
// 말이 다 끝난 뒤(멈춘 상태에서 두 번 연속 같은 출력)에만 올려서, 쓰는 도중의 글이 여러 번 올라가지 않게 한다.
function observe(member, paneId, text, settled) {
  const p = panes.get(paneId);
  if (!p) {
    panes.set(paneId, { text, done: text, lines: flatten(toBubbles(text, member.agent)) });
    return;
  }
  const stable = p.text === text;
  p.text = text;
  if (!settled || !stable || p.done === text) return;
  p.done = text;
  const bubbles = toBubbles(text, member.agent);
  const lines = flatten(bubbles);
  const before = p.lines;
  if (!lines.length) return; // 화면이 잠깐 비었을 때는 기억을 지우지 않는다
  p.lines = lines;
  const { at, tail } = newFrom(before, lines);
  // 창 폭이 바뀌면 줄이 다시 꺾여 새 줄처럼 보인다. 줄바꿈을 무시했을 때 짝을 못 찾은 이전 줄과 같은 글이면 뺀다.
  const bare = (l) => l.key.replace(/^(captain|crew)/, '');
  const old = tail.map(bare).join('');
  let from = at;
  for (let joined = ''; from < lines.length; from++) {
    joined += bare(lines[from]);
    if (!old.includes(joined)) break;
  }
  const fresh = lines.slice(from);
  const parts = new Map(); // 말풍선 번호 → 새 줄이 시작하는 줄 번호
  for (const l of fresh) if (!parts.has(l.i)) parts.set(l.i, l.j);
  const waiting = echoes.get(paneId) || [];
  for (const [i, j] of parts) {
    const b = bubbles[i];
    const t = b.text.split('\n').slice(j).join('\n').trim();
    if (b.who === 'captain') {
      const k = squash(b.text);
      const e = waiting.findIndex((x) => x === k || x.startsWith(k));
      if (e >= 0) { waiting.splice(e, 1); continue; }
    }
    if (t) add(member, paneId, b.who, t);
  }
}

// 이 화면의 입력창으로 보낸 글은 바로 올리고, 나중에 칸 출력에서 다시 보여도 또 올리지 않는다.
function echo(paneId, text) {
  const list = echoes.get(paneId) || [];
  list.push(squash(text));
  if (list.length > 20) list.shift();
  echoes.set(paneId, list);
}
function sent(member, paneId, text) {
  echo(paneId, text);
  add(member, paneId, 'captain', text);
}
// 여러 승무원에게 한꺼번에 보낸 글은 한 번만 올린다.
function sentAll(members, text) {
  add({ id: null, name: members.map((m) => m.name).join(', '), sprite: null }, null, 'captain', text);
}

// 닫힌 칸의 기억을 지운다.
function prune(livePaneIds) {
  for (const id of panes.keys()) if (!livePaneIds.has(id)) panes.delete(id);
  for (const id of echoes.keys()) if (!livePaneIds.has(id)) echoes.delete(id);
}

const since = (n) => messages.filter((m) => m.n > n);

module.exports = { observe, echo, sent, sentAll, prune, since };
