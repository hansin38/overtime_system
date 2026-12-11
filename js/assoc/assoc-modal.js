// 🏛 협회 관리 - 기술자 수정 창 · 교육 카드 · 필수 교육 설정 (assoc-modal.js)

// ------------------------------------------
// 수정 창 (기술자 한 명)
// ------------------------------------------
// 수정 창 교육 카드 (1안): 칸마다 카드 하나, 기록은 최신순으로 전부 · 최근 교육이 무효면 노란 「새 교육 입력」 줄 자동 표시
function eduValidText(m, k) {
    const recs = eduRecs(m, k);
    if (!recs.length) return { cls: 'gray', text: '기록 없음' };
    const exp = slotExpiry(m, k);
    if (!exp) return { cls: 'gray', text: recs[0].status || '-' };
    const d = asDaysTo(exp);
    if (d < 0) return { cls: 'bad', text: `무효 · ${-d}일 지남` };
    return { cls: d <= ASSOC_SOON_DAYS ? 'soon' : 'ok', text: `유효 · ${asShort(exp)}까지${d <= ASSOC_SOON_DAYS ? ` (${d}일 남음)` : ''}` };
}
function eduRecRowHtml(k, r, kind) {
    const v = (x) => esc(x || '');
    const exp = kind === 'new' ? '' : (isDone(r) ? recExpiry(r, k) : '');
    const expTxt = exp ? (asDaysTo(exp) < 0 ? `${asShort(exp)} 만료` : `${asShort(exp)}까지`) : '';
    const label = { new: '＋ 새 교육', cur: '최근', old: '이전' }[kind];
    const hasNext = ['etc', 'drive'].includes(k);
    return `<div class="as-rec ${kind}${exp && asDaysTo(exp) < 0 ? ' expired' : ''}">
        <span class="k">${label}</span>
        <span class="row"><input type="date" class="r-from" value="${v(r.from)}" title="시작(수료)일"> ~ <input type="date" class="r-to" value="${v(r.to)}" title="종료일"></span>
        <input class="r-assoc" value="${v(r.assoc)}" placeholder="협회">
        <select class="r-status">${EDU_STATUSES.map(st => `<option ${(r.status || '이수') === st ? 'selected' : ''}>${st}</option>`).join('')}</select>
        ${hasNext ? `<input type="date" class="r-next" value="${v(r.next)}" title="유효기간 (비우면 종료일 + 3년 - 1일)">` : ''}
        <span class="exp${hasNext ? '' : ' wide'}">${expTxt}</span>
        <button type="button" class="x" title="이 기록 지우기" onclick="this.closest('.as-rec').remove()">×</button>
    </div>`;
}
// 카드 제목: 기록이 있으면 그 협회의 과정 이름, 없으면 (전기기술인협회 회원의 설계·감리는 전기 과정 이름) 기본 이름
function eduSlotTitle(m, s) {
    if (eduRecs(m, s.k).length) return courseName(slotAssocLabel(m, s.k), s.k);
    if (JAN_BATCH_SLOTS.includes(s.k) && (m.assocs || []).includes('elec')) return courseName('전기기술인협회', s.k);
    if (['d1', 'd2'].includes(s.k) && (m.assocs || []).includes('ict')) return courseName('정보통신공사협회', s.k);
    return s.label;
}
function eduSlotHtml(m, s) {
    const recs = eduRecs(m, s.k);
    const vt = eduValidText(m, s.k);
    const latestPending = recs[0] && !isDone(recs[0]);
    const needNew = recs.length && vt.cls === 'bad' && !latestPending;
    const lastAssoc = (recs[0] && recs[0].assoc) || '';
    return `<div class="as-slot" data-k="${s.k}">
        <div class="as-slot-h"><b>${eduSlotTitle(m, s)}</b>${eduRecs(m, s.k).length ? `<small class="sub">${esc(slotAssocLabel(m, s.k))}</small>` : ''}<span class="as-valid ${vt.cls}">${vt.text}</span>
            <button type="button" class="as-add" onclick="addEduRow('${s.k}')">＋ 교육 추가</button></div>
        <div class="as-recs">
            ${needNew ? eduRecRowHtml(s.k, { assoc: lastAssoc, status: '이수' }, 'new') : ''}
            ${recs.map((r, i) => eduRecRowHtml(s.k, r, i === 0 ? 'cur' : 'old')).join('')}
        </div></div>`;
}
function addEduRow(k) {
    const box = document.querySelector(`.as-slot[data-k="${k}"] .as-recs`);
    if (!box) return;
    if (box.querySelector('.as-rec.new')) { box.querySelector('.as-rec.new .r-from').focus(); return; }
    const first = box.querySelector('.r-assoc');
    box.insertAdjacentHTML('afterbegin', eduRecRowHtml(k, { assoc: first ? first.value : '', status: '이수' }, 'new'));
    box.querySelector('.as-rec.new .r-from').focus();
}
// 수정 창의 교육 카드 → 저장할 모양 { 칸: { records: [...] } } (빈 줄·10년 지난 기록은 뺌)
function collectEduFromModal() {
    const edu = {};
    document.querySelectorAll('#assoc-modal-body .as-slot').forEach(slot => {
        const k = slot.dataset.k;
        const records = Array.from(slot.querySelectorAll('.as-rec')).map(row => {
            const val = (c) => ((row.querySelector('.' + c) || {}).value || '').trim();
            const r = { assoc: val('r-assoc'), status: val('r-status'), from: val('r-from'), to: val('r-to'), next: val('r-next') };
            if (r.from && r.to && r.to < r.from) [r.from, r.to] = [r.to, r.from];
            return r;
        }).filter(r => !recEmpty(r) && (!recEnd(r) || recEnd(r) >= eduKeepFrom()))
            .map(r => { Object.keys(r).forEach(x => { if (!r[x]) delete r[x]; }); return r; });
        if (records.length) edu[k] = { records };
    });
    return edu;
}
// 엑셀 가져오기: 이미 있는 이력은 그대로 두고, 같은 기간 기록은 엑셀 값으로 갱신 · 새 기간이면 추가
function mergeEduImport(oldMember, newEdu) {
    const edu = {};
    EDU_SLOTS.forEach(s => {
        const recs = oldMember ? eduRecs(oldMember, s.k) : [];
        const imp = newEdu[s.k] ? eduRecs({ edu: { [s.k]: newEdu[s.k] } }, s.k)[0] : null;
        if (imp) {
            const same = recs.find(r => (r.from && r.from === imp.from) || (r.to && r.to === imp.to) || (!recEnd(r) && !recEnd(imp)));
            if (same) Object.keys(imp).forEach(x => { if (imp[x]) same[x] = imp[x]; });
            else recs.push(imp);
        }
        const records = recs.map(r => { const o = { ...r }; Object.keys(o).forEach(x => { if (!o[x]) delete o[x]; }); return o; });
        if (records.length) edu[s.k] = { records };
    });
    return edu;
}

