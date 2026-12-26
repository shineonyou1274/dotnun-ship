// 칸 출력을 말풍선으로 나눈다: 누가(함장/승무원) 무슨 말을 했는가.
// 채팅 화면(/api/chat)과 단체방(room.js)이 같은 규칙을 쓰도록 여기 한곳에만 둔다.
// herdr에는 아무것도 보내지 않는다. 이미 읽어 온 글만 다룬다.

// 색 정보가 섞인 글을 줄로 나누고, 줄 첫 칸의 배경색(bg)을 함께 적는다.
// Claude Code는 사용자가 친 글에만 배경색을 깔기 때문에, 이것으로 누가 한 말인지 알 수 있다.
function readLines(raw) {
  let bg = null;
  const lines = [];
  for (const row of String(raw).split('\n')) {
    let text = '';
    let first; // 첫 글자의 배경색
    // CSI(\x1b[…), OSC(\x1b]…), 그 밖의 두 글자 제어열, 글자
    for (const m of row.matchAll(/\x1b\[([0-9;:?<>=]*)[ -/]*([@-~])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b.|([^\x1b]+)/g)) {
      if (m[2] === 'm') bg = background(m[1], bg);
      else if (m[3]) {
        const t = m[3].replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
        if (t && first === undefined) first = bg;
        text += t;
      }
    }
    lines.push({ text: text.replace(/\s+$/, ''), bg: first || null });
  }
  while (lines.length && !lines[lines.length - 1].text) lines.pop();
  return lines;
}
function background(params, now) {
  const p = params.split(';');
  for (let i = 0; i < p.length; i++) {
    const n = Number(p[i].split(':')[0]);
    if (n === 0 || n === 49) now = null;
    else if ((n >= 40 && n <= 47) || (n >= 100 && n <= 107)) now = String(n);
    else if (n === 38 || n === 48) {
      let value = p[i];
      if (!value.includes(':')) {
        const len = p[i + 1] === '2' ? 4 : p[i + 1] === '5' ? 2 : 0;
        value = p.slice(i, i + len + 1).join(';');
        i += len;
      }
      if (n === 48) now = value;
    }
  }
  return now;
}

const RULE = /^\s*[─━—_=╌-]{6,}\s*$/;
// 입력 표시(❯ › >)는 줄 맨 앞에 온다. 승무원의 답은 들여 써서 나오므로, 들여 쓴 '>' 인용문은 함장의 말이 아니다.
const MARK = /^[❯›>](?:\s+(.*))?$/;
const GEMINI_MARK = /^ ?[❯›>](?:\s+(.*))?$/; // Gemini CLI는 한 칸 들여 쓴다
const OPTION = /^\s*[❯›>]?\s*\d+[.)]\s/;

// "Worked for 3s"처럼 걸린 시간만 알려 주는 줄. 도구마다 모양이 달라 그 도구의 칸에서만 뺀다.
const TIMING = {
  codex: [/^[\s─]*Worked for \d+\s*[hms][\dhms\s]*([•·].*)?[\s─]*$/],
  claude: [/^[✻✽✶✢✳∗*·]\s+\S+ for \d+\s*[hms]/],
  agy: [/^[▸▶]\s*Thought for \d/],
  gemini: [/^\s*[▸▶]\s*Thought for \d/],
  opencode: [/^\s*(▣\s*)?\S+ · .+ · [\d.]+s( ·.*)?$/, /^\s*[\d.]+ tok\/s$/],
};

