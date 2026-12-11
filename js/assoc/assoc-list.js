// 🏛 협회 관리 - 탭 열기 · 예전 명단 옮기기 · 필터/정렬 · 기술자 명단 표와 펼쳐보기 (assoc-list.js)

// ------------------------------------------
// 탭 열기 · 불러오기
// ------------------------------------------
// 👤 협회 관리 = 직원정보 명단 기반 (2026-11-24 구조 변경)
//   사람 · 이름 · 부서 · 직급 · 연락처 ← 직원정보(hr_staff.info) / 가입 협회 · 분야 · 등급 · 회사등록 · 자격증 ← 직원경력(hr_staff.career)
//   여기서 저장하는 것은 교육 기록 · 메모뿐 → hr_edu 컬렉션 (문서 ID = 직원정보 문서 ID, 이름을 고쳐도 그대로 연결)
//   보이는 사람: 퇴사 안 했고, 직원경력에 협회가 있거나 교육 기록이 있는 사람
//   예전 협회 명단(association_members)은 지우지 않고 보관 · 처음 한 번 「교육 기록 옮기기」로 hr_edu 에 옮김(hr_meta/assoc 에 표시)
function loadHrForAssoc() {
    if (typeof HR !== 'undefined' && HR.loaded) return Promise.resolve(HR.people);
    return db.collection('hr_staff').get()
        .then(snap => { const people = snap.docs.map(d => ({ id: d.id, ...d.data() })); if (typeof HR !== 'undefined') { HR.people = people; HR.loaded = true; } return people; });
}
function buildAssocMembers(people, eduById) {
    return people.filter(p => !p.resigned).map(p => {
        const i = p.info || {}, c = p.career || {}, e = eduById[p.id] || {};
        const keys = assocKeysFrom(c.group);
        return {
            id: p.id, name: p.name, department: i.department || c.department || '', position: i.position || c.position || '',
            hireDate: i.hireDate || '', birth: i.birth || '', phone: i.phone || '', email: i.email || '',
            assocs: ASSOCS.map(a => a.k).filter(k => keys.includes(k)),
            assocReg: (c.assocReg && typeof c.assocReg === 'object') ? c.assocReg : null,
            field: c.field || '', grade: c.grade || '', companyReg: c.companyReg ?? null, license: c.license || '', licenseDate: c.licenseDate || '',
            edu: e.edu || {}, memo: e.memo || '', notes: (e.notes && typeof e.notes === 'object') ? e.notes : {}, req: (e.req && typeof e.req === 'object') ? e.req : null,
        };
    }).filter(m => m.assocs.length || EDU_SLOTS.some(s => eduRecs(m, s.k).length));
}
function assocLoadError(err) {
    console.error('협회 관리 불러오기 실패:', err);
    document.getElementById('assoc-tbody').innerHTML = `<tr><td colspan="6" style="color: var(--danger-color);">협회 관리를 불러오지 못했어요.${err && err.code === 'permission-denied' ? '<br><small>Firebase 콘솔 > Firestore > 규칙에 hr_ 규칙(관리자만)을 게시했는지 확인해 주세요.</small>' : ''}</td></tr>`;
}
function openAssocTab() {
    document.getElementById('assoc-tbody').innerHTML = `<tr><td colspan="6" style="color: #888;">불러오는 중...</td></tr>`;
    Promise.all([loadHrForAssoc(), db.collection('hr_edu').get(), db.collection('hr_meta').doc('assoc').get()]).then(([people, eduSnap, meta]) => {
        AS.people = people;
        AS.eduById = {};
        eduSnap.docs.forEach(d => { AS.eduById[d.id] = d.data(); });
        const migrated = meta.exists;
        if (!migrated) {
            // 처음: 예전 협회 명단이 있으면 옮기기 화면부터
            return db.collection('association_members').get().then(old => {
                if (old.empty) { showAssocMain(people); return; }
                AS.oldMembers = old.docs.map(d => ({ id: d.id, ...d.data() }));
                renderAssocMigration();
            }).catch(() => showAssocMain(people));
        }
        showAssocMain(people);
    }).catch(assocLoadError);
}
function showAssocMain(people) {
    document.getElementById('assoc-migrate').style.display = 'none';
    document.querySelector('#assoc-admin-section .lv-subtabs').style.display = '';
    AS.members = buildAssocMembers(people, AS.eduById || {});
    AS.loaded = true;
    renderAssoc();
    switchAssocSubTab(AS.subTab || localStorage.getItem('assocSubTab') || 'apply');
}

