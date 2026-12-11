// 🎓 인사 · 자격 - 직원명단.xlsx 올리기: 읽기 → 사이트와 비교 → 바뀐 것만 반영 (hr-import.js)

// ------------------------------------------
// 📤 직원명단.xlsx 읽기 (1기본정보 + 2경력,학력)
// ------------------------------------------
function parseHrWorkbook(wb) {
    const sheet = (n) => wb.Sheets[n] ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) : null;
    const base = sheet('1기본정보'), career = sheet('2경력,학력');
    if (!base && !career) throw new Error("'1기본정보'·'2경력,학력' 시트를 찾지 못했어요. 직원명단 파일이 맞는지 확인해 주세요.");
    const byName = {};
    const person = (name) => (byName[name] = byName[name] || { name });
    const rowsOf = (rows) => (rows || []).slice(3).filter(r => asText(r[1]) && !/^성명$/.test(asText(r[1])));
    const dash = (x) => (asText(x) === '-' ? '' : asText(x));
    // 1기본정보: 번호(0) 성명(1) 직급(2) 부서(3) 주민번호(4 → 생년월일만) 전화(5) 입사일자(6) 주소(7) 이메일(8)
    rowsOf(base).forEach(r => {
        const p = person(asText(r[1]));
        p.no = Number(r[0]) || null;
        p.info = { position: dash(r[2]), department: dash(r[3]), birth: birthFromRrn(r[4]), phone: asText(r[5]), hireDate: asYmd(r[6]), address: asText(r[7]), email: asText(r[8]) };
    });
    // 2경력,학력: 성명(1) 직급(2) 부서(3) 구분(5) 분야(6) 자격등급(7) 회사등록(8) 자격증(10) 발급번호(11) 합격일(12) 최종학력(14) 학위명(15) 학과(16) 졸업년도(17)
    rowsOf(career).forEach(r => {
        const p = person(asText(r[1]));
        const reg = asText(r[8]);
        p.career = {
            position: dash(r[2]), department: dash(r[3]), group: asText(r[5]), field: asText(r[6]), grade: asText(r[7]),
            companyReg: /^y/i.test(reg) ? true : /^n/i.test(reg) ? false : null,
            license: asText(r[10]), licenseNo: asText(r[11]), licenseDate: asYmd(r[12]) || asText(r[12]),
            school: asText(r[14]), degree: asText(r[15]), major: asText(r[16]), gradYear: asText(r[17]),
        };
    });
    return Object.values(byName).map(p => ({ ...p, info: p.info || null, career: p.career || null }));
}


// ------------------------------------------
// 🔍 엑셀 ↔ 사이트 비교 → 바뀐 사람만 골라서 반영 (2026-12-11)
//   - 이름으로 짝지음 · 바뀐 칸만 바꾸고 나머지(협회 등록 분야 · 퇴사 처리 · 변경 기록)는 그대로
//   - 엑셀에 없는 사람은 지우지 않음 (퇴사는 수정 창의 [퇴사 처리]로)
//   - 사이트에서 고친 적 있는 사람은 ✏️ 표시 → 엑셀이 옛날 값이면 되돌아갈 수 있어서 확인하라고 알려 줌
// ------------------------------------------
const HR_CMP = {
    info: HR_FIELDS.info.filter(f => !f.root),
    career: HR_FIELDS.career,
};
// 비교용 값 (같은 뜻이면 같은 글자가 되게)
function hrCmpValue(d, f) {
    if (!d) return '';
    const v = d[f.k];
    if (f.k === 'companyReg') return v === true ? 'Y' : v === false ? 'N' : '';
    if (f.k === 'gradYear') return hrYm(v);
    if (f.assoc) return hrAssocLabels(v || '');
    return String(v ?? '').trim();
}
function hrDiffOf(site, xl) {
    const changes = [];
    ['info', 'career'].forEach(t => {
        if (!xl[t]) return;   // 엑셀에 그 시트 줄이 없으면 건드리지 않음
        HR_CMP[t].forEach(f => {
            const a = hrCmpValue(site && site[t], f), b = hrCmpValue(xl[t], f);
            if (a !== b) changes.push({ t, k: f.k, label: `${t === 'career' ? '[경력] ' : ''}${f.label}`, from: f.assoc ? asText((site && site[t] || {})[f.k]) : a, to: f.assoc ? asText(xl[t][f.k]) : b });
        });
    });
    return changes;
}

