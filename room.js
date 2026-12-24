// 단체방: 승무원들이 각자 칸에서 한 말을 시간순으로 한곳에 모은다.
// herdr에는 아무것도 보내지 않는다. server.js가 읽어 온 칸 출력만 받아서 비교한다.
// 서버를 켠 뒤에 새로 나온 말만 모으고, 서버를 끄면 비워진다.

const MAX_MESSAGES = 200;
const MAX_TEXT = 1500; // 긴 말은 끝부분만 남긴다 (전체는 승무원을 골라서 본다)
const READ_LINES = 200; // herdr.js의 readPane이 읽는 줄 수

const messages = [];
let seq = 0;
const panes = new Map(); // 칸 id → { text, done, seen, last }

// 칸 출력을 말풍선으로 나눈다. 입력 표시(❯ › >)로 시작하는 줄은 함장이 한 말로 본다.
// (public/ship.html의 toBubbles와 같은 규칙)
// "Worked for 3s", "Cooked for 1m 57s", "Thought for 5s" 처럼 걸린 시간만 알려 주는 줄은 대화가 아니므로 뺀다.
const TIMING = [
  /^[\s─]*Worked for \d/, // Codex
  /^\s*[✻✽✶✢✳∗*·]\s+\S+ for \d+\s*[smh]/, // Claude Code
  /^\s*[▸▶]\s*Thought for \d/, // Gemini
  /^\s*(▣\s*)?\S+ · .+ · [\d.]+s( ·|\s*$)/, /^\s*[\d.]+ tok\/s\s*$/, // opencode
];
const isTiming = (line) => TIMING.some((re) => re.test(line));

// 터미널 화면 맨 아래의 입력 상자와 상태 줄(모델 이름, 단축키 안내 등)은 대화가 아니므로 잘라 낸다.
function dropFooter(lines) {
  const from = Math.max(0, lines.length - 8);
  for (let i = lines.length - 1; i >= from; i--) {
    // Claude Code · Codex · Gemini: 마지막 입력 표시 줄부터 끝까지가 입력 상자다. (번호 고르기 화면은 남긴다)
    if (/^\s*[❯›>](\s|$)/.test(lines[i]) && !/^\s*[❯›>]\s+\d+[.)]/.test(lines[i])) return lines.slice(0, i);
    // opencode: 굵은 밑줄(╹▀▀▀)로 끝나는 상자와 그 위에 붙은 ┃ 줄들
    if (/^\s*╹▀{6,}/.test(lines[i])) {
      let j = i;
      while (j > 0 && /^\s*┃/.test(lines[j - 1])) j--;
      return lines.slice(0, j);
    }
  }
  return lines;
}

function toBubbles(text) {
  const bubbles = [];
  let cur = null;
  const push = (who, line) => {
    if (!cur || cur.who !== who) { cur = { who, lines: [] }; bubbles.push(cur); }
    cur.lines.push(line);
  };
  let inCaptain = false;
  for (const line of dropFooter(text.replace(/\s+$/, '').split('\n'))) {
    if (/^[\s─━—_=-]{6,}$/.test(line) || /^\s*[❯›>]\s*$/.test(line)) continue;
    if (/^\s*[❯›>]\s+Try "/.test(line)) continue;
    if (isTiming(line)) continue;
    const m = line.match(/^\s*[❯›>]\s+(\S.*)$/);
    if (m) { cur = null; push('captain', m[1]); inCaptain = true; }
    else if (inCaptain && line.trim() === '') { inCaptain = false; cur = null; }
    else if (inCaptain) push('captain', line.trim());
    else push('crew', line);
  }
  return bubbles.map((b) => ({ who: b.who, text: b.lines.join('\n').replace(/^\n+|\s+$/g, '') })).filter((b) => b.text);
}

const key = (who, text) => who + '\u0000' + text.replace(/\s+/g, ' ').trim();

function add(member, paneId, who, text) {
  const t = text.length > MAX_TEXT ? '… ' + text.slice(-MAX_TEXT) : text;
  messages.push({ n: ++seq, at: Date.now(), crew: member.id, crewName: member.name, sprite: member.sprite, paneId, who, text: t });
  if (messages.length > MAX_MESSAGES) messages.shift();
}

// 칸 출력을 한 번 읽을 때마다 부른다. settled: 승무원이 일을 멈춘 상태인가.
// 처음 본 칸은 그때 화면에 있던 말을 모두 '이미 본 것'으로 치고, 그 뒤에 새로 생긴 말만 단체방에 올린다.
// 말이 다 끝난 뒤(멈춘 상태에서 두 번 연속 같은 출력)에만 올려서, 쓰는 도중의 글이 여러 번 올라가지 않게 한다.
function observe(member, paneId, text, settled) {
  const bubbles = toBubbles(text);
  let p = panes.get(paneId);
  if (!p) {
    const lastCrew = [...bubbles].reverse().find((b) => b.who === 'crew');
    panes.set(paneId, { text, done: text, seen: new Set(bubbles.map((b) => key(b.who, b.text))), last: lastCrew ? lastCrew.text : '' });
    return;
  }
  const stable = p.text === text;
  p.text = text;
  if (!settled || !stable || p.done === text) return;
  p.done = text;
  // 화면이 꽉 차 있으면 맨 위 말풍선은 앞이 잘린 것이라 새 말로 보지 않는다.
  const full = text.split('\n').length >= READ_LINES - 5;
  bubbles.forEach((b, i) => {
    const k = key(b.who, b.text);
    if (p.seen.has(k)) return;
    p.seen.add(k);
    let t = b.text;
    if (b.who === 'crew') {
      if (p.last && t.startsWith(p.last)) t = t.slice(p.last.length).trim(); // 이어서 한 말은 늘어난 부분만
      p.last = b.text;
    }
    if (i === 0 && full) return;
    if (t) add(member, paneId, b.who, t);
  });
  if (p.seen.size > 1000) p.seen = new Set(bubbles.map((b) => key(b.who, b.text)));
}

// 이 화면의 입력창으로 보낸 글은 바로 올리고, 나중에 칸 출력에서 다시 보여도 또 올리지 않는다.
function sent(member, paneId, text) {
  const p = panes.get(paneId);
  if (p) p.seen.add(key('captain', text));
  add(member, paneId, 'captain', text);
}

// 닫힌 칸의 기억을 지운다.
function prune(livePaneIds) {
  for (const id of panes.keys()) if (!livePaneIds.has(id)) panes.delete(id);
}

const since = (n) => messages.filter((m) => m.n > n);

module.exports = { observe, sent, prune, since };