// 터미널 맨 아래의 입력 상자와 상태 줄(모델 이름, 단축키 안내 등)을 잘라 낸다.
// 입력 상자라고 볼 근거가 있을 때만 자른다. 없으면 진짜 대화일 수 있으므로 그대로 둔다.
function dropFooter(lines, mark) {
  const n = lines.length;
  for (let i = n - 1; i >= Math.max(0, n - 30); i--) {
    const t = lines[i].text;
    // opencode: 굵은 밑줄(╹▀▀▀)로 끝나는 상자와 그 위에 붙은 ┃ 줄들
    if (/^\s*╹▀{6,}/.test(t) && i >= n - 8) {
      let j = i;
      while (j > 0 && /^\s*┃/.test(lines[j - 1].text)) j--;
      return lines.slice(0, j);
    }
    if (!mark.test(t)) continue;
    // Claude Code · Antigravity: 위아래가 가로줄인 상자
    if (i > 0 && RULE.test(lines[i - 1].text)) {
      const end = lines.findIndex((l, k) => k > i && RULE.test(l.text));
      if (end > 0 && n - end <= 8) {
        // 상자 바로 위 오른쪽 끝에 붙는 알림("Not logged in" 등)은 앞의 긴 빈칸만 없앤다
        const note = lines[i - 2];
        if (note && /^\s{12,}\S/.test(note.text)) note.text = note.text.trim();
        return lines.slice(0, i - 1);
      }
    }
    // Codex: 가로줄 없이, 아래에 들여 쓴 상태 줄만 몇 줄 있다
    const below = lines.slice(i + 1).filter((l) => l.text);
    if (/^›/.test(t) && n - i <= 8 && below.length && below.every((l) => /^\s{2}/.test(l.text) && !OPTION.test(l.text)) && !lines[i + 1].text)
      return lines.slice(0, i);
    // 아래에 아무것도 없는 빈 입력줄
    if (!below.length && !(t.match(mark)[1] || '').trim()) return lines.slice(0, i);
    break; // 가장 아래의 입력 표시가 입력 상자가 아니면 자르지 않는다
  }
  return lines;
}

// agent: 칸의 에이전트 종류(claude, codex …). 돌려주는 값: [{ who: 'captain' | 'crew', text }]
function toBubbles(raw, agent) {
  const mark = agent === 'gemini' ? GEMINI_MARK : MARK;
  const timing = TIMING[agent] || [];
  const lines = dropFooter(readLines(raw), mark);
  // 사용자가 친 글에 배경색을 까는 도구라면, 배경색이 없는 '>' 줄은 승무원이 쓴 것이다.
  const painted = lines.some((l) => l.bg && mark.test(l.text));
  const bubbles = [];
  let cur = null;
  const push = (who, line, fresh) => {
    if (fresh || !cur || cur.who !== who) { cur = { who, lines: [] }; bubbles.push(cur); }
    cur.lines.push(line);
  };
  let captainBg; // undefined: 함장의 말이 아님, null: 배경색 없는 함장의 말, 그 밖: 그 배경색
  for (let i = 0; i < lines.length; i++) {
    const { text, bg } = lines[i];
    // opencode: 사용자가 보낸 글은 왼쪽에 굵은 세로줄(┃)이 붙은 상자로 나온다 (입력 상자는 위에서 이미 잘라 냈다)
    if (agent === 'opencode' && /^\s*┃/.test(text)) {
      push('captain', text.replace(/^\s*┃\s?\s?/, ''), i === 0 || !/^\s*┃/.test(lines[i - 1].text));
      continue;
    }
    if (captainBg && bg === captainBg && !mark.test(text)) { push('captain', text.trim()); continue; } // 빈 줄이 있어도 배경색이 이어지면 같은 말
    if (RULE.test(text)) { captainBg = undefined; continue; }
    if (timing.some((re) => re.test(text))) {
      // 폭이 좁아 시각이 다음 줄로 넘어간 것까지 뺀다: "✻ Cooked for 1m · done 오후\n  11:24"
      if (agent === 'claude' && lines[i + 1] && /^\s+(오전|오후)?\s*\d{1,2}:\d{2}(\s*[AP]M)?$/i.test(lines[i + 1].text)) i++;
      captainBg = undefined;
      continue;
    }
    const m = text.match(mark);
    if (m) {
      const said = (m[1] || '').trim();
      const next = lines[i + 1];
      const menu = OPTION.test(text) && next && OPTION.test(next.text) && !(bg && next.bg === bg); // "› 1. 예 / 2. 아니요" 고르기 화면
      if (!menu && (bg || !painted)) {
        if (!said || /^Try "/.test(said)) continue; // 빈 입력줄과 거기 뜨는 예시 문구
        push('captain', said, true);
        captainBg = bg;
        continue;
      }
    }
    if (captainBg === null) {
      if (text) { push('captain', text.trim()); continue; }
      captainBg = undefined;
      cur = null;
      continue;
    }
    if (text) captainBg = undefined;
    push('crew', text);
  }
  return bubbles.map((b) => ({ who: b.who, text: b.lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^(\s*\n)+|\s+$/g, '') })).filter((b) => b.text);
}

module.exports = { toBubbles };
