// 파일 지도: 맨 앞 줄의 함수·상수와 구역 제목(// ==== / /* ... */)을 줄 번호와 함께 한 줄씩
//   node tools/outline.js js/hr/hr-modal.js          → 그 파일
//   node tools/outline.js js/hr js/payroll          → 폴더 안 전부
//   node tools/outline.js -f openHrModal            → 그 이름이 정의된 파일:줄
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2);
const find = args[0] === '-f' ? args[1] : null;
const roots = find ? ['js', 'api'] : (args.length ? args : ['js']);
const files = [];
const walk = (p) => fs.statSync(p).isDirectory() ? fs.readdirSync(p).sort().forEach(f => walk(path.join(p, f))) : /\.(js|css)$/.test(p) && files.push(p);
roots.forEach(walk);
const DECL = /^(?:async\s+)?function\s*\*?\s*([\w$]+)|^(?:const|let|var|class)\s+([\w$]+)/;
for (const f of files) {
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    const out = [];
    lines.forEach((l, i) => {
        if (/\.css$/.test(f)) { if (/^\/\* /.test(l)) out.push(`${i + 1}  ${l.replace(/\*\/.*$/, '').slice(3, 90)}`); return; }
        const m = l.match(DECL);
        if (m) {
            const name = m[1] || m[2];
            if (find) { if (name === find) console.log(`${f}:${i + 1}  ${l.slice(0, 110)}`); return; }
            const sig = l.startsWith('function') || l.startsWith('async') ? l.replace(/\s*\{\s*$/, '').slice(0, 100) : `${l.split('=')[0].trim()}`;
            out.push(`${i + 1}  ${sig}`);
        } else if (!find && /^\/\/ [=─-]{6,}/.test(l) && lines[i + 1] && /^\/\/ \S/.test(lines[i + 1])) {
            out.push(`${i + 1}  ── ${lines[i + 1].slice(3, 90)}`);
        }
    });
    if (!find) console.log(`\n# ${f} (${lines.length}줄)\n${out.join('\n')}`);
}