// 수정 창: 사람 정보는 보기만(고치기는 직원정보·직원경력 창으로 바로 이동) · 여기서는 교육 기록 · 메모만 고침
function openAssocModal(id) {
    AS.editingId = id;
    const m = AS.members.find(x => x.id === id);
    if (!m) return;
    const v = (x) => esc(x || '') || '<span class="sub">-</span>';
    const regTxt = (k) => { if (!['elec', 'ict'].includes(k)) return ''; const r = assocRegOf(m, k); return ` <small class="sub">${r.length ? r.join('·') : '설계·감리 미선택'}</small>`; };
    const chips = (m.assocs || []).map(k => { const a = ASSOCS.find(x => x.k === k); return `<span class="as-assoc as-${k}">${a.short}</span>${regTxt(k)}`; }).join(' ') || '<span class="sub">-</span>';
    document.getElementById('assoc-modal-title').innerText = `기술자 정보 · ${m.name}`;
    document.getElementById('assoc-modal-body').innerHTML = `
        <div class="pay-grp"><div class="gh" style="display: flex; align-items: center;">기본 정보 <span class="sub" style="font-weight: normal; font-size: 12px; margin-left: 8px;">직원정보 관리</span>
            <button type="button" class="pay-btn sm" style="margin-left: auto;" onclick="goHrFromAssoc('${m.id}', 'info')">✏️ 직원정보에서 고치기</button></div>
            <div class="as-ro">
                <div><label>이름</label><b>${esc(m.name)}</b></div><div><label>부서 · 직급</label>${v([m.department, m.position].filter(Boolean).join(' · '))}</div><div><label>입사일</label>${v(m.hireDate)}</div>
                <div><label>생년월일</label>${v(m.birth)}</div><div><label>전화</label>${v(m.phone)}</div><div><label>이메일</label>${v(m.email)}</div>
            </div></div>
        <div class="pay-grp"><div class="gh" style="display: flex; align-items: center;">협회 · 자격 <span class="sub" style="font-weight: normal; font-size: 12px; margin-left: 8px;">직원경력 관리</span>
            <button type="button" class="pay-btn sm" style="margin-left: auto;" onclick="goHrFromAssoc('${m.id}', 'career')">✏️ 직원경력에서 고치기</button></div>
            <div class="as-ro">
                <div style="grid-column: span 3;"><label>가입 협회</label>${chips}</div>
                <div><label>분야</label>${v(m.field)}</div><div><label>자격등급</label>${v(m.grade)}</div><div><label>회사등록</label>${m.companyReg === true ? 'Y' : m.companyReg === false ? 'N' : '<span class="sub">-</span>'}</div>
                <div style="grid-column: span 2;"><label>자격증</label>${v(m.license)}</div><div><label>합격일</label>${v(m.licenseDate)}</div>
            </div></div>
        ${reqEditorHtml(m)}
        <div class="pay-grp"><div class="gh">교육</div>
            <div class="as-rule">✅ 교육 <b>종료일부터 3년 - 1일</b>까지 유효, 하루라도 지나면 <b>무효</b> (예: 23.11.14 종료 → 26.11.13까지) · 기록은 종료일부터 <b>10년</b> 보관
                <br><small>최근 교육이 무효가 되면 노란 「＋ 새 교육」 줄이 나타나요. 기타·철도운전은 유효기간을 따로 적으면 그 날짜를 써요.</small></div>
            ${EDU_SLOTS.map(s => eduSlotHtml(m, s)).join('')}</div>
        <div class="pay-grp"><div class="gh">메모</div><textarea id="ae-memo" class="as-memo" placeholder="예: 엔지니어링협회 퇴직 처리 함">${esc(m.memo || '')}</textarea></div>`;
    document.getElementById('assoc-del-btn').style.display = 'none';
    document.getElementById('assoc-modal').style.display = 'flex';
}
// ✋ 필수 교육 설정 (수정 창): 자동(직원경력 분야로) / 직접 고르기 - 체크하거나 빠른 선택을 누르면 '직접 고르기'로 바뀜
const REQ_PRESETS = [
    { label: '설계만', req: { d1: '전기기술인협회', d2: '전기기술인협회' } },
    { label: '감리만', req: { s1: '전기기술인협회', s2: '전기기술인협회' } },
    { label: '설계 + 감리', req: { d1: '전기기술인협회', d2: '전기기술인협회', s1: '전기기술인협회', s2: '전기기술인협회' } },
    { label: '통신 (교육 1·2)', req: { d1: '정보통신공사협회', d2: '정보통신공사협회' } },
    { label: '필수 없음', req: {} },
];
function reqEditorHtml(m) {
    const manual = hasManualReq(m), cur = requiredSlotsOf(m);
    const row = (s) => {
        const choices = REQ_ASSOC_CHOICES[s.k], pick = cur[s.k] || (s.k === 'etc' && (m.assocs || []).includes('sig') ? '철도신호협회' : JAN_BATCH_SLOTS.includes(s.k) && !(m.assocs || []).includes('elec') && (m.assocs || []).includes('ict') ? '정보통신공사협회' : choices[0]);
        return `<label class="as-req${cur[s.k] ? ' on' : ''}" data-k="${s.k}">
            <input type="checkbox" class="rq-on" ${cur[s.k] ? 'checked' : ''} onchange="onReqEdit(this)">
            <span class="nm">${courseName(pick, s.k)}</span>
            ${choices.length > 1 ? `<select class="rq-assoc" onchange="onReqEdit(this)">${choices.map(c => `<option ${c === pick ? 'selected' : ''}>${c}</option>`).join('')}</select>` : `<span class="sub rq-one">${choices[0]}</span><input type="hidden" class="rq-assoc" value="${choices[0]}">`}
        </label>`;
    };
    return `<div class="pay-grp" id="ae-req-box"><div class="gh">필수 교육 <span class="sub" style="font-weight: normal; font-size: 12px; margin-left: 8px;">이 사람이 꼭 들어야 하는 과정 - 고른 과정만 할 일에 나와요</span></div>
        <div class="as-req-mode">
            <label><input type="radio" name="ae-req-mode" value="auto" ${manual ? '' : 'checked'} onchange="onReqMode()"> 자동 <small class="sub">(인사자격 직원경력에서 체크한 협회 · 설계/감리로)</small></label>
            <label><input type="radio" name="ae-req-mode" value="manual" ${manual ? 'checked' : ''} onchange="onReqMode()"> 직접 고르기</label>
            <span class="as-req-presets">빠른 선택 ${REQ_PRESETS.map((p, i) => `<button type="button" class="pay-btn sm" onclick="applyReqPreset(${i})">${p.label}</button>`).join('')}</span>
        </div>
        <div class="as-req-grid${manual ? '' : ' auto'}">${EDU_SLOTS.map(row).join('')}</div>
    </div>`;
}
function setReqMode(manual) {
    const r = document.querySelector(`input[name="ae-req-mode"][value="${manual ? 'manual' : 'auto'}"]`);
    if (r) r.checked = true;
    onReqMode();
}
function onReqMode() {
    const manual = (document.querySelector('input[name="ae-req-mode"]:checked') || {}).value === 'manual';
    document.querySelector('#ae-req-box .as-req-grid').classList.toggle('auto', !manual);
    // 자동으로 되돌리면 체크도 자동 결과로 다시 보여 줌
    if (!manual) {
        const m = AS.members.find(x => x.id === AS.editingId), auto = autoRequiredSlotsOf(m || {});
        document.querySelectorAll('#ae-req-box .as-req').forEach(el => { const k = el.dataset.k; el.querySelector('.rq-on').checked = !!auto[k]; if (auto[k]) el.querySelector('.rq-assoc').value = auto[k]; refreshReqRow(el); });
    }
}
function refreshReqRow(el) {
    const on = el.querySelector('.rq-on').checked;
    el.classList.toggle('on', on);
    el.querySelector('.nm').innerText = courseName(el.querySelector('.rq-assoc').value, el.dataset.k);
}
function onReqEdit(input) {
    refreshReqRow(input.closest('.as-req'));
    const manual = document.querySelector('input[name="ae-req-mode"][value="manual"]');
    if (!manual.checked) { manual.checked = true; document.querySelector('#ae-req-box .as-req-grid').classList.remove('auto'); }
}
function applyReqPreset(i) {
    const req = REQ_PRESETS[i].req;
    document.querySelectorAll('#ae-req-box .as-req').forEach(el => {
        const k = el.dataset.k;
        // 빠른 선택은 설계·감리만 바꾸고, 기타·철도운전 체크는 그대로 둠 ('필수 없음'은 전부 해제)
        if (JAN_BATCH_SLOTS.includes(k) || !Object.keys(req).length) el.querySelector('.rq-on').checked = !!req[k];
        if (req[k]) el.querySelector('.rq-assoc').value = req[k];
        refreshReqRow(el);
    });
    setReqMode(true);
}
// 저장할 값: 자동이면 null(지움) · 직접이면 { 칸: 협회 } (빈 객체 = 필수 없음)
function collectReqFromModal() {
    const manual = (document.querySelector('input[name="ae-req-mode"]:checked') || {}).value === 'manual';
    if (!manual) return null;
    const req = {};
    document.querySelectorAll('#ae-req-box .as-req').forEach(el => { if (el.querySelector('.rq-on').checked) req[el.dataset.k] = el.querySelector('.rq-assoc').value; });
    return req;
}
function closeAssocModal() { document.getElementById('assoc-modal').style.display = 'none'; }
// 사람 정보 고치기 → 직원정보·경력 수정 창 (저장하면 협회 관리도 새로 그림)
function goHrFromAssoc(id, tab) {
    closeAssocModal();
    HR.afterSave = () => { if (document.getElementById('assoc-admin-section').style.display === 'block') openAssocTab(); };
    openHrModal(id, tab);
}

function saveAssocMember() {
    const id = AS.editingId;
    if (!id) return;
    const edu = collectEduFromModal();
    const memo = (document.getElementById('ae-memo').value || '').trim();
    const req = collectReqFromModal();
    db.collection('hr_edu').doc(id).set({ edu, memo, req: req || firebase.firestore.FieldValue.delete(), updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { mergeFields: ['edu', 'memo', 'req', 'updatedAt'] })
        .then(() => { closeAssocModal(); openAssocTab(); })
        .catch(err => { console.error('교육 기록 저장 실패:', err); alert('저장 중 오류가 발생했어요.'); });
}
function deleteAssocMember() { /* 사람 추가·삭제는 직원정보 관리에서 (퇴사 처리하면 협회 관리에서도 빠짐) */ }
