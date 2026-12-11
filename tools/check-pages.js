// 고친 뒤 한 번: 페이지마다 불러오는 스크립트가 다 있는지 · 문법 오류 · 맨 앞 이름(함수·상수) 중복이 없는지
//   node tools/check-pages.js
// (같은 페이지에서 같은 이름을 const/let/function 으로 두 번 만들면 브라우저에서 그 파일 전체가 멈춤)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const pages = ['admin.html', 'employee.html', 'index.html', 'leave/leave-apply.html', 'leave/leave-inbox.html', 'leave/leave-sign.html'];
const DECL = /^(?:async\s+)?function\s*\*?\s*([\w$]+)|^(?:const|let|class)\s+([\w$]+)/;
let bad = 0;
const checked = new Set();
for (const pg of pages) {
    const html = fs.readFileSync(path.join(root, pg), 'utf8');
    const files = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).filter(s => !/^https?:/.test(s));
    const seen = {};
    for (const src of files) {
        const f = path.join(root, path.dirname(pg), src);
        if (!fs.existsSync(f)) { console.log(`✗ ${pg}: 파일 없음 ${src}`); bad++; continue; }
        if (!checked.has(f)) {
            checked.add(f);
            try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
            catch (e) { console.log(`✗ 문법 오류 ${src}\n${String(e.stderr).split('\n').slice(0, 5).join('\n')}`); bad++; }
        }
        fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((l, i) => {
            const m = l.match(DECL);
            if (!m) return;
            const n = m[1] || m[2];
            if (seen[n]) { console.log(`✗ ${pg}: '${n}' 두 번 정의 - ${seen[n]} / ${src}:${i + 1}`); bad++; }
            else seen[n] = `${src}:${i + 1}`;
        });
    }
    console.log(`${pg}: 스크립트 ${files.length}개 · 이름 ${Object.keys(seen).length}개`);
}
console.log(bad ? `\n문제 ${bad}건` : '\n✓ 문제 없음');
process.exit(bad ? 1 : 0);
