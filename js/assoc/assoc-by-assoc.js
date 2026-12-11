// 🏛 협회 관리 - 협회별 탭 (assoc-by-assoc.js)

// ------------------------------------------
// 🏛 협회별 탭: 협회 카드 → 누르면 그 협회 사람만, 그 협회 과정 칸만 있는 표
// ------------------------------------------
const ASSOC_DEFAULT_SLOTS = { elec: ['d1', 'd2', 's1', 's2'], ict: ['d1', 'd2'], sig: ['etc'], erail: ['etc'], drive: ['drive'] };   // 기록이 없어도 칸은 항상
// 그 협회에 속한 사람 (협회 체크 또는 그 협회 교육 기록이 있는 사람)
function assocMembersOf(a) {
    return AS.members.filter(m => (m.assocs || []).includes(a.k) || EDU_SLOTS.some(s => eduRecs(m, s.k).length && slotAssocLabel(m, s.k) === a.label));
}
// 그 협회 표에 보일 과정 칸 (기본 칸 + 실제로 그 협회 기록이 있는 칸)
function assocSlotsOf(a, members) {
    const keys = new Set(ASSOC_DEFAULT_SLOTS[a.k] || []);
    members.forEach(m => EDU_SLOTS.forEach(s => { if (eduRecs(m, s.k).length && slotAssocLabel(m, s.k) === a.label) keys.add(s.k); }));
    return EDU_SLOTS.filter(s => keys.has(s.k));
}
function assocStats(a) {
    const members = assocMembersOf(a), first = assocApplyYears()[0];
    const mine = (m) => applyInfosOf(m).filter(x => x.assoc === a.label);
    const over = members.filter(m => mine(m).some(x => x.kind === 'now')).length;
    const target = members.filter(m => mine(m).some(x => !x.applied && (isUrgent(x) || x.year === first || (x.kind === 'any' && x.year < first)))).length;
    const need = members.filter(m => EDU_SLOTS.some(s => slotAssocLabel(m, s.k) === a.label && slotState(m, s.k) === 'need')).length;
    return { members, over, target, need, first };
}
function openAssocView(k) { AS.assocView = k || null; renderAssocByAssoc(); }
function renderAssocByAssoc() {
    const box = document.getElementById('assoc-byassoc-body');
    if (!box) return;
    const sel = ASSOCS.find(x => x.k === AS.assocView);
    // 위쪽: 협회 카드 (누르면 그 협회만, 다시 누르면 전체) · 아래: 협회마다 표를 이어서 (기술자가 바로 다 보이게)
    const cards = `<div class="as-agrid">${ASSOCS.map(x => {
        const st = assocStats(x), n = st.members.length;
        const pills = !n ? '<span class="as-pill gray">-</span>' : [
            st.over && `<span class="as-pill bad">무효 ${st.over}</span>`,
            st.target && `<span class="as-pill warn">${st.first}년 신청 대상 ${st.target}</span>`,
            st.need && `<span class="as-pill gray">신청필요 표시 ${st.need}</span>`,
        ].filter(Boolean).join('') || '<span class="as-pill ok">모두 유효</span>';
        return `<div class="as-acard2${n ? '' : ' empty'}${sel && sel.k === x.k ? ' on' : ''}" ${n ? `onclick="openAssocView('${sel && sel.k === x.k ? '' : x.k}')"` : ''}>
            <div class="t">${x.label}<span class="c">${n}<small>명</small></span></div><div class="s">${pills}</div></div>`;
    }).join('')}</div>`;
    const shown = (sel ? [sel] : ASSOCS).filter(a => assocMembersOf(a).length);
    box.innerHTML = cards + (shown.map(assocTableHtml).join('') || '<div class="pay-empty">협회 기술자가 없어요</div>')
        + `<div class="staff-foot">위쪽 협회 카드를 누르면 그 협회만, 다시 누르면 전체 · 줄을 누르면 수정 창 · 상태 아래 ~날짜 = 유효기간 끝 · 칩에 마우스를 올리면 자세히</div>`;
}
// 협회 한 개의 표 (그 협회 사람만) - 전체 명단과 같은 모양 (2026-12-02)
//   전기기술인협회: 이름 | 등급·분야 | 설계(기본·심화) | 감리(기본·심화) | 다음 교육 신청 3개년 - 제목을 설계/감리로 묶고 색·굵은 선으로 구분
//   철도신호 · 전기철도 · 철도운전협회(정기교육 1개): 이름 | 등급·분야 | 교육 이수일 | 유효기간 | 다음 교육 신청 3개년
//   그 밖(정보통신 등): 이름 | 등급·분야 | 과정마다 상태 칩 | 다음 교육 신청
//   필수 교육을 직접 고른 사람의 안 고른 과정은 '필수 아님' · 줄은 번갈아 배경 · 누르면 수정 창
function assocTableHtml(a) {
    const st = assocStats(a), slots = assocSlotsOf(a, st.members);
    const members = st.members.slice().sort((x, y) => (x.name || '').localeCompare(y.name || '', 'ko'));
    const years = assocApplyYears().slice(0, 3);
    const rail = ['sig', 'erail', 'drive'].includes(a.k);   // 철도 협회 3곳: 정기교육 1개 → 교육 이수일 · 유효기간 칸 (기록이 없어도)
    const notMine = (m, k) => hasManualReq(m) && !requiredSlotsOf(m)[k];
    // 과정 칸 하나 (글씨 위주): 유효 = 유효기간 날짜만 · 무효 = 빨강 '무효' + 날짜 · 신청필요 = 빨강 · 신청완료 = 파랑 + 날짜
    const cell = (m, k) => {
        const recs = eduRecs(m, k), req = requiredSlotsOf(m);
        if (notMine(m, k)) return '<small class="sub">필수 아님</small>';
        if (!recs.length) return req[k] === a.label ? '<span class="as-vx bad">신청필요</span>' : '<span class="sub">-</span>';
        if (slotAssocLabel(m, k) !== a.label) return '<span class="sub">-</span>';
        const r = recs[0], state = slotState(m, k), exp = slotExpiry(m, k);
        const tip = r.from ? `${r.from}${r.to && r.to !== r.from ? `~${r.to}` : ''} 교육` : '';
        if (state === 'need') return '<span class="as-vx bad">신청필요</span>';
        if (state === 'applied') return `<span class="as-vx blue" title="${tip}">${esc(r.status)}</span>${r.from ? `<small>${asShort(r.from)}</small>` : ''}`;
        if (state === 'over') return `<span class="as-vx bad" title="${tip}">무효</span><small class="as-red">${asShort(exp)}</small>`;
        return exp ? `<span class="as-vx" title="${tip} · 이 날까지 유효">~${asShort(exp)}</span>` : '<span class="sub">-</span>';
    };
    // 철도 협회: 교육 이수일 칸 · 유효기간 칸
    const doneCell = (m, k) => {
        const recs = eduRecs(m, k);
        if (notMine(m, k)) return '<small class="sub">필수 아님</small>';
        if (!recs.length) return requiredSlotsOf(m)[k] === a.label ? '<span class="as-vx bad">신청필요</span>' : '<span class="sub">-</span>';
        // 이수한 날만 (신청완료는 다음 교육 신청 칸에 파란 글씨로 보임)
        const done = recs.find(isDone);
        const period = (r) => r.from ? `${asShort(r.from)}${r.to && r.to !== r.from ? '~' + asShort(r.to).slice(3) : ''}` : '';
        return done ? `<span class="as-dt">${period(done)}</span>` : '<span class="sub">이수 기록 없음</span>';
    };
    const expCell = (m, k) => {
        if (notMine(m, k) || !eduRecs(m, k).length) return '<span class="sub">-</span>';
        const exp = slotExpiry(m, k);
        if (!exp) return eduRecs(m, k).find(isDone) ? '<span class="sub">-</span>' : '<span class="as-cc bad">미이수</span>';
        const d = asDaysTo(exp);
        return d < 0 ? `<span class="as-exp bad">${asShort(exp)}</span><small class="as-red">무효 · ${-d}일 지남</small>`
            : d <= ASSOC_SOON_DAYS ? `<span class="as-exp warn">${asShort(exp)}</span><small>${d}일 남음</small>`
            : `<span class="as-exp">${asShort(exp)}</span>`;
    };
    // 제목 · 칸 (협회 종류마다)
    const elec = a.k === 'elec';
    const courseCols = rail ? ['done', 'exp'] : slots.map(s => s.k);
    const groupStart = (k) => elec && k === 's1';   // 감리 시작 칸 앞에 굵은 선
    const colCls = (k) => elec ? (SLOT_GROUP[k] === '설계' ? 'as-gd' : SLOT_GROUP[k] === '감리' ? 'as-gs' : '') + (groupStart(k) ? ' as-gstart' : '') : '';
    let head1, head2;
    if (rail) {
        head1 = `<th rowspan="2">교육 이수일</th><th rowspan="2">유효기간</th>`;
        head2 = '';
    } else if (elec) {
        const grp = (n) => slots.filter(s => SLOT_GROUP[s.k] === n);
        head1 = ['설계', '감리'].filter(n => grp(n).length).map(n => `<th colspan="${grp(n).length}" class="${n === '설계' ? 'as-gd' : 'as-gs as-gstart'}">${n}</th>`).join('')
            + slots.filter(s => !SLOT_GROUP[s.k]).map(s => `<th rowspan="2">${courseShort(a.label, s.k)}</th>`).join('');
        head2 = slots.filter(s => SLOT_GROUP[s.k]).map(s => `<th class="${colCls(s.k)}">${courseShort(a.label, s.k).replace(SLOT_GROUP[s.k], '')}</th>`).join('');
    } else {
        head1 = slots.map(s => `<th rowspan="2">${courseShort(a.label, s.k)}</th>`).join('');
        head2 = '';
    }
    const k0 = rail ? (a.k === 'drive' ? 'drive' : 'etc') : (slots[0] && slots[0].k);
    const tds = (m) => rail ? `<td>${doneCell(m, k0)}</td><td>${expCell(m, k0)}</td>`
        : slots.map(s => `<td class="${colCls(s.k)}">${cell(m, s.k)}</td>`).join('');
    return `<div class="as-asec">
        <div class="as-vhead"><b>${a.label} · ${members.length}명</b>
            ${st.over ? `<span class="as-pill bad">무효 ${st.over}</span>` : ''}${st.target ? `<span class="as-pill warn">${st.first}년 신청 대상 ${st.target}</span>` : ''}
            <button type="button" class="pay-btn sm" style="margin-left: auto;" onclick="downloadAssocViewExcel('${a.k}')">⬇ 엑셀 받기</button></div>
        <div class="staff-wrap"><table class="staff-tbl as-tbl as-bytbl${rail ? ' as-rail' : ''}">
            <colgroup><col class="c-name"><col class="c-grade">${courseCols.map(() => `<col class="${rail ? 'c-rail' : 'c-course'}">`).join('')}<col><col><col></colgroup>
            <thead><tr><th rowspan="2">이름</th><th rowspan="2">등급 · 분야</th>${head1}<th colspan="3">다음 교육 신청</th></tr>
                <tr class="as-yhead">${head2}${years.map(y => `<th>${y}년</th>`).join('')}</tr></thead>
            <tbody>${members.map(m => `<tr onclick="openAssocModal('${m.id}')" title="눌러서 수정">
                <td><b>${esc(m.name)}</b><small>${esc([m.department, m.position].filter(Boolean).join(' · '))}</small></td>
                <td>${esc(m.grade || '-')}<small>${esc(m.field || '')}</small></td>
                ${tds(m)}${yearApplyCells(m, { label: a.label })}</tr>`).join('')}</tbody>
        </table></div></div>`;
}
function downloadAssocViewExcel(k) {
    const a = ASSOCS.find(x => x.k === k);
    if (!a) return;
    const st = assocStats(a), slots = assocSlotsOf(a, st.members);
    const head = ['이름', '부서', '직위', '등급', '분야', ...slots.flatMap(s => [`${courseName(a.label, s.k)} 최근 교육`, `${courseName(a.label, s.k)} 유효기간`]), '다음 교육 신청'];
    const rows = st.members.slice().sort((x, y) => (x.name || '').localeCompare(y.name || '', 'ko')).map(m => {
        const x = applyInfosOf(m).find(i => i.assoc === a.label);
        return [m.name, m.department || '', m.position || '', m.grade || '', m.field || '',
            ...slots.flatMap(s => { const own = slotAssocLabel(m, s.k) === a.label, r = own ? eduRecs(m, s.k)[0] : null;
                return r ? [`${r.from || ''}~${r.to || ''} ${r.status || ''}`.trim(), slotExpiry(m, s.k)] : ['', '']; }),
            x ? `${x.label} · ${x.applied ? '신청완료' : x.text}${x.window ? ` (${x.window})` : ''}` : ''];
    });
    const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, a.short);
    XLSX.writeFile(wb, `${a.label}_${asToday()}.xlsx`);
}
