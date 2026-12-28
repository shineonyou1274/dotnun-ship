// '한 번 멈춤'에서 물어볼 작업인지 가린다: 밖으로 나가거나 되돌리기 어려운 명령.
// 명령을 실행하지 않고 글자만 보고 판단한다. 실수를 막는 장치이지 보안 장치는 아니다
// (스크립트 파일 안에 든 명령이나, 일부러 숨긴 명령은 알아보지 못한다).

// 다시 만들 수 있는 폴더는 지워도 묻지 않는다.
const REBUILDABLE = /^(\.[\\/])?(node_modules|dist|build|out|coverage|\.next|\.cache|__pycache__|\.pytest_cache|\.turbo)[\\/]?$/i;
const LOCAL_URL = /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/i;
// 이 앞말은 떼고 진짜 명령을 본다.
const WRAPPERS = new Set(['sudo', 'time', 'nohup', 'env', 'command', 'exec', 'npx', 'pnpx', 'bunx', 'then', 'do', 'else', 'if', 'while', '!', '{', '(', 'xargs', '&']);
const SHELLS = /^(bash|sh|zsh|dash|powershell|pwsh|cmd|eval|iex|invoke-expression)$/;

// 명령 글을 [ [단어, …], … ]로 나눈다. 따옴표 안의 ; && 등은 나누지 않는다.
// powershell이면 \ 를 글자로 본다 (C:\폴더).
function split(text, powershell) {
  const out = [];
  let words = [], word = '', open = false, quote = '';
  const inner = []; // $( … ), ` … ` 안의 명령
  const endWord = () => { if (open) words.push(word); word = ''; open = false; };
  const endCommand = () => { endWord(); if (words.length) out.push(words); words = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote !== "'" && ch === '$' && text[i + 1] === '(') {
      let depth = 1, j = i + 2;
      while (j < text.length && depth) { if (text[j] === '(') depth++; else if (text[j] === ')') depth--; j++; }
      inner.push(text.slice(i + 2, j - 1));
      word += '$(…)'; open = true; i = j - 1;
      continue;
    }
    if (!powershell && quote !== "'" && ch === '`') {
      const j = text.indexOf('`', i + 1);
      if (j > 0) { inner.push(text.slice(i + 1, j)); word += '$(…)'; open = true; i = j; continue; }
    }
    if (quote) {
      if (ch === quote) quote = '';
      else if (!powershell && quote === '"' && ch === '\\' && /["\\$`]/.test(text[i + 1] || '')) word += text[++i];
      else word += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; open = true; continue; }
    if ((powershell ? ch === '`' : ch === '\\') && i + 1 < text.length) {
      const next = text[++i];
      if (next === '\r' && text[i + 1] === '\n') i++;
      else if (next !== '\n') { word += next; open = true; }
      continue;
    }
    if (ch === '#' && !open) { while (i + 1 < text.length && text[i + 1] !== '\n') i++; continue; }
    if (ch === '&' && (text[i - 1] === '>' || text[i + 1] === '>')) { word += ch; open = true; continue; } // 2>&1, &>파일
    if (/[;&|\n]/.test(ch)) { endCommand(); if (ch === '|') out.push('|'); continue; }
    if ((ch === '(' || ch === ')' || ch === '{' || ch === '}') && !open) { endCommand(); continue; }
    if (ch === ')' ) { endCommand(); continue; }
    if (/\s/.test(ch)) { endWord(); continue; }
    word += ch; open = true;
  }
  endCommand();
  return { commands: out, inner };
}

// 여러 줄 글(<<EOF … EOF)은 명령이 아니므로 뺀다. 셸에 바로 먹이는 것은 안의 명령까지 본다.
function dropHeredocs(text) {
  const fed = [];
  const out = text.replace(/^([^\n]*)<<-?\s*(['"]?)([A-Za-z_]\w*)\2([^\n]*)\n([\s\S]*?)\n[ \t]*\3[ \t]*(?=\n|$)/gm, (_m, head, _q, _tag, tail, body) => {
    if (/(^|[;&|]\s*)(bash|sh|zsh)\b[^;&|]*$/.test(head) || /\|\s*(bash|sh|zsh)\b/.test(tail)) fed.push(body);
    return head + tail;
  });
  return { text: out, fed };
}

const flagged = (args, ...names) => args.some((a) => names.some((n) => a.toLowerCase() === n || a.toLowerCase().startsWith(n + '=')));
const shortFlag = (args, letter) => args.some((a) => new RegExp(`^-[a-zA-Z]*${letter}[a-zA-Z]*$`).test(a) && !a.startsWith('--'));
const plain = (args) => args.filter((a) => !a.startsWith('-') && !/^\d*>/.test(a));
const baseName = (w) => w.replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();

const hit = (kind, title, target, why, extra) => ({ kind, title, target, why, ...extra });
const WHY = {
  push: '내 PC 밖 저장소에 올라갑니다.',
  force: '저장소의 기록을 덮어써서 되돌리기 어렵습니다.',
  deploy: '다른 사람이 볼 수 있는 곳에 반영됩니다.',
  message: '다른 사람이나 바깥 서비스로 나갑니다.',
  remove: '파일이 한꺼번에 지워지고 휴지통에 남지 않습니다.',
};

function git(args, at) {
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-C') { at = { dir: args[i + 1] }; i += 2; } else if (args[i] === '-c') i += 2; else i++;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  if (sub === 'push') {
    if (flagged(rest, '--dry-run') || shortFlag(rest, 'n')) return null;
    // 값이 따로 붙는 옵션을 빼고 남는 것이 저장소와 브랜치다.
    const where = [];
    for (let k = 0; k < rest.length; k++) {
      if (['-o', '--push-option', '--receive-pack', '--exec', '--repo'].includes(rest[k])) { k++; continue; }
      if (!rest[k].startsWith('-') && !/^\d*>/.test(rest[k])) where.push(rest[k]);
    }
    const force = flagged(rest, '--force', '--force-with-lease', '--force-if-includes', '--mirror', '--delete', '--prune') || shortFlag(rest, 'f') || shortFlag(rest, 'd') || where.slice(1).some((r) => /^[+:]/.test(r));
    return hit('push', force ? '강제로 올리기 (강제 push)' : '저장소에 올리기 (git push)', '', force ? WHY.force : WHY.push, { force, git: { remote: where[0] || '', refs: where.slice(1), all: flagged(rest, '--all', '--mirror', '--tags'), ...at } });
  }
  if (sub === 'clean' && (shortFlag(rest, 'f') || flagged(rest, '--force')) && !shortFlag(rest, 'n')) return hit('remove', '저장하지 않은 새 파일 모두 지우기 (git clean)', plain(rest).join(', ') || '작업 폴더 전체', WHY.remove);
  if (sub === 'reset' && flagged(rest, '--hard')) return hit('remove', '고친 내용 모두 버리기 (git reset --hard)', plain(rest).join(', ') || '작업 폴더 전체', '저장하지 않은 수정이 사라집니다.');
  return null;
}

function http(name, args) {
  const isPs = /^(irm|iwr|invoke-restmethod|invoke-webrequest)$/.test(name);
  const urls = args.filter((a) => /^(https?:\/\/|localhost|127\.0\.0\.1)/i.test(a) || /^[\w-]+(\.[\w-]+)+(\/|$)/.test(a) && /[/]/.test(a));
  let sends = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const low = a.toLowerCase();
    if (isPs) {
      if (/^-method$/.test(low) && !/^(get|head|options)$/i.test(args[i + 1] || '')) sends = true;
      if (/^-(body|infile|form)$/.test(low)) sends = true;
    } else if (name === 'curl') {
      if (a === '-X' || a === '--request') { if (!/^(get|head|options)$/i.test(args[i + 1] || '')) sends = true; }
      else if (/^-X./.test(a) && !/^-X(get|head|options)$/i.test(a)) sends = true;
      else if (/^(-d|--data.*|-F|--form.*|-T|--upload-file|--json)$/.test(a) || /^-[dFT]./.test(a) || /^--(data|form|json)[\w-]*=/.test(a)) sends = !flagged(args, '-g', '--get') && !args.includes('-G');
    } else if (/^--(post-data|post-file|method=(post|put|delete|patch)|body-data|body-file)/i.test(a)) sends = true;
  }
  if (!sends || (urls.length && urls.every((u) => LOCAL_URL.test(u)))) return null;
  // 주소의 ? 뒤에는 비밀값이 붙기도 해서 떼고 보여 준다.
  return hit('message', '바깥으로 내용 보내기', urls.map((u) => u.replace(/[?#].*$/, '').replace(/\/\/[^/@]*@/, '//')).join(', ') || '주소를 읽지 못했습니다', WHY.message);
}

const DEPLOYS = [
  [/^vercel$/, (a) => !a.length || a[0].startsWith('-') || /^(deploy|promote|rollback)$/.test(a[0])],
  [/^(netlify|ntl|firebase|wrangler|fly|flyctl|railway|surge|gh-pages|serverless|sls|cdk|amplify)$/, (a, n) => /^(surge|gh-pages)$/.test(n) || a.some((x) => /^(deploy|publish|up|release)$/.test(x))],
  [/^(npm|pnpm|yarn|bun|cargo|poetry|twine|gem)$/, (a) => /^(publish|upload|push)$/.test(a[0] || '') || (a[0] === 'run' && /deploy|publish|release/i.test(a[1] || '')) || /^deploy$/.test(a[0] || '')],
  [/^(docker|podman)$/, (a) => a[0] === 'push' || (a[0] === 'image' && a[1] === 'push')],
  [/^(terraform|tofu|pulumi)$/, (a) => /^(apply|destroy|up)$/.test(a[0] || '')],
  [/^(kubectl|helm)$/, (a) => /^(apply|delete|create|replace|patch|scale|rollout|install|upgrade|uninstall)$/.test(a[0] || '')],
  [/^(gcloud|az|aws|eb|heroku)$/, (a) => a.some((x) => /^(deploy|delete|destroy|sync|cp|rm|up)$/.test(x))],
  [/^supabase$/, (a) => (a[0] === 'db' && /^(push|reset)$/.test(a[1] || '')) || (a[0] === 'functions' && /^(deploy|delete)$/.test(a[1] || ''))],
  [/^clasp$/, (a) => /^(push|deploy|redeploy|create-deployment|update-deployment)$/.test(a[0] || '')],
  [/^(rsync|scp|sftp)$/, (a) => a.some((x) => /^[^\\/]{2,}:/.test(x))],
];

function gh(args) {
  const [a, b] = args;
  const target = () => { const i = args.findIndex((x) => x === '-R' || x === '--repo'); return i >= 0 ? args[i + 1] : plain(args.slice(2)).slice(0, 2).join(' ') || '이 폴더의 저장소'; };
  if (a === 'api') {
    const method = args[args.findIndex((x) => x === '-X' || x === '--method') + 1];
    const m = args.some((x) => x === '-X' || x === '--method') ? method : args.some((x) => /^(-f|-F|--field|--raw-field|--input)$/.test(x)) ? 'POST' : 'GET';
    return /^(get|head)$/i.test(m || 'GET') ? null : hit('message', `깃허브에 요청 보내기 (${m})`, plain(args.slice(1)).find((x) => /\//.test(x)) || '', WHY.message);
  }
  if (/^(repo|release|secret|variable|workflow|run|gist|ssh-key|gpg-key)$/.test(a || '') && /^(create|delete|edit|rename|archive|set|remove|run|rerun|upload|sync|fork)$/.test(b || '')) return hit('deploy', `깃허브에서 바꾸기 (${a} ${b})`, target(), WHY.deploy);
  if (/^(pr|issue|label|discussion)$/.test(a || '') && /^(create|new|comment|merge|close|reopen|edit|review|delete|ready|lock|transfer)$/.test(b || '')) return hit('message', `깃허브에 글 남기기 (${a} ${b})`, target(), WHY.message);
  return null;
}

function removal(name, args, powershell) {
  let recursive = false;
  if (name === 'rm') recursive = shortFlag(args, '[rR]') || flagged(args, '--recursive') || args.some((a) => /^-rec/i.test(a));
  else if (/^(remove-item|ri|rmdir|rd|del|erase)$/.test(name)) recursive = args.some((a) => /^(-r(ec.*)?|\/s)$/i.test(a)) || (powershell && args.some((a) => /^-r/i.test(a)));
  const paths = args.filter((a) => !/^-/.test(a) && !/^\/[a-z]$/i.test(a) && !/^\d*>/.test(a) && !/^(silentlycontinue|stop|ignore)$/i.test(a));
  const wide = paths.some((p) => /[*?]/.test(p)) || paths.length >= 10;
  if (!recursive && !wide) return null;
  if (paths.length && paths.every((p) => REBUILDABLE.test(p))) return null;
  return hit('remove', '파일 한꺼번에 지우기', paths.join(', ') || '대상을 읽지 못했습니다', WHY.remove);
}

// 명령 하나(단어 목록)를 본다.
function judge(words, state, depth) {
  let w = words.slice();
  while (w.length && (WRAPPERS.has(w[0].toLowerCase()) || /^[A-Za-z_]\w*=/.test(w[0]) || (w.dropped && w[0].startsWith('-')))) { w = Object.assign(w.slice(1), { dropped: true }); }
  if (!w.length) return [];
  const name = baseName(w[0]);
  const args = w.slice(1);
  if (/^(cd|pushd|set-location|sl)$/.test(name)) {
    const to = plain(args)[0];
    if (to) state.dir = state.dir && !/^([A-Za-z]:|[\\/~])/.test(to) ? state.dir + '/' + to : to;
    return [];
  }
  if (SHELLS.test(name)) {
    if (/^(eval|iex|invoke-expression)$/.test(name)) return scan(args.join(' '), state.powershell, depth + 1, state);
    const i = args.findIndex((a) => /^(-[a-z]*c|-command|\/c|\/k)$/i.test(a));
    if (i < 0) return [];
    const ps = /^(powershell|pwsh)$/.test(name);
    return scan(ps || name === 'cmd' ? args.slice(i + 1).join(' ') : args[i + 1] || '', ps || name === 'cmd', depth + 1, state);
  }
  let found = null;
  if (name === 'git') found = git(args, state.dir ? { dir: state.dir } : {});
  else if (name === 'gh') found = gh(args);
  else if (/^(curl|wget|irm|iwr|invoke-restmethod|invoke-webrequest)$/.test(name)) found = http(name, args);
  else if (/^(rm|remove-item|ri|rmdir|rd|del|erase)$/.test(name)) found = removal(name, args, state.powershell);
  else if (/^(rimraf|shred)$/.test(name)) found = plain(args).every((p) => REBUILDABLE.test(p)) ? null : hit('remove', '파일 한꺼번에 지우기', plain(args).join(', '), WHY.remove);
  else if (name === 'find' && (args.includes('-delete') || args.some((a, i) => a === '-exec' && /^(rm|shred)$/.test(baseName(args[i + 1] || ''))))) found = hit('remove', '찾은 파일 모두 지우기 (find)', args[0] || '', WHY.remove);
  else if (/^(send-mailmessage|sendmail|mail|mailx|mutt|msmtp|swaks)$/.test(name)) found = hit('message', '메일 보내기', plain(args).join(' '), WHY.message);
  else for (const [re, test] of DEPLOYS) if (re.test(name) && test(args, name)) { found = hit('deploy', '배포하거나 바깥에 올리기', [name, ...plain(args)].join(' '), WHY.deploy); break; }
  return found ? [found] : [];
}

function scan(text, powershell, depth, state) {
  if (depth > 4) return [];
  const st = state || { dir: '', powershell };
  const before = st.powershell;
  st.powershell = powershell;
  const doc = powershell ? { text, fed: [] } : dropHeredocs(text);
  const { commands, inner } = split(doc.text, powershell);
  const found = [];
  let piped = false;
  for (const c of commands) {
    if (c === '|') { piped = true; continue; }
    // "목록 | Remove-Item", "목록 | xargs rm": 무엇을 얼마나 지울지 명령만 봐서는 알 수 없으니 묻는다.
    const real = c.find((x) => !WRAPPERS.has(x.toLowerCase()) && !x.startsWith('-'));
    const got = judge(c, st, depth);
    if (!got.length && piped && real && /^(rm|remove-item|ri|del|erase)$/.test(baseName(real))) got.push(hit('remove', '파일 한꺼번에 지우기', '앞 명령이 찾은 파일 전부', WHY.remove));
    found.push(...got);
    piped = false;
  }
  for (const t of [...inner, ...doc.fed]) found.push(...scan(t, powershell, depth + 1, { ...st }));
  st.powershell = before;
  return found;
}

// 외부 도구(MCP): 이름에 보내기·올리기·지우기가 들어가면 묻는다. 예: mcp__slack__send_message
const TOOL_WORDS = [
  [/(^|_)(delete|remove|destroy|drop|trash|purge)(_|$)/, 'remove', '바깥 서비스에서 지우기', '되돌리지 못할 수 있습니다.'],
  [/(^|_)(deploy|publish|release|merge)(_|$)/, 'deploy', '배포하거나 바깥에 올리기', WHY.deploy],
  [/(^|_)(send|post|reply|comment|share|invite|upload|push|tweet|email|forward)(_|$)/, 'message', '바깥으로 보내기', WHY.message],
];
function judgeTool(tool, input) {
  const m = String(tool).match(/^mcp__(.+?)__(.+)$/);
  if (!m) return [];
  const name = m[2].replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/-/g, '_').toLowerCase();
  const word = TOOL_WORDS.find(([re]) => re.test(name));
  if (!word) return [];
  const to = ['to', 'channel', 'channel_id', 'recipient', 'recipients', 'email', 'repo', 'repository', 'project', 'url', 'path', 'id'].filter((k) => input && ['string', 'number'].includes(typeof input[k]) || Array.isArray(input && input[k])).map((k) => String(input[k])).slice(0, 2);
  return [hit(word[1], word[2], [`${m[1]} · ${m[2]}`, ...to].join(' → '), word[3])];
}

// 돌려주는 값: 물어볼 까닭이 없으면 null, 있으면 { kind, title, target, why, force, git, more }
function assess(tool, input) {
  const found = /^(Bash|PowerShell)$/.test(tool) ? scan(String((input && input.command) || ''), tool === 'PowerShell', 0) : judgeTool(tool, input);
  if (!found.length) return null;
  const first = found.find((f) => f.force) || found[0];
  return { ...first, force: !!first.force, more: found.filter((f) => f !== first).map((f) => f.title) };
}

// 화면에 보여 줄 글에서 비밀값처럼 보이는 것을 가린다.
const SECRETS = [
  [/\b(gh[pousr]_|github_pat_|sk-|sk_live_|sk_test_|xox[abprs]-|glpat-|AKIA|AIza|ya29\.|npm_|hf_)[\w\-.]{8,}/g, '$1••••'],
  [/\b(Bearer|Basic|token)\s+[\w\-.~+/=]{12,}/gi, '$1 ••••'],
  [/(["']?[\w-]*(?:password|passwd|secret|token|api[_-]?key|access[_-]?key)[\w-]*["']?\s*[=:]\s*)(["']?)[^\s"'&,;]{4,}\2/gi, '$1••••'],
  [/(\/\/)[^/\s@]+@/g, '$1••••@'],
];
const mask = (text) => SECRETS.reduce((t, [re, to]) => t.replace(re, to), String(text));

module.exports = { assess, mask };