// ------------------------------------------
// 🔁 처음 한 번: 예전 협회 명단의 교육 기록 → 직원정보의 사람에게 옮기기 (이름이 같으면 자동, 다르면 골라서)
// ------------------------------------------
function renderAssocMigration() {
    ['list', 'byassoc', 'apply'].forEach(t => { document.getElementById(`assoc-${t}-pane`).style.display = 'none'; });
    document.querySelector('#assoc-admin-section .lv-subtabs').style.display = 'none';
    const box = document.getElementById('assoc-migrate');
    box.style.display = '';
    const people = AS.people.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
    const rows = AS.oldMembers.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko')).map(o => {
        const match = people.find(p => (p.name || '').trim() === (o.name || '').trim());
        const nEdu = EDU_SLOTS.reduce((n, s) => n + eduRecs(o, s.k).length, 0);
        return { o, match, nEdu };
    });
    const auto = rows.filter(r => r.match).length;
    box.innerHTML = `
        <div class="as-guide" style="background: #fff9db; border-color: #ffe066;"><div class="as-guide-b" style="padding-top: 12px;">
            <b>🔁 협회 관리가 직원정보 명단을 쓰도록 바뀌었어요 — 처음 한 번만 교육 기록을 옮겨 주세요</b><br>
            예전 협회 명단 <b>${rows.length}명</b> 중 <b>${auto}명</b>은 직원정보에 같은 이름이 있어 자동으로 연결했어요.
            ${rows.length - auto ? `<b class="red">${rows.length - auto}명</b>은 누구인지 골라 주세요(직원정보에 없으면 「옮기지 않음」).` : ''}<br>
            <small>옮기는 것: 교육 기록 · 메모 · (직원경력에 협회가 비어 있는 사람은) 가입 협회 · 예전 협회 명단은 지우지 않고 그대로 보관해요.</small>
        </div></div>
        <div class="staff-wrap hr-wrap" style="max-height: 60vh;"><table class="staff-tbl hr-tbl">
            <thead><tr><th class="l" style="width: 140px;">예전 협회 명단</th><th style="width: 90px;">교육 기록</th><th class="l">연결할 직원 (직원정보)</th></tr></thead>
            <tbody>${rows.map(({ o, match, nEdu }) => `<tr class="${match ? '' : 'as-mig-need'}">
                <td class="l"><b>${esc(o.name)}</b><small>${esc([o.department, o.position].filter(Boolean).join(' · '))}</small></td>
                <td>${nEdu}건</td>
                <td class="l"><select class="hr-sel as-mig-sel" data-old="${o.id}" style="min-width: 240px;">
                    <option value="">— 옮기지 않음 —</option>
                    ${people.map(p => `<option value="${p.id}" ${match && match.id === p.id ? 'selected' : ''}>${esc(p.name)} · ${esc(((p.info || {}).department) || '')}${p.resigned ? ' (퇴사)' : ''}</option>`).join('')}
                </select>${match ? ' <span class="as-pill ok">자동 연결</span>' : ' <span class="as-pill bad">골라 주세요</span>'}</td></tr>`).join('')}</tbody>
        </table></div>
        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px;">
            <button class="pay-btn blue" onclick="runAssocMigration()">교육 기록 옮기기</button>
        </div>`;
}
function mergeEduDocs(list) {
    const edu = {};
    EDU_SLOTS.forEach(s => {
        const seen = new Set(), records = [];
        list.forEach(m => eduRecs(m, s.k).forEach(r => {
            const key = `${r.from}|${r.to}|${r.status}|${r.next}`;
            if (seen.has(key)) return;
            seen.add(key);
            const o = { ...r }; Object.keys(o).forEach(x => { if (!o[x]) delete o[x]; });
            records.push(o);
        }));
        if (records.length) edu[s.k] = { records };
    });
    return edu;
}
function runAssocMigration() {
    const picks = Array.from(document.querySelectorAll('.as-mig-sel')).map(sel => ({ old: AS.oldMembers.find(o => o.id === sel.dataset.old), to: sel.value }));
    const skipped = picks.filter(x => !x.to).length;
    if (!confirm(`교육 기록을 옮길까요?\n연결 ${picks.length - skipped}명 · 옮기지 않음 ${skipped}명\n(예전 협회 명단은 지우지 않고 보관해요)`)) return;
    const byTo = {};
    picks.filter(x => x.to).forEach(x => { (byTo[x.to] = byTo[x.to] || []).push(x.old); });
    const batch = db.batch();
    Object.entries(byTo).forEach(([hrId, olds]) => {
        const cur = AS.eduById[hrId] || {};
        const edu = mergeEduDocs([cur, ...olds]);
        const memo = [cur.memo, ...olds.map(o => o.memo)].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join('\n');
        batch.set(db.collection('hr_edu').doc(hrId), { edu, memo, migratedFrom: olds.map(o => o.id), updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
        // 직원경력에 협회가 비어 있으면 예전 협회 명단의 가입 협회를 채워 둠 (협회 관리에서 빠지지 않게)
        const p = AS.people.find(x => x.id === hrId);
        const oldAssocs = [...new Set(olds.flatMap(o => o.assocs || []))];
        if (p && oldAssocs.length && !assocKeysFrom((p.career || {}).group).length) {
            const group = ASSOCS.filter(a => oldAssocs.includes(a.k)).map(a => a.label).join(', ');
            const career = { ...(p.career || {}), group };
            const history = (p.history || []).concat([{ at: hrNow(), changes: [{ label: '[경력] 구분(협회)', from: '', to: `${group} (협회 명단에서 옮김)` }] }]).slice(-50);
            batch.update(db.collection('hr_staff').doc(hrId), { career, history });
            p.career = career; p.history = history;
        }
    });
    batch.set(db.collection('hr_meta').doc('assoc'), { migratedAt: firebase.firestore.FieldValue.serverTimestamp(), moved: Object.keys(byTo).length, skipped });
    batch.commit().then(() => { alert('옮겼어요. 이제 협회 관리는 직원정보 명단을 써요.'); openAssocTab(); })
        .catch(err => { console.error('교육 기록 옮기기 실패:', err); alert(err && err.code === 'permission-denied' ? '권한이 없어 저장하지 못했어요. Firebase 규칙(hr_)을 확인해 주세요.' : '옮기는 중 오류가 발생했어요.'); });
}

function setAssocFilter(key, value) {
    AS.filter[key] = value;
    const el = document.getElementById('assoc-' + (key === 'q' ? 'search' : key));
    if (el && el.value !== value) el.value = value;
    renderAssoc();
}
function resetAssocFilter() {
    AS.filter = { assoc: '', due: '', q: AS.filter.q };   // 검색어는 그대로, 협회·상태 필터만 풂
    renderAssoc();
}
function sortAssoc(key) { AS.sort = AS.sort.key === key ? { key, dir: -AS.sort.dir } : { key, dir: 1 }; renderAssoc(); }

const eduEmpty = (m, k) => !eduRecs(m, k).length;
const hasNeed = (m) => EDU_SLOTS.some(s => { const r = eduRecs(m, s.k)[0]; return r && r.status === '신청필요' && slotState(m, s.k) === 'need'; });

// 📋 기술자 명단 (2안): 필터 버튼 한 줄 + 5칸 표(이름 · 부서 · 협회 · 교육 상태 · 다음 신청) + 줄 누르면 아래로 펼쳐보기
// 교육 칸 하나의 지금 상태: need(신청필요) · applied(신청완료/대기) · over(무효) · ok(유효)
function slotState(m, k) {
    const recs = eduRecs(m, k);
    if (!recs.length) return requiredSlotsOf(m)[k] ? 'need' : '';
    const latest = recs[0];
    if (latest.status === '신청필요') return (hasManualReq(m) && !m.req[k]) ? '' : 'need';
    if (!isDone(latest) && ['신청완료', '신청대기'].includes(latest.status)) return 'applied';
    const exp = slotExpiry(m, k);
    return exp && exp < asToday() ? 'over' : 'ok';
}
// 펼쳐보기: 칸 고정 표 - 과정 | 교육 날짜 | 상태 | 만료 | 다음 접수 | 비고 (2026-12-02)
// 비고: 과정마다 한 줄 메모 → hr_edu.notes[칸] 에 바로 저장 (수정 창 저장과 따로 - 수정 창은 edu·memo·req 만 덮어씀)
// 만료 · 다음 접수 칸 (a = 다음 신청 정보 · 필수가 아니라 없으면 만료만, 접수는 '-')
function drawerNextCells(a, expFallback) {
    const exp = a ? a.exp : expFallback;
    const expCell = exp ? `<b class="${exp < asToday() ? 'bad' : 'gray'}">${asShort(exp)}</b>`
        : a && a.applied ? '<b class="blue">이수 전</b>'   // 신청은 했고 아직 교육 전
        : a ? '<b class="bad">미이수</b>'                   // 신청도 안 함
        : '<span class="sub">-</span>';
    if (!a) return `<span class="c-exp">${expCell}</span><span class="c-ap"><span class="sub">-</span></span>`;
    const cls = a.applied ? 'blue' : a.cls === 'bad' ? 'bad' : a.cls === 'soon' ? 'warn' : 'gray';
    const when = a.applied ? '신청완료'
        : a.kind === 'jan' ? `${String(a.year).slice(2)}년 1월`
        : a.kind === 'now' ? '지금 바로'
        : a.kind === 'missed' ? '1월 접수 놓침 · 추가 접수 확인'
        : isUrgent(a) ? `지금 바로 <small>(${asShort(a.date)} 지남)</small>` : `${asShort(a.date)}까지`;
    return `<span class="c-exp">${expCell}</span><span class="c-ap"><b class="${cls}">${when}</b></span>`;
}
function noteCell(m, k) {
    const v = (m.notes || {})[k] || '';
    return `<span class="c-note"><input class="as-note" value="${esc(v)}" data-id="${m.id}" data-k="${k}" placeholder="메모 입력" onclick="event.stopPropagation()" onkeydown="if (event.key === 'Enter') this.blur()" onchange="saveAssocNote(this)"></span>`;
}
function saveAssocNote(input) {
    const id = input.dataset.id, k = input.dataset.k, v = input.value.trim();
    input.classList.remove('saved', 'err');
    db.collection('hr_edu').doc(id).set({ notes: { [k]: v }, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true })
        .then(() => {
            const m = AS.members.find(x => x.id === id);
            if (m) m.notes = { ...(m.notes || {}), [k]: v };
            AS.eduById[id] = { ...(AS.eduById[id] || {}), notes: { ...((AS.eduById[id] || {}).notes || {}), [k]: v } };
            input.classList.add('saved');
            setTimeout(() => input.classList.remove('saved'), 1200);
        })
        .catch(err => { console.error('비고 저장 실패:', err); input.classList.add('err'); alert('비고를 저장하지 못했어요.'); });
}
function assocDetailHtml(m) {
    const ap = applyInfosOf(m);
    const req = requiredSlotsOf(m);
    // 기록이 있는 과정 + 필수인데 기록이 없는 과정(→ '신청필요'로 한 줄)
    const rows = EDU_SLOTS.filter(s => eduRecs(m, s.k).length || req[s.k]).map(s => {
        const recs = eduRecs(m, s.k), a = ap.find(x => x.k === s.k);
        if (!recs.length) {
            return `<div class="as-drow"><span class="k">${courseName(req[s.k], s.k)}<small>${esc(req[s.k])}</small></span>
                <span class="c-date sub">기록 없음</span><span class="c-st"><span class="as-pill bad">신청필요</span></span>${drawerNextCells(a)}${noteCell(m, s.k)}</div>`;
        }
        const r = recs[0], st = slotState(m, s.k);
        const period = r.from ? `${asShort(r.from)}${r.to && r.to !== r.from ? '~' + asShort(r.to).slice(3) : ''}` : '';
        const status = r.status || (r.from ? '이수' : '');
        const tag = st === 'over' ? ['bad', '무효'] : st === 'need' ? ['bad', '신청필요'] : st === 'applied' ? ['blue', r.status] : isDone(r) ? ['ok', '유효'] : ['gray', status || '-'];
        return `<div class="as-drow"><span class="k">${courseName(slotAssocLabel(m, s.k), s.k)}<small>${esc(slotAssocLabel(m, s.k))}</small></span>
            <span class="c-date">${period || '<span class="sub">-</span>'}${recs.length > 1 ? `<small class="sub">이전 ${recs.length - 1}건</small>` : ''}</span>
            <span class="c-st"><span class="as-pill ${tag[0]}">${esc(tag[1])}</span></span>${drawerNextCells(a, isDone(r) ? slotExpiry(m, s.k) : '')}${noteCell(m, s.k)}</div>`;
    }).join('');
    const head = '<div class="as-drow as-dhead"><span>과정</span><span>교육 날짜</span><span>상태</span><span>만료</span><span>다음 접수</span><span>비고</span></div>';
    // 이름 옆 작은 글씨(필수·등급·자격증)는 뺌 - 필수 과정은 아래 줄로 보임
    return `<div class="as-drawer"><div class="as-dh"><b>${esc(m.name)}</b>
        <button type="button" class="pay-btn sm" onclick="event.stopPropagation(); openAssocModal('${m.id}')">✏️ 수정</button></div>
        ${rows ? head + rows : '<div class="as-drow"><span class="sub">교육 기록이 없어요</span></div>'}</div>`;
}
function toggleAssocRow(id) { AS.openId = AS.openId === id ? null : id; renderAssoc(); }
function toggleAssocMenu(ev) {
    ev.stopPropagation();
    const menu = document.getElementById('assoc-more-menu');
    menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
}
document.addEventListener('click', () => { const menu = document.getElementById('assoc-more-menu'); if (menu) menu.style.display = 'none'; });

function renderAssoc() {
    const tbody = document.getElementById('assoc-tbody');
    if (!tbody) return;
    // '신청 대상' = 교육 신청 탭 첫 해(다가오는 1월 접수)에 신청할 사람 (이미 신청한 건 제외)
    const thisYear = assocApplyYears()[0];
    const all = AS.members.map(m => ({ m, ap: applyInfosOf(m) }));
    const isOver = (r) => r.ap.some(a => a.kind === 'now');
    const isThisYear = (r) => r.ap.some(a => !a.applied && (isUrgent(a) || a.year === thisYear || (a.kind === 'any' && a.year < thisYear)));
    // 「교육 신청」 탭 이름 옆 숫자 (명단 탭에 있어도 보이게)
    const badge = document.getElementById('as-apply-count');
    if (badge) { const n = assocApplyItems(thisYear).filter(i => !i.applied).length; badge.innerText = n || ''; }

    // 필터 버튼 한 줄: 전체 · 협회별 인원 | 무효 · 신청 대상 · 신청필요 (다시 누르면 풀림)
    const cnt = (k) => all.filter(r => (r.m.assocs || []).includes(k)).length;
    const over = all.filter(isOver).length, soon = all.filter(isThisYear).length, need = all.filter(r => hasNeed(r.m)).length;
    const f = AS.filter;
    const chip = (label, n, on, onclick, cls = '') => `<button type="button" class="as-fc ${cls}${on ? ' on' : ''}" onclick="${onclick}">${label}<b>${n}</b></button>`;
    document.getElementById('assoc-kpis').innerHTML = `<div class="as-fchips">
        ${chip('전체', all.length, !f.assoc && !f.due, 'resetAssocFilter()')}
        ${ASSOCS.filter(a => cnt(a.k)).map(a => chip(a.short, cnt(a.k), f.assoc === a.k, `setAssocFilter('assoc','${f.assoc === a.k ? '' : a.k}')`)).join('')}
        <span class="as-fsep"></span>
        ${chip('무효', over, f.due === 'over', `setAssocFilter('due','${f.due === 'over' ? '' : 'over'}')`, over ? 'bad' : '')}
        ${chip(`${thisYear}년 신청 대상`, soon, f.due === 'soon', `setAssocFilter('due','${f.due === 'soon' ? '' : 'soon'}')`, soon ? 'warn' : '')}
        ${need ? chip('신청필요 표시', need, f.due === 'need', `setAssocFilter('due','${f.due === 'need' ? '' : 'need'}')`, 'warn') : ''}</div>`;

    // 거르기
    const q = f.q.trim();
    const list = all.filter(r =>
        (!f.assoc || (r.m.assocs || []).includes(f.assoc))
        && (!q || [r.m.name, r.m.department, r.m.position].some(v => String(v || '').includes(q)))
        && (!f.due || (f.due === 'need' ? hasNeed(r.m) : f.due === 'soon' ? isThisYear(r) : isOver(r))));

    // 정렬 (빈 값은 맨 아래)
    const keyOf = { name: r => r.m.name || null, dept: r => r.m.department || null, due: r => (r.ap[0] && r.ap[0].sortKey) || null }[AS.sort.key] || (r => r.m.name || null);
    list.sort((a, b) => {
        const x = keyOf(a), y = keyOf(b), byName = (a.m.name || '').localeCompare(b.m.name || '', 'ko');
        if (x === null || y === null) return x === y ? byName : (x === null ? 1 : -1);
        return AS.sort.dir * String(x).localeCompare(String(y), 'ko') || byName;
    });
    const th = (k, label, attr = '') => `<th class="sortable" ${attr} onclick="sortAssoc('${k}')">${label} <span class="arr${AS.sort.key === k ? ' on' : ''}">${AS.sort.key === k ? (AS.sort.dir > 0 ? '▲' : '▼') : '↕'}</span></th>`;
    // 제목 2줄: '다음 교육 신청' 아래에 다가오는 3개년(오늘 날짜로 자동 - 2월부터 다음 해로 넘어감)
    document.getElementById('assoc-head').parentElement.innerHTML = `<tr id="assoc-head">${th('name', '이름', 'rowspan="2"')}<th rowspan="2">협회</th><th rowspan="2">교육 상태</th>${th('due', '다음 교육 신청', 'colspan="3"')}</tr>
        <tr class="as-yhead">${assocApplyYears().slice(0, 3).map(y => `<th>${y}년</th>`).join('')}</tr>`;
    document.getElementById('assoc-count').innerText = `${list.length}명`;

    if (!list.length) {
        tbody.innerHTML = `<tr><td colspan="6" style="color: #888;">${AS.members.length ? '조건에 맞는 기술자가 없어요' : '아직 명단이 없어요. [⋯] → 직원명단 엑셀에서 가져오기로 한 번에 넣을 수 있어요.'}</td></tr>`;
        return;
    }
    tbody.innerHTML = list.map(({ m }, i) => assocPersonRows(m, i)).join('<tr class="as-gap"><td colspan="6"></td></tr>');   // 사람 사이 빈 줄 (카드처럼)
}
