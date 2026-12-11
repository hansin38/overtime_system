// 🏛 협회 관리 - 📅 다음 교육 신청 계산 · 필수 교육 · 📌 할 일 탭 (assoc-apply.js)

// ------------------------------------------
// 📅 다음 교육 신청 (교육 신청 탭 · 명단 맨 오른쪽 칸)
//  - 설계 1·2 · 감리 1·2 (전기기술인협회 · 정보통신공사협회): 연초 일괄 접수 → 유효기간이 끝나는 해의 1월 접수 (6개월 전 조건 없음, 2026-12-02)
//  - 기타 교육 · 철도운전: 수시 → 유효기간 만료 6개월 전까지 신청
//  - 무효(유효기간 지남)면 '지금 신청' · 원래 1월 접수가 지났으면 다음 1월 접수에 '촉박', 그 전에 만료되면 '접수 놓침'
// ------------------------------------------
const EDU_APPLY_MONTHS = 6;
const JAN_BATCH_SLOTS = ['d1', 'd2', 's1', 's2'];
function addMonthsYmd(ymd, months) {
    const d = parseYmd(ymd), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + months);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return toYmd(d);
}
// 교육 칸이 어느 협회 것인지 (설계·감리 = 전기기술인협회, 기타·철도운전 = 기록에 적힌 협회)
function slotAssocLabel(m, k) {
    if (hasManualReq(m) && m.req[k]) return m.req[k];
    // 설계·감리: 기록에 적힌 협회 (통신이면 정보통신공사협회, 없으면 전기기술인협회) - 둘 다 1월 일괄 접수
    if (JAN_BATCH_SLOTS.includes(k)) {
        const recs = eduRecs(m, k);
        const text = (recs.find(x => x.assoc) || {}).assoc || '';
        return assocKeysFrom(text).includes('ict') ? '정보통신공사협회' : '전기기술인협회';
    }
    const text = (eduRecs(m, k)[0] || {}).assoc || '';
    const key = assocKeysFrom(text)[0] || (k === 'drive' ? 'drive' : '');
    const a = ASSOCS.find(x => x.k === key);
    return a ? a.label : (asText(text).replace(/^\(사\)/, '') || (k === 'drive' ? '철도운전협회' : '기타 협회'));
}
// 협회별 과정 이름 (화면에 보이는 이름) - 칸 기본 이름은 EDU_SLOTS.label
//   전기기술인협회: 설계기본과정·설계심화과정·감리기본과정·감리심화과정 (1 = 기본) · 정보통신공사협회: 교육 (1)·(2) (설계·감리 구분 없이 2과정, 2026-12-02)
//   전기철도협회·철도운전협회·철도신호협회: 정기교육
const COURSE_NAMES = {
    '전기기술인협회': { d1: '설계기본과정', d2: '설계심화과정', s1: '감리기본과정', s2: '감리심화과정' },
    '정보통신공사협회': { d1: '교육 (1)', d2: '교육 (2)' },
    '전기철도협회': { etc: '정기교육', drive: '정기교육' },
    '철도운전협회': { etc: '정기교육', drive: '정기교육' },
    '철도신호협회': { etc: '정기교육', drive: '정기교육' },
};
function courseName(assocLabel, k) {
    return (COURSE_NAMES[assocLabel] || {})[k] || EDU_SLOTS.find(s => s.k === k).label;
}
// 칸 하나의 다음 신청 정보: { k, kind: now|missed|jan|any, year, date, applied, sortKey, text, cls }
// 📌 필수 과정: 직원경력의 협회 · 분야로 정해짐 → 이수 기록이 없으면 '신청필요(미이수)'
//   전기기술인협회: 분야에 '설계' → 설계기본·설계심화 / '감리' → 감리기본·감리심화 (설계/감리면 넷 다)
//   정보통신공사협회: 설계든 감리든(둘 다여도) 교육 (1)·(2) 2과정만 (설계·감리 칸 1·2를 그대로 씀)
//   철도신호 · 전기철도 · 철도운전협회: 정기교육 1회 (3년마다 1번)
//   (협회에 기술자로 등록됐으면 그 분야 교육은 무조건 이수 - 2026-11-24 확인)
// ✋ 직원별 직접 설정(hr_edu.req = { 칸: 협회 }, 2026-12-02)이 있으면 자동 대신 그것만 필수
//   → 설정한 과정만 할 일에 나오고, 설정 안 한 과정은 기록이 있어도 할 일에 안 나옴
// 엑셀 '교육이수현황' 구분 칸(설계만·감리/기타·통신 …)도 가져올 때 이 설정으로 바뀜 (reqFromScope)
const REQ_ASSOC_CHOICES = {
    d1: ['전기기술인협회', '정보통신공사협회'], d2: ['전기기술인협회', '정보통신공사협회'],
    s1: ['전기기술인협회'], s2: ['전기기술인협회'],
    etc: ['전기철도협회', '철도신호협회'], drive: ['철도운전협회'],
};
const hasManualReq = (m) => !!(m && m.req && typeof m.req === 'object');
function requiredSlotsOf(m) {
    if (hasManualReq(m)) {
        const out = {};
        EDU_SLOTS.forEach(s => { if (m.req[s.k]) out[s.k] = m.req[s.k]; });
        return out;
    }
    return autoRequiredSlotsOf(m);
}
// 엑셀 구분 칸 → 필수 설정 ('통신' = 정보통신 교육 (1)·(2) · '기타' = 기타 칸 협회(없으면 전기철도) · 철도운전 기록 협회가 있으면 철도운전도)
function reqFromScope(scope, etcAssoc, driveAssoc) {
    const t = asText(scope);
    if (!t) return null;
    const req = {};
    if (/통신/.test(t)) { req.d1 = req.d2 = '정보통신공사협회'; }
    else {
        if (/설계/.test(t)) { req.d1 = req.d2 = '전기기술인협회'; }
        if (/감리/.test(t)) { req.s1 = req.s2 = '전기기술인협회'; }
    }
    if (/기타/.test(t)) req.etc = assocKeysFrom(etcAssoc).includes('sig') ? '철도신호협회' : '전기철도협회';
    if (assocKeysFrom(driveAssoc).includes('drive')) req.drive = '철도운전협회';
    return req;
}
function assocRegOf(m, k) {
    return (m.assocReg && Array.isArray(m.assocReg[k])) ? m.assocReg[k] : ['설계', '감리'].filter(x => String(m.field || '').includes(x));
}
function autoRequiredSlotsOf(m) {
    const out = {}, assocs = m.assocs || [];
    // 인사자격 직원경력에서 협회마다 체크한 설계·감리 (체크 저장 전이면 분야 칸 글자로)
    const elec = assocRegOf(m, 'elec'), ict = assocRegOf(m, 'ict');
    if (assocs.includes('elec')) {
        if (elec.includes('설계')) { out.d1 = '전기기술인협회'; out.d2 = '전기기술인협회'; }
        if (elec.includes('감리')) { out.s1 = '전기기술인협회'; out.s2 = '전기기술인협회'; }
    }
    if (assocs.includes('ict')) {
        if (ict.length) { out.d1 = out.d1 || '정보통신공사협회'; out.d2 = out.d2 || '정보통신공사협회'; }
    }
    // 철도신호·전기철도협회 → 기타 칸 정기교육 1회, 철도운전협회 → 철도운전 칸 정기교육 1회 (3년마다)
    if (assocs.includes('sig')) out.etc = '철도신호협회';
    else if (assocs.includes('erail')) out.etc = '전기철도협회';
    if (assocs.includes('drive')) out.drive = '철도운전협회';
    return out;
}
// 이수 기록이 없는데 필수이거나 '신청필요'로 적힌 칸 → 다가오는 1월 접수 대상 (신청완료·대기면 이미 신청함)
function missingInfoOf(m, k) {
    const recs = eduRecs(m, k), latest = recs[0] || {};
    if (recs.some(isDone)) return null;
    const req = requiredSlotsOf(m)[k];
    if (!req && hasManualReq(m)) return null;
    if (!req && latest.status !== '신청필요' && !['신청완료', '신청대기'].includes(latest.status)) return null;
    if (!req && !recs.length) return null;
    const assoc = req || slotAssocLabel(m, k);
    const year = assocApplyYears()[0];
    const applied = ['신청완료', '신청대기'].includes(latest.status);
    return { k, exp: '', applied, missing: true, assoc, label: courseName(assoc, k), kind: JAN_BATCH_SLOTS.includes(k) ? 'jan' : 'any',
        year, sortKey: `${year}-01-00`, date: JAN_BATCH_SLOTS.includes(k) ? '' : asToday(), window: '',
        text: JAN_BATCH_SLOTS.includes(k) ? `${String(year).slice(2)}년 1월 접수 (미이수)` : '신청필요 (미이수)', cls: 'soon' };
}
function applyInfoOf(m, k) {
    const exp = slotExpiry(m, k);
    if (!exp) return missingInfoOf(m, k);
    const recs = eduRecs(m, k);
    const latest = recs[0] || {};
    const applied = !isDone(latest) && ['신청완료', '신청대기'].includes(latest.status);
    const today = asToday(), thisYear = Number(today.slice(0, 4));
    const applyBy = addMonthsYmd(exp, -EDU_APPLY_MONTHS);
    const assoc = slotAssocLabel(m, k);
    const base = { k, exp, applied, assoc, label: courseName(assoc, k) };
    if (exp < today) return { ...base, kind: 'now', year: thisYear, sortKey: '0', text: '지금 신청 (무효)', cls: 'bad' };
    if (JAN_BATCH_SLOTS.includes(k)) {
        // 만료되는 해의 1월에 접수 · 그 1월이 이미 지났으면(만료되는 해 2월 이후) '접수 놓침'
        const year = Number(exp.slice(0, 4));
        if (year < thisYear || (year === thisYear && Number(today.slice(5, 7)) > 1))
            return { ...base, kind: 'missed', year: thisYear, sortKey: '1', text: '1월 접수 놓침 · 추가 접수 확인', cls: 'bad' };
        return { ...base, kind: 'jan', year, sortKey: `${year}-01-${exp.slice(5, 7)}`, window: '', text: `${String(year).slice(2)}년 1월 접수`, cls: year === thisYear ? 'soon' : 'ok' };
    }
    const late = applyBy < today;
    return { ...base, kind: 'any', year: late ? thisYear : Number(applyBy.slice(0, 4)), date: applyBy, sortKey: late ? '2' : applyBy,
        text: late ? `${asShort(applyBy)}까지 (지남)` : `${asShort(applyBy)}까지 신청`, cls: late ? 'bad' : asDaysTo(applyBy) <= ASSOC_SOON_DAYS ? 'soon' : 'ok' };
}
function applyInfosOf(m) {
    // 아직 신청 안 한 것 먼저 (신청완료·대기는 뒤로), 그 안에서 급한 순
    const req = hasManualReq(m) ? requiredSlotsOf(m) : null;
    return EDU_SLOTS.filter(s => !req || req[s.k]).map(s => applyInfoOf(m, s.k)).filter(Boolean).sort((a, b) => (a.applied - b.applied) || a.sortKey.localeCompare(b.sortKey));
}
// 명단 맨 오른쪽 칸: 가장 급한 것 하나 (+ 나머지 수)
// 📋 명단 (2026-12-02): 사람마다 협회 하나 = 한 줄 → 칸: 이름 | 협회 | 교육 상태 | 다음 교육 신청(3개년)
//   협회는 '협회' 칸에만(테두리 상자 · 색 없음), 나머지 칸엔 교육명 칩만(색 = 상태) → 협회가 3개면 모든 칸이 3줄로 나란히
//   교육 상태 칩: 초록 유효 · 빨강 신청필요/무효 · 파랑 신청완료 (보이는 과정 = 기록이 있거나 필수인 과정, 펼쳐보기와 같음)
const STATE_CHIP = { ok: ['ok', '유효'], over: ['bad', '무효'], need: ['bad', '신청필요'], applied: ['blue', '신청완료'] };
const courseShort = (assocLabel, k) => courseName(assocLabel, k).replace(/과정$/, '').replace(/^정기교육$/, '정기');
// 사람의 협회 줄 목록: [{ label, short, slots: [칸] }] - 가입 협회 순서 (과정이 없는 협회도) + 가입 안 했는데 기록만 있는 협회
function assocGroupsOf(m) {
    const req = requiredSlotsOf(m), groups = {};
    EDU_SLOTS.forEach(s => {
        const has = eduRecs(m, s.k).length;
        if (!has && !req[s.k]) return;
        if (hasManualReq(m) && !req[s.k]) return;   // 필수 교육을 직접 고른 사람은 고른 과정만 (기록이 있어도 안 고른 과정은 숨김 · 펼쳐보기엔 그대로)
        const label = has ? slotAssocLabel(m, s.k) : req[s.k];
        (groups[label] = groups[label] || []).push(s.k);
    });
    const labels = [...ASSOCS.filter(a => (m.assocs || []).includes(a.k) || groups[a.label]).map(a => a.label), ...Object.keys(groups).filter(l => !ASSOCS.some(a => a.label === l))];
    return labels.map(label => ({ label, short: (ASSOCS.find(a => a.label === label) || {}).short || label, slots: groups[label] || [] }));
}
// 과정 줄 (글씨 위주, 2026-12-02): items = [{ k, cls, title }] - 동그란 칩 없이 글씨만, 색은 문제 있을 때만
//   cls: ok = 보통 글씨(유효) · warn = 진하게(첫 해 신청) · gray = 흐리게(그 뒤 해) · bad = 빨강 굵게(신청필요·무효·지금 바로) · blue = 파랑(신청완료)
//   전기기술인협회는 '설계 기본·심화' / '감리 기본·심화' 처럼 묶어서 한 줄씩
const SLOT_GROUP = { d1: '설계', d2: '설계', s1: '감리', s2: '감리' };
function chipRow(label, items) {
    const word = (i, txt) => `<i class="${i.cls}" title="${esc(i.title)}">${esc(txt)}</i>`;
    const join = (list, f) => list.map(f).join('<span class="as-sepx">·</span>');
    if (label !== '전기기술인협회') return `<div class="as-tx">${join(items, i => word(i, courseShort(label, i.k)))}</div>`;
    const grp = (name) => items.filter(i => SLOT_GROUP[i.k] === name);
    const other = items.filter(i => !SLOT_GROUP[i.k]);
    // 설계 · 감리 묶음: 제목처럼 2줄 - 위 '설계' / 아래 '기본·심화' (다음 교육 신청 제목과 같은 모양)
    return `<div class="as-tx as-txg">${['설계', '감리'].filter(n => grp(n).length).map(n =>
        `<span class="as-cg"><b>${n}</b><span class="as-cgw">${join(grp(n), i => word(i, courseShort(label, i.k).replace(n, '')))}</span></span>`).join('')}${other.length ? join(other, i => word(i, courseShort(label, i.k))) : ''}</div>`;
}
// 교육 상태 칸 (협회 한 줄)
function eduStateChips(m, g) {
    if (!g.slots.length) return '<span class="sub">교육 없음</span>';
    return chipRow(g.label, g.slots.map(k => {
        const [cls, txt] = STATE_CHIP[slotState(m, k)] || ['gray', '-'];
        return { k, cls, title: `${courseName(g.label, k)} · ${txt}` };
    }));
}
// 다음 교육 신청 칸 3개 (협회 한 줄): 다가오는 접수 해부터 3개년(오늘 날짜로 자동 · 2월부터 다음 해로)
//   지금 바로(무효·놓침·기한 지남)는 첫 해 칸에 · 칩 색: 빨강 지금 바로 · 주황 첫 해 · 회색 그 뒤 · 파랑 신청완료 · 3년 뒤 것은 펼쳐보기에서
function yearApplyCells(m, g) {
    const years = assocApplyYears().slice(0, 3), first = years[0];
    const list = applyInfosOf(m).filter(a => a.assoc === g.label);
    const yearOf = (a) => (isUrgent(a) || (a.kind === 'any' && a.year < first)) ? first : a.year;
    return years.map(y => {
        const items = list.filter(a => yearOf(a) === y);
        if (!items.length) return '<td class="as-ycell"><span class="sub">-</span></td>';
        // 칩엔 교육명만 · '무효 · 지금 바로' 같은 설명은 마우스를 올리면 (색으로 급한 정도는 보임)
        return `<td class="as-ycell">${chipRow(g.label, items.sort((x, z) => EDU_SLOTS.findIndex(q => q.k === x.k) - EDU_SLOTS.findIndex(q => q.k === z.k)).map(a => {
            const cls = a.applied ? 'blue' : (isUrgent(a) || a.missing) ? 'bad' : y === first ? 'warn' : 'gray';   // 신청필요(미이수)도 빨강 - 교육 상태 칸과 같은 색
            const note = a.applied ? '신청완료' : a.missing ? '신청필요 (미이수)' : a.kind === 'now' ? '무효 · 지금 바로' : a.kind === 'missed' ? '접수 놓침' : isUrgent(a) ? '지금 바로' : a.kind === 'any' ? `${asShort(a.date).slice(3)}까지` : '';
            return { k: a.k, cls, title: `${note ? `${note}\n` : ''}${a.assoc} ${a.label}${a.exp ? ` · ${a.exp}까지 유효` : ''}` };
        }))}</td>`;
    }).join('');
}
// 한 사람의 줄들 (이름 칸은 협회 수만큼 세로로 합침)
function assocPersonRows(m, idx = 0) {   // idx: 몇 번째 사람인지 (홀수 번째는 배경색 - 번갈아)
    const open = AS.openId === m.id;
    const groups = assocGroupsOf(m);
    const nameTd = (n) => `<td class="as-name" rowspan="${n}"><b>${esc(m.name)}</b><small>${esc([m.department, m.position].filter(Boolean).join(' · '))}</small></td>`;
    const tr = (i, inner) => `<tr class="as-row${open ? ' open' : ''}${idx % 2 ? ' as-alt' : ''}${i ? ' as-nextassoc' : ''}" data-id="${m.id}" onclick="toggleAssocRow('${m.id}')" onmouseenter="hoverAssocRows('${m.id}', true)" onmouseleave="hoverAssocRows('${m.id}', false)" title="눌러서 교육 자세히 보기">${inner}</tr>`;
    const rows = groups.length
        ? groups.map((g, i) => tr(i, `${i ? '' : nameTd(groups.length)}<td class="as-acol"><span class="as-an" title="${esc(g.label)}">${esc(g.short)}</span></td><td class="l">${eduStateChips(m, g)}</td>${yearApplyCells(m, g)}`)).join('')
        : tr(0, `${nameTd(1)}<td class="as-acol"><span class="sub">-</span></td><td class="l"><span class="sub">-</span></td><td class="as-ycell"><span class="sub">-</span></td><td class="as-ycell"><span class="sub">-</span></td><td class="as-ycell"><span class="sub">-</span></td>`);
    return rows + (open ? `<tr class="as-detail"><td colspan="6">${assocDetailHtml(m)}</td></tr>` : '');
}
// 한 사람의 여러 줄을 같이 강조 (마우스 올리면)
function hoverAssocRows(id, on) { document.querySelectorAll(`#assoc-tbody tr.as-row[data-id="${id}"]`).forEach(tr => tr.classList.toggle('hov', on)); }
// 교육 신청 탭 (1안: 협회별 → 과정별 → 신청할 사람)
// 고를 수 있는 해: 1월이면 올해부터, 2월 이후면 다가오는 내년 접수부터 (4년치)
function assocApplyYears() {
    const t = asToday(), y = Number(t.slice(0, 4)) + (Number(t.slice(5, 7)) > 1 ? 1 : 0);
    return [y, y + 1, y + 2, y + 3];
}
const isUrgent = (a) => ['now', 'missed'].includes(a.kind) || (a.kind === 'any' && a.sortKey === '2');
// 그 해 신청할 것: 지금 바로(무효·놓침·수시 기한 지남)는 어느 해를 골라도 항상 + 그 해 1월 접수 + 그 해 수시(첫 해는 그 전 것까지)
function assocApplyItems(year) {
    const first = assocApplyYears()[0];
    const items = [];
    AS.members.forEach(m => applyInfosOf(m).forEach(a => {
        const show = isUrgent(a) || a.year === year || (year === first && a.kind === 'any' && a.year < year);
        if (show) items.push({ m, ...a });
    }));
    return items;
}
// 작은 탭 3개: 📌 할 일(apply) · 🏛 협회별 현황(byassoc) · 📋 전체 명단(list) - 새로고침해도 보던 탭 기억
function switchAssocSubTab(tab) {
    if (!['list', 'byassoc', 'apply'].includes(tab)) tab = 'apply';
    AS.subTab = tab;
    localStorage.setItem('assocSubTab', tab);
    ['list', 'byassoc', 'apply'].forEach(t => {
        document.getElementById(`assoc-${t}-pane`).style.display = tab === t ? '' : 'none';
        document.getElementById(`as-subtab-${t}`).classList.toggle('on', tab === t);
    });
    if (tab === 'apply') renderAssocApply();
    if (tab === 'byassoc') renderAssocByAssoc();
}
// 📌 할 일 탭 (문장형): 한 사람 · 한 교육마다 카드 한 장 - "누가 · 무슨 교육 → 언제 신청 · 언제까지 교육"
// 묶음 순서: 지금 바로 신청 → 그 해 1월 접수 → 날짜 전까지 신청(수시) → 이미 신청함
const fullDate = (ymd) => ymd ? `${Number(ymd.slice(0, 4))}년 ${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일` : '';
const monthDay = (ymd) => ymd ? `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일` : '';
const windowText = (w) => (w || '').replace(/^1월~(\d+)월$/, '1~$1월');   // '1월~2월' → '1~2월'
function todoGroupOf(i) {
    if (i.applied) return 'done';
    if (isUrgent(i)) return 'now';
    return i.kind === 'jan' ? 'jan' : 'any';
}
function todoCardHtml(i) {
    const m = i.m, course = `${esc(i.assoc)} ${esc(i.label)}`;
    let what, why;
    if (i.applied) {
        const r = eduRecs(m, i.k)[0] || {};
        const period = r.from ? `${fullDate(r.from)}${r.to && r.to !== r.from ? `~${monthDay(r.to)}` : ''} 교육` : '';
        what = `${course} → ${esc(r.status || '신청완료')}${period ? ` (${period})` : ''}`;
        why = i.exp ? `지금 교육은 ${fullDate(i.exp)}까지 유효` : '';
    } else if (i.missing) {
        what = i.kind === 'jan' ? `${course} → <b>${i.year}년 1월 접수</b>에 신청` : `${course} → <b>신청 필요</b>`;
        why = '필수 과정인데 아직 이수 기록이 없어요';
    } else if (i.kind === 'now') {
        what = `${course} → <b>지금 바로 신청</b>`;
        why = `유효기간이 ${fullDate(i.exp)}에 이미 지났어요`;
    } else if (i.kind === 'missed') {
        what = `${course} → <b>지금 바로 협회에 추가 접수 확인</b>`;
        why = `${fullDate(i.exp)}까지 유효 · 1월 접수로는 끝나기 전에 교육을 받기 어려워요`;
    } else if (i.kind === 'any' && isUrgent(i)) {
        what = `${course} → <b>지금 바로 신청</b> (신청 권장일 ${monthDay(i.date)} 지남)`;
        why = `${fullDate(i.exp)}까지 유효 · 끝나기 6개월 전에 신청해 두는 게 좋아요`;
    } else if (i.kind === 'jan') {
        what = `${course} → <b>${i.year}년 1월 접수</b>`;
        why = `지금 교육은 ${fullDate(i.exp)}까지 유효`;
    } else {
        what = `${course} → <b>${fullDate(i.date)}까지 신청</b>`;
        why = `지금 교육은 ${fullDate(i.exp)}까지 유효`;
    }
    const g = todoGroupOf(i);
    return `<div class="as-todo ${g}" onclick="openAssocModal('${m.id}')" title="눌러서 수정">
        <div class="who">${esc(m.name)}<small>${[m.department, m.position].filter(Boolean).map(esc).join(' · ')}</small></div>
        <div class="what">${what}</div>${why ? `<div class="why">${why}</div>` : ''}</div>`;
}
function toggleAssocGuide() {
    const box = document.getElementById('assoc-guide');
    const closed = !box.classList.contains('closed');
    box.classList.toggle('closed', closed);
    localStorage.setItem('assocGuideClosed', closed ? '1' : '');
}
function renderAssocApply() {
    const sel = document.getElementById('assoc-apply-year');
    if (!sel) return;
    const guide = document.getElementById('assoc-guide');
    if (guide && !guide.dataset.init) { guide.dataset.init = '1'; guide.classList.toggle('closed', !!localStorage.getItem('assocGuideClosed')); }
    const years = assocApplyYears();
    if (!sel.options.length) sel.innerHTML = years.map(y => `<option value="${y}">${y}년</option>`).join('');
    const year = Number(sel.value) || years[0];
    const items = assocApplyItems(year);
    const nThis = assocApplyItems(years[0]).filter(i => !i.applied).length;
    document.getElementById('as-apply-count').innerText = nThis ? nThis : '';
    const order = { now: 0, missed: 1 };
    const sortIn = (a, b) => (order[a.kind] ?? 2) - (order[b.kind] ?? 2) || a.sortKey.localeCompare(b.sortKey) || a.m.name.localeCompare(b.m.name, 'ko');
    const groups = [
        { g: 'now', title: '지금 바로 신청', note: '유효기간이 지났거나 신청 시기를 놓친 교육' },
        { g: 'jan', title: `${year}년 1월 접수 때 신청`, note: '전기기술인협회 · 정보통신공사협회 (1년치를 1월에 한 번에)' },
        { g: 'any', title: '날짜 전까지 신청', note: '그 외 협회 정기교육 (유효기간 끝나기 6개월 전까지)' },
        { g: 'done', title: '이미 신청함', note: '' },
    ];
    const box = document.getElementById('assoc-apply-cards');
    if (!items.length) { box.innerHTML = `<div class="pay-empty">${year}년에 신청할 교육이 없어요.</div>`; return; }
    const compact = (localStorage.getItem('assocTodoView') || 'compact') === 'compact';
    document.querySelectorAll('.as-view-btn').forEach(b => b.classList.toggle('on', b.dataset.v === (compact ? 'compact' : 'detail')));
    box.innerHTML = groups.map(({ g, title, note }) => {
        const list = items.filter(i => todoGroupOf(i) === g).sort(sortIn);
        if (!list.length) return '';
        const people = [...new Set(list.map(i => i.m.id))].length;
        const open = g !== 'done' ? 'open' : '';   // 이미 신청함은 접어 둠
        const body = compact ? todoRowsHtml(list, g) : list.map(todoCardHtml).join('');
        return `<details class="as-todo-sec" ${open}><summary class="as-todo-grp ${g}"><i class="dot"></i>${title}<b>${list.length}건 · ${people}명</b>${note ? `<small>${note}</small>` : ''}</summary>${body}</details>`;
    }).join('');
}
// 📋 한 줄로 보기: 한 사람 = 한 줄, 신청할 과정은 칩으로 모음 (칩: 협회 · 과정 · 언제)
function setAssocTodoView(v) { localStorage.setItem('assocTodoView', v); renderAssocApply(); }
function todoChipText(i) {
    if (i.applied) return '신청완료';
    if (i.missing) return '미이수';
    if (i.kind === 'now') return '무효';
    if (i.kind === 'missed') return '접수 놓침';
    if (i.kind === 'jan') return `${String(i.year).slice(2)}년 1월`;
    return isUrgent(i) ? '권장일 지남' : `${Number(i.date.slice(5, 7))}/${Number(i.date.slice(8, 10))}까지`;
}
function todoRowsHtml(list, g) {
    const byPerson = [];
    list.forEach(i => { let row = byPerson.find(x => x.m.id === i.m.id); if (!row) byPerson.push(row = { m: i.m, items: [] }); row.items.push(i); });
    return `<div class="as-todo-rows ${g}">${byPerson.map(({ m, items }) => `<div class="as-trow" onclick="openAssocModal('${m.id}')" title="눌러서 교육 입력">
        <div class="who"><b>${esc(m.name)}</b><small>${[m.department, m.position].filter(Boolean).map(esc).join(' · ')}</small></div>
        <div class="chips">${items.map(i => { const a = ASSOCS.find(x => x.label === i.assoc); return `<span class="as-tchip${i.missing ? ' miss' : ''}${isUrgent(i) && !i.missing ? ' bad' : ''}" title="${esc(i.assoc)} ${esc(i.label)}${i.exp ? ` · ${i.exp}까지 유효` : ''}">${a ? `<i class="as-assoc as-${a.k}">${a.short}</i>` : ''}${esc(i.label)}<em>${todoChipText(i)}</em></span>`; }).join('')}</div>
    </div>`).join('')}</div>`;
}
// 신청 명단 엑셀 (고른 해) - 화면과 같은 묶음 순서 · 쉬운 칸 이름
function downloadAssocApplyExcel() {
    const year = Number(document.getElementById('assoc-apply-year').value);
    const gName = { now: '지금 바로 신청', jan: `${year}년 1월 접수 때 신청`, any: '날짜 전까지 신청', done: '이미 신청함' };
    const gOrder = { now: 0, jan: 1, any: 2, done: 3 };
    const items = assocApplyItems(year).sort((a, b) => gOrder[todoGroupOf(a)] - gOrder[todoGroupOf(b)] || a.sortKey.localeCompare(b.sortKey) || a.m.name.localeCompare(b.m.name, 'ko'));
    const when = (i) => i.applied ? '신청완료' : i.kind === 'now' ? '지금 바로' : i.kind === 'missed' ? '지금 바로 (협회에 추가 접수 확인)' : i.kind === 'jan' ? `${i.year}년 1월 접수` : isUrgent(i) ? `지금 바로 (권장일 ${i.date} 지남)` : `${i.date}까지`;
    const until = (i) => i.exp ? `${i.exp} 전` : '';
    const rows = items.map(i => [gName[todoGroupOf(i)], i.m.name, i.m.department || '', i.m.position || '', i.assoc, i.label, when(i), until(i), i.exp]);
    const ws = XLSX.utils.aoa_to_sheet([['구분', '이름', '부서', '직위', '협회', '과정', '언제 신청', '언제까지 교육', '지금 유효기간'], ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `${year}년 신청 명단`);
    XLSX.writeFile(wb, `교육신청명단_${year}년_${asToday()}.xlsx`);
}