function openHrImport() {
    HR.importRows = [];
    HR.importPlan = null;
    document.getElementById('hr-imp-file').value = '';
    document.getElementById('hr-imp-result').innerHTML = '';
    const btn = document.getElementById('hr-imp-save');
    btn.disabled = true; btn.innerText = '저장';
    document.getElementById('hr-imp-modal').style.display = 'flex';
}
function closeHrImport() { document.getElementById('hr-imp-modal').style.display = 'none'; }

function onHrImportFile(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            HR.importRows = parseHrWorkbook(XLSX.read(new Uint8Array(reader.result), { type: 'array' }));
            const byName = {};
            HR.people.forEach(p => { (byName[p.name] = byName[p.name] || []).push(p); });
            const plan = { changed: [], added: [], same: 0, missing: [] };
            const seen = new Set();
            HR.importRows.forEach(x => {
                const site = (byName[x.name] || [])[0];
                if (!site) { plan.added.push({ x }); return; }
                seen.add(site.id);
                const changes = hrDiffOf(site, x);
                if (changes.length) plan.changed.push({ x, site, changes });
                else plan.same++;
            });
            plan.missing = HR.people.filter(p => !seen.has(p.id) && !p.resigned);
            HR.importPlan = plan;
            renderHrImportPlan();
        } catch (e) {
            console.error(e);
            alert(e.message || '엑셀을 읽지 못했어요.');
        }
    };
    reader.readAsArrayBuffer(file);
}

function renderHrImportPlan() {
    const plan = HR.importPlan;
    const row = (kind, i, name, sub, body, checked) => `<label class="hrimp-row"><input type="checkbox" class="hrimp-pick" data-kind="${kind}" data-i="${i}" ${checked ? 'checked' : ''} onchange="updateHrImportBtn()">
        <span class="hrimp-who"><b>${esc(name)}</b>${sub}</span><span class="hrimp-body">${body}</span></label>`;
    const edited = (p) => p.history && p.history.some(h => !h.by) ? ' <span class="hrimp-edited" title="사이트 수정 창에서 고친 적이 있어요. 엑셀 값이 더 옛날이면 되돌아가요.">✏️ 사이트에서 고친 적 있음</span>' : '';
    const list = [
        ...plan.changed.map((c, i) => row('changed', i, c.x.name, `<small>바뀜 ${c.changes.length}칸</small>${edited(c.site)}`,
            c.changes.map(d => `<div>${esc(d.label)} <span class="sub">${esc(d.from || '(빈칸)')}</span> → <b>${esc(d.to || '(빈칸)')}</b></div>`).join(''), true)),
        ...plan.added.map((a, i) => row('added', i, a.x.name, '<small class="hrimp-new">새 직원</small>',
            `<div class="sub">${esc([a.x.info && a.x.info.department, a.x.info && a.x.info.position].filter(Boolean).join(' · ') || '경력 시트에만 있음')}</div>`, true)),
    ].join('');
    document.getElementById('hr-imp-result').innerHTML = `
        <div class="lvimp-sum"><span>읽은 사람 <b>${HR.importRows.length}</b>명</span><span class="warn">바뀐 사람 <b>${plan.changed.length}</b>명</span><span class="ok">새 직원 <b>${plan.added.length}</b>명</span><span>그대로 <b>${plan.same}</b>명</span></div>
        ${list ? `<div class="hrimp-list">${list}</div>` : '<div class="hr-note">사이트와 엑셀 내용이 모두 같아요. 바꿀 게 없어요.</div>'}
        <div class="pay-note" style="margin-top: 12px;">✅ 체크한 사람의 <b>바뀐 칸만</b> 엑셀 값으로 바꿔요. 나머지 칸 · 협회 등록 분야 · 퇴사 처리는 그대로 두고, 변경 기록에 '엑셀' 로 남겨요.<br>
        ${plan.missing.length ? `ℹ️ 사이트에만 있고 엑셀엔 없는 사람 ${plan.missing.length}명(${plan.missing.map(p => esc(p.name)).join(', ')})은 지우지 않아요. 퇴사했으면 수정 창에서 [퇴사 처리]를 눌러 주세요.<br>` : ''}
        🔒 주민번호는 저장하지 않고 생년월일만 뽑았어요.</div>`;
    updateHrImportBtn();
}
function updateHrImportBtn() {
    const n = document.querySelectorAll('#hr-imp-result .hrimp-pick:checked').length;
    const btn = document.getElementById('hr-imp-save');
    btn.disabled = !n;
    btn.innerText = n ? `${n}명 반영` : '저장';
}

