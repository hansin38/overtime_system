// 🏛 협회 관리 - 직원명단.xlsx 읽기 · 교육 기록 가져오기 · 엑셀 받기 (assoc-import.js)

// ------------------------------------------
// 📤 직원명단.xlsx 읽기 (필요한 칸만)
// ------------------------------------------
function parseAssocWorkbook(wb) {
    const sheet = (n) => wb.Sheets[n] ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) : null;
    const done = sheet('교육이수현황'), apply = sheet('교육신청현황');
    if (!done && !apply) throw new Error("'교육이수현황'·'교육신청현황' 시트를 찾지 못했어요.");
    const base = sheet('1기본정보') || [], career = sheet('2경력,학력') || [];
    const byName = {};
    const person = (name) => (byName[name] = byName[name] || { name, assocs: [], edu: {} });
    const dataRows = (rows) => (rows || []).slice(4).filter(r => asText(r[1]) && !/^성명$/.test(asText(r[1])));

    // 교육이수현황: 수료일 · 다음 신청 일정 · 유효기간 (0~43열만 읽음)
    dataRows(done).forEach(r => {
        const p = person(asText(r[1]));
        p.scope = asText(r[3]);   // 설계만 · 통신 · 감리/기타 … → 필수 교육 설정
        p.req = reqFromScope(r[3], r[30], r[36]);
        const slot = (k, from, to, next, assoc) => {
            const e = p.edu[k] = p.edu[k] || {};
            if (asYmd(r[from])) e.from = asYmd(r[from]);
            if (asYmd(r[to])) e.to = asYmd(r[to]);
            if (next !== null && asYmd(r[next])) e.next = asYmd(r[next]);
            if (next !== null && asStatus(r[next]) && !e.status) e.status = asStatus(r[next]);
            if (assoc !== undefined && asText(r[assoc])) e.assoc = asText(r[assoc]);
        };
        slot('d1', 11, 13, 17, 10); slot('d2', 14, 16, 18, 10);
        slot('s1', 21, 23, 27, 20); slot('s2', 24, 26, 28, 20);
        slot('etc', 31, 33, 34, 30); slot('drive', 37, 39, 40, 36);
        if (!p.edu.etc.next && asYmd(r[42])) p.edu.etc.next = asYmd(r[42]);
        [r[10], r[20], r[30], r[36]].forEach(v => assocKeysFrom(v).forEach(k => p.assocs.includes(k) || p.assocs.push(k)));
    });
    // 교육신청현황: 상태 · 신청(교육) 기간 (0~32열만 읽음 - 그 오른쪽엔 비밀번호 메모가 있어 안 읽음)
    dataRows(apply).forEach(r => {
        const p = person(asText(r[1]));
        const slot = (k, st, from, to, assoc) => {
            const e = p.edu[k] = p.edu[k] || {};
            if (asStatus(r[st])) e.status = asStatus(r[st]);
            if (!e.from && asYmd(r[from])) e.from = asYmd(r[from]);
            if (!e.to && asYmd(r[to])) e.to = asYmd(r[to]);
            if (assoc !== undefined && asText(r[assoc]) && !e.assoc) e.assoc = asText(r[assoc]);
        };
        slot('d1', 4, 5, 7, 2); slot('d2', 8, 9, 11, 2);
        slot('s1', 13, 14, 16); slot('s2', 17, 18, 20);
        slot('etc', 23, 24, 26, 22); slot('drive', 29, 30, 32, 28);
        [r[2], r[22], r[28]].forEach(v => assocKeysFrom(v).forEach(k => p.assocs.includes(k) || p.assocs.push(k)));
    });
    // 1기본정보: 성명(1) 직급(2) 부서(3) 주민번호(4 → 생년월일만) 전화(5) 입사일(6) 이메일(8) - 주소(7)는 안 읽음
    base.slice(3).forEach(r => {
        const p = byName[asText(r[1])];
        if (!p) return;
        Object.assign(p, {
            position: asText(r[2]) === '-' ? '' : asText(r[2]), department: asText(r[3]),
            birth: birthFromRrn(r[4]), phone: asText(r[5]), hireDate: asYmd(r[6]), email: asText(r[8]),
        });
    });
    // 2경력,학력: 구분(5) 분야(6) 자격등급(7) 회사등록(8) 자격증(10) 합격일(12)
    career.slice(3).forEach(r => {
        const p = byName[asText(r[1])];
        if (!p) return;
        assocKeysFrom(r[5]).forEach(k => p.assocs.includes(k) || p.assocs.push(k));
        Object.assign(p, {
            field: asText(r[6]), grade: asText(r[7]), companyReg: /^y/i.test(asText(r[8])) ? true : /^n/i.test(asText(r[8])) ? false : null,
            license: asText(r[10]), licenseDate: asYmd(r[12]) || asText(r[12]),
        });
        if (!p.position && asText(r[2])) p.position = asText(r[2]);
        if (!p.department && asText(r[3])) p.department = asText(r[3]);
    });
    return Object.values(byName).map(p => {
        EDU_SLOTS.forEach(s => { const e = p.edu[s.k]; if (e && !Object.keys(e).length) delete p.edu[s.k]; });
        p.assocs = ASSOCS.map(a => a.k).filter(k => p.assocs.includes(k));
        return p;
    });
}

// ------------------------------------------
// 📤 직원명단 엑셀에서 교육 기록 가져오기 (이름으로 직원정보의 사람에게 연결 · 기존 이력은 유지, 같은 기간은 갱신)
// ------------------------------------------
let assocImportRows = [];
function openAssocImport() {
    assocImportRows = [];
    document.getElementById('assoc-imp-file').value = '';
    document.getElementById('assoc-imp-result').innerHTML = '';
    document.getElementById('assoc-imp-save').disabled = true;
    document.getElementById('assoc-imp-modal').style.display = 'flex';
}
function closeAssocImport() { document.getElementById('assoc-imp-modal').style.display = 'none'; }