function saveHrImport() {
    const plan = HR.importPlan;
    if (!plan) return;
    const picks = Array.from(document.querySelectorAll('#hr-imp-result .hrimp-pick:checked')).map(el => ({ kind: el.dataset.kind, i: Number(el.dataset.i) }));
    if (!picks.length || !confirm(`체크한 ${picks.length}명의 바뀐 칸만 엑셀 값으로 반영할까요?`)) return;
    const at = hrNow(), stamp = firebase.firestore.FieldValue.serverTimestamp();
    const used = new Set(HR.people.map(p => p.id));
    const writes = [];
    picks.forEach(({ kind, i }) => {
        if (kind === 'changed') {
            const { x, site, changes } = plan.changed[i];
            const info = site.info || x.info ? { ...(site.info || {}) } : null, career = site.career || x.career ? { ...(site.career || {}) } : null;
            changes.forEach(c => {
                const target = c.t === 'info' ? info : career;
                target[c.k] = c.k === 'gradYear' ? hrYm(x[c.t][c.k]) : x[c.t][c.k];
            });
            if (career && info) { career.department = info.department || ''; career.position = info.position || ''; }
            const history = (site.history || []).concat([{ at, by: '엑셀', changes: changes.map(c => ({ label: c.label, from: c.from, to: c.to })) }]).slice(-50);
            const data = { info, career, history, updatedAt: stamp };
            if (x.no && !site.no) data.no = x.no;
            writes.push({ id: site.id, data, merge: true });
        } else {
            const { x } = plan.added[i];
            let id = x.name.replace(/[\/.#$\[\]]/g, '_'), base = id, n = 1;
            while (used.has(id)) id = `${base}_${++n}`;   // 같은 이름이 있으면 _2
            used.add(id);
            writes.push({ id, data: { ...x, history: [{ at, by: '엑셀', changes: [{ label: '직원 추가', from: '', to: x.name }] }], updatedAt: stamp } });
        }
    });
    const batch = db.batch();
    writes.forEach(w => batch.set(db.collection('hr_staff').doc(w.id), w.data, w.merge ? { merge: true } : {}));
    batch.commit().then(() => {
        alert(`${writes.length}명 반영했어요.`);
        closeHrImport();
        HR.loaded = false;   // 협회 관리도 다음에 열 때 새 직원정보로 연결됨
        const kind = document.getElementById('hrcareer-admin-section').style.display === 'block' ? 'career' : 'info';
        openHrTab(kind);
    }).catch(err => {
        console.error('직원정보 저장 실패:', err);
        alert(err && err.code === 'permission-denied' ? '권한이 없어 저장하지 못했어요.\nFirebase 콘솔 > Firestore > 규칙에 hr_ 규칙을 게시해 주세요.' : '저장 중 오류가 발생했어요.');
    });
}