function onAssocImportFile(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const wb = XLSX.read(new Uint8Array(reader.result), { type: 'array' });
            renderAssocImport(parseAssocWorkbook(wb));
        } catch (e) {
            console.error(e);
            alert(e.message || '엑셀을 읽지 못했어요.');
        }
    };
    reader.readAsArrayBuffer(file);
}
function renderAssocImport(rows) {
    const people = AS.people || [];
    assocImportRows = rows.map(p => ({ p, hr: people.find(x => (x.name || '').trim() === (p.name || '').trim()) || null }))
        .filter(r => EDU_SLOTS.some(s => r.p.edu[s.k]) || r.p.req);
    // 필수 교육 설정은 사이트에서 아직 안 정한 사람만 엑셀 구분 칸 값으로 (사이트에서 고친 건 그대로)
    assocImportRows.forEach(r => { r.setReq = !!(r.hr && r.p.req && !hasManualReq((AS.eduById || {})[r.hr.id])); });
    const ok = assocImportRows.filter(r => r.hr).length, miss = assocImportRows.length - ok;
    document.getElementById('assoc-imp-result').innerHTML = `
        <div class="lvimp-sum"><span>교육 기록이 있는 사람 <b>${assocImportRows.length}</b>명</span><span class="ok">필수 교육 설정 <b>${assocImportRows.filter(r => r.setReq).length}</b>명</span><span class="ok">직원정보와 연결 <b>${ok}</b></span>${miss ? `<span class="warn">직원정보에 없음(건너뜀) <b>${miss}</b></span>` : ''}</div>
        <div class="lvimp-wrap"><table class="lvimp-tbl"><thead><tr><th>이름</th><th>교육 기록</th><th>필수 교육 (구분)</th><th></th></tr></thead><tbody>
        ${assocImportRows.map(({ p, hr, setReq }) => `<tr><td><b>${esc(p.name)}</b></td>
            <td>${EDU_SLOTS.filter(s => p.edu[s.k]).length}칸</td>
            <td>${p.scope ? esc(p.scope) : '<span class="sub">-</span>'}${p.req && hr && !setReq ? ' <small class="sub">(사이트 설정 유지)</small>' : ''}</td>
            <td>${hr ? '<span class="as-st ok">연결</span>' : '<span class="as-st gray">직원정보에 없음 · 건너뜀</span>'}</td></tr>`).join('')}
        </tbody></table></div>
        <div class="pay-note" style="margin-top: 10px;">교육 기록과 필수 교육(구분 칸: 설계만·감리/기타·통신 …)을 가져와요(이름·부서·협회는 직원정보·직원경력 값을 써요) · 이미 있는 교육 이력과 메모는 그대로, 같은 기간 교육은 엑셀 값으로 갱신 · 🔒 주민번호·주소·비밀번호 칸은 읽지 않아요.</div>`;
    const btn = document.getElementById('assoc-imp-save');
    btn.disabled = !ok;
    btn.innerText = `${ok}명 교육 기록 저장`;
}

function saveAssocImport() {
    const list = assocImportRows.filter(r => r.hr);
    if (!list.length || !confirm(`${list.length}명의 교육 기록을 저장할까요?`)) return;
    const batch = db.batch();
    list.forEach(({ p, hr, setReq }) => {
        const cur = (AS.eduById || {})[hr.id] || {};
        const data = { edu: mergeEduImport({ edu: cur.edu || {} }, p.edu), memo: cur.memo || '', updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
        if (setReq) data.req = p.req;
        batch.set(db.collection('hr_edu').doc(hr.id), data, { merge: true });
    });
    batch.commit().then(() => { alert('저장했어요.'); closeAssocImport(); openAssocTab(); })
        .catch(err => {
            console.error('교육 기록 저장 실패:', err);
            alert(err && err.code === 'permission-denied' ? '권한이 없어 저장하지 못했어요.\nFirebase 콘솔 > Firestore > 규칙(hr_)을 확인해 주세요.' : '저장 중 오류가 발생했어요.');
        });
}

// ⬇ 협회 명단 엑셀로 받기
function downloadAssocExcel() {
    const head = ['이름', '부서', '직위', '입사일', '협회', '분야', '등급', '회사등록', '자격증',
        ...EDU_SLOTS.flatMap(s => [`${s.label} 상태`, `${s.label} 시작`, `${s.label} 종료`, `${s.label} 유효 기한`, `${s.label} 이전 기록`]), '가장 가까운 유효기간', '다음 교육 신청', '메모'];
    const rows = AS.members.slice().sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(m => [
        m.name, m.department || '', m.position || '', m.hireDate || '',
        (m.assocs || []).map(k => (ASSOCS.find(a => a.k === k) || {}).label).join(', '), m.field || '', m.grade || '',
        m.companyReg === true ? 'Y' : m.companyReg === false ? 'N' : '', m.license || '',
        ...EDU_SLOTS.flatMap(s => { const recs = eduRecs(m, s.k), e = recs[0] || {}; return [e.status || '', e.from || '', e.to || '', slotExpiry(m, s.k), recs.slice(1).map(r => `${r.from || ''}~${r.to || ''} ${r.assoc || ''} ${r.status || ''}`.trim()).join(' / ')]; }),
        nextDueOf(m), (() => { const a = applyInfosOf(m)[0]; return a ? `${a.label} · ${a.applied ? '신청완료' : a.text}` : ''; })(), m.memo || '']);
    const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '협회 명단');
    XLSX.writeFile(wb, `협회명단_${asToday()}.xlsx`);
}
