// ==========================================
// leave-promote.js (관리자 · 연차 사용촉진 - 근로기준법 제61조)
// 연차 관리 > 📢 사용촉진 탭: 대상자·남은 일수 자동 계산 → 1차 촉구서 / 2차 지정 통보서 인쇄 → 전달일·서명 기록
// 기록은 leave_promotions 컬렉션 (관리자만 · firestore.rules)  ·  admin.js / leave-common.js 다음에 로드
//
// 📘 일정 (회사는 회계연도 1/1~12/31 기준 · 취업규칙 제33조)
//  ① 1년 이상 (제61조 제1항): 1차 촉구 7/1~7/10 (연말 6개월 전 기준 10일 안) → 직원이 받은 날부터 10일 안에 사용 계획 통보
//                             → 안 내거나 일부만 내면 10/31까지 (연말 2개월 전) 회사가 날짜를 정해 서면 통보
//  ② 1년 미만 월차 (제2항):   입사 1년 되는 날 3개월 전 기준 10일 안 1차 촉구 → 1개월 전까지 지정 통보
//                             1차 촉구 뒤 새로 생긴 월차: 1개월 전 기준 5일 안 촉구 → 10일 전까지 지정 통보
//  - 입사 다음 해(비례 연차 + 남은 월차가 섞인 해)는 '월차를 먼저 쓴 것'으로 보고 년차 남은 일수를 셈
// ==========================================

const LVP_COL = 'leave_promotions';
let lvpRecords = {};        // docId → 기록
let lvpLoaded = false;
let lvpCurrent = null;      // 기록 창에서 보고 있는 { kind, row }
let lvpRows = { annual: [], monthly: [] };

const lvpEsc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function lvpAddDays(ymd, n) { const d = parseYmd(ymd); d.setDate(d.getDate() + n); return toYmd(d); }
// n개월 뒤 같은 날 (그 날짜가 없는 달은 그달 말일)
function lvpAddMonths(ymd, n) {
    const d = parseYmd(ymd);
    const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
    const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    t.setDate(Math.min(d.getDate(), last));
    return toYmd(t);
}
const lvpMD = ymd => ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}` : '';
const lvpKDate = ymd => { const d = parseYmd(ymd); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };
const lvpDocId = (year, kind, emp) => `${year}_${kind}_${emp.name}_${emp.phoneLast4 || ''}`;
const lvpToday = () => toYmd(new Date());
function lvpDiff(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 86400000); }   // b - a (일)

// 날짜 목록 글 → ['YYYY-MM-DD', ...] (2027-3-5 · 2027.3.5 · 3/5(올해) 모두 받음, 반차는 '(반)' 붙이면 0.5일)
function lvpParseDates(text, year) {
    const out = [];
    String(text || '').split(/[\n,]+/).forEach(raw => {
        const s = raw.trim();
        if (!s) return;
        let m = s.match(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
        let y, mo, d;
        if (m) [, y, mo, d] = m.map(Number);
        else if ((m = s.match(/(\d{1,2})\s*[/월.]\s*(\d{1,2})/))) { y = year; mo = Number(m[1]); d = Number(m[2]); }
        else return;
        const ymd = `${y}-${pad2(mo)}-${pad2(d)}`;
        if (toYmd(parseYmd(ymd)) !== ymd) return;
        out.push({ date: ymd, half: /반/.test(s) });
    });
    return out.sort((a, b) => a.date.localeCompare(b.date));
}
const lvpDatesDays = list => list.reduce((s, x) => s + (x.half ? 0.5 : 1), 0);
const lvpDateLabel = x => `${formatKoreanDate(x.date)}${x.half ? ' 반차' : ''}`;

// -----------------------------------------------------------------
// 대상자 계산
// -----------------------------------------------------------------
function lvpSchedule(kind, year, emp) {
    if (kind === 'annual') {
        return { from: `${year}-01-01`, to: `${year}-12-31`, n1Start: `${year}-07-01`, n1End: `${year}-07-10`, n2Due: `${year}-10-31` };
    }
    const ann = lvpAddMonths(emp.hireDate, 12);          // 입사 1년 되는 날 (이날 월차 소멸)
    const to = lvpAddDays(ann, -1);
    const n1Start = lvpAddMonths(ann, -3), e1Start = lvpAddMonths(ann, -1);
    return {
        from: emp.hireDate, to, ann,
        n1Start, n1End: lvpAddDays(n1Start, 9), n2Due: lvpAddMonths(to, -1),
        e1Start, e1End: lvpAddDays(e1Start, 4), e2Due: lvpAddDays(to, -10)
    };
}

function lvpEmpRequests(emp) {
    return leaveAdminRequests.filter(({ data }) => data.employeeName === emp.name && data.employeePhone === emp.phoneLast4);
}
function lvpUsedLogs(reqs, filter) {
    let s = 0;
    reqs.forEach(({ data }) => {
        if (!ACTIVE_STATUSES.includes(data.status) || !isDeductible(data)) return;
        (data.detailLogs || []).forEach(l => { if (filter(l.date)) s += l.days || 0; });
    });
    return s;
}
function lvpActive(emp, from) {
    return isLeaveTarget(emp) && /^\d{4}-\d{2}-\d{2}$/.test(emp.hireDate || '') && !(emp.resignDate && emp.resignDate < from);
}

function lvpBuildRows(year) {
    const pickName = document.getElementById('leave-search-name')?.value || '';
    const pickDept = document.getElementById('leave-search-dept')?.value || '';
    const emps = leaveAdminEmployees.filter(e => (!pickName || e.name === pickName) && (!pickDept || (e.department || '').trim() === pickDept));
    const annual = [], monthly = [];
    emps.forEach(emp => {
        const reqs = lvpEmpRequests(emp);
        const hireYear = Number((emp.hireDate || '').slice(0, 4));
        // ① 1년 이상: 그해 1/1에 년차(또는 비례 연차)가 생긴 사람
        if (lvpActive(emp, `${year}-07-01`) && year >= hireYear + 1) {
            const detail = calcLeaveDetail(emp.hireDate, year, reqs, `${year}-12-31`);
            const yearly = detail.parts.find(p => p.label === '연차' || p.label.startsWith('비례'));
            if (yearly) {
                const otherAvail = detail.yearTotal - yearly.days;   // 같은 해 월차(남은 것 포함) - 먼저 쓴 것으로 봄
                const usedAll = lvpUsedLogs(reqs, d => d.startsWith(String(year)));
                const used = Math.max(0, usedAll - otherAvail);
                annual.push({ kind: 'annual', emp, sch: lvpSchedule('annual', year), granted: yearly.days, used, remain: Math.max(0, yearly.days - used) });
            }
        }
        // ② 1년 미만 월차: 1차 촉구 시작일이 이 연도에 있는 사람
        if (/^\d{4}-\d{2}-\d{2}$/.test(emp.hireDate || '')) {
            const sch = lvpSchedule('monthly', year, emp);
            if (sch.n1Start.startsWith(String(year)) && lvpActive(emp, sch.n1Start)) {
                const dates = leaveMonthlyDates(emp.hireDate);
                const used = Math.min(11, lvpUsedLogs(reqs, d => d >= emp.hireDate && d < sch.ann));
                const atN1 = dates.filter(d => d <= sch.n1Start).length;   // 1차 촉구 때까지 생긴 월차
                const n1Days = Math.max(0, atN1 - used);
                monthly.push({ kind: 'monthly', emp, sch, granted: 11, used, remain: Math.max(0, 11 - used), n1Days, extraDays: Math.max(0, 11 - used - n1Days) });
            }
        }
    });
    const byRemain = (a, b) => b.remain - a.remain || (a.emp.name || '').localeCompare(b.emp.name || '', 'ko');
    return { annual: annual.sort(byRemain), monthly: monthly.sort((a, b) => a.sch.n1Start.localeCompare(b.sch.n1Start) || byRemain(a, b)) };
}

// -----------------------------------------------------------------
// 단계별 상태 (기록 + 오늘 날짜)
// -----------------------------------------------------------------
// 관리자 기록 + 직원 수신함 기록(보냄·확인·계획 제출)을 합쳐서 봄
function lvpRec(row, year) {
    const rec = { ...(lvpRecords[lvpDocId(year, row.kind, row.emp)] || {}) };
    ['n1', 'n2', 'e1', 'e2'].forEach(step => {
        const n = lvpNotices[lvnId(year, row.kind, step, row.emp)];
        if (!n) return;
        const s = { ...(rec[step] || {}) };
        s.date = s.date || n.issueDate;
        if (n.confirmedAt) s.signed = true;
        s.online = { read: lvpTsYmd(n.readAt), confirmed: lvpTsYmd(n.confirmedAt) };
        rec[step] = s;
        if (step === 'n1' && n.plan) rec.plan = { date: lvpTsYmd(n.plan.submittedAt), dates: (n.plan.items || []).map(x => `${x.date}${x.type !== 'full' ? ' 반' : ''}`).join('\n'), online: true };
    });
    return rec;
}

function lvpStatus(row, rec) {
    const t = lvpToday(), sch = row.sch;
    const n1 = rec.n1 || {}, plan = rec.plan || {}, n2 = rec.n2 || {};
    const n1Days = n1.date ? Number(n1.days ?? row.remain) : (row.kind === 'monthly' ? row.n1Days : row.remain);
    const planList = lvpParseDates(plan.dates, Number(sch.to.slice(0, 4)));
    const planDays = lvpDatesDays(planList);
    const planDue = n1.date ? lvpAddDays(n1.date, 10) : '';
    const s = {};
    if (row.remain <= 0 && !n1.date) { s.none = true; return s; }
    // 전달 완료 = 수신함으로 보냈거나, 인쇄본에 직원 서명을 받은 것 (인쇄만 해 둔 건 아직 전달 전 → 2단계 안 넘어감)
    const delivered = !!(n1.date && (n1.online || n1.signed));
    // 1차 촉구
    const onl = x => x.online.confirmed ? '확인함' : x.online.read ? '열람 · 확인 전' : '안 읽음';
    if (n1.date) s.n1 = n1.online ? { cls: n1.signed ? 'ok' : 'warn', text: `📨 ${lvpMD(n1.date)} 보냄 · ${onl(n1)}` } : (n1.signed ? { cls: 'ok', text: `🖨 ${lvpMD(n1.date)} 인쇄 전달 · 서명` } : { cls: 'now', text: `🖨 ${lvpMD(n1.date)} 인쇄만 함 · 보내거나 서명 받기` });
    else if (t > sch.n1End) s.n1 = { cls: 'bad', text: `기한 지남 (${lvpMD(sch.n1End)})` };
    else if (t >= sch.n1Start) s.n1 = { cls: 'now', text: `지금 전달 (~${lvpMD(sch.n1End)})` };
    else s.n1 = { cls: 'wait', text: `${lvpMD(sch.n1Start)}~${lvpMD(sch.n1End)}` };
    // 직원 사용 계획
    if (plan.date) s.plan = { cls: planDays >= n1Days ? 'ok' : 'warn', text: `${lvpMD(plan.date)} ${plan.online ? '제출' : '받음'} · ${formatDays(planDays)}일${planDays < n1Days ? ` (${formatDays(n1Days - planDays)}일 모자람)` : ''}` };
    else if (!delivered) s.plan = { cls: 'off', text: '-' };
    else if (t > planDue) s.plan = { cls: 'bad', text: `미제출 (${lvpMD(planDue)} 지남)` };
    else s.plan = { cls: 'now', text: `기다리는 중 (~${lvpMD(planDue)})` };
    // 2차 지정 통보 (계획이 남은 일수를 다 채우면 필요 없음)
    const needN2 = delivered && (plan.date ? planDays < n1Days : t > planDue);
    if (n2.date) s.n2 = n2.online ? { cls: n2.signed ? 'ok' : 'warn', text: `📨 ${lvpMD(n2.date)} 보냄 · ${onl(n2)}` } : { cls: n2.signed ? 'ok' : 'warn', text: `🖨 ${lvpMD(n2.date)} 인쇄 통보${n2.signed ? ' · 서명' : ' · 서명 전'}` };
    else if (plan.date && !needN2) s.n2 = { cls: 'off', text: '필요 없음' };
    else if (!needN2) s.n2 = { cls: 'off', text: `-` };
    else if (t > sch.n2Due) s.n2 = { cls: 'bad', text: `기한 지남 (${lvpMD(sch.n2Due)})` };
    else s.n2 = { cls: 'now', text: `지금 통보 (~${lvpMD(sch.n2Due)})` };
    // 전체: 1차 서명 + (계획으로 다 채움 또는 2차 서명)
    const done = n1.date && n1.signed && ((plan.date && !needN2) || (n2.date && n2.signed));
    s.all = done ? { cls: 'ok', text: '완료' } : delivered ? { cls: 'now', text: '진행 중' } : { cls: 'wait', text: n1.date ? '전달 전' : '시작 전' };
    if (row.kind === 'monthly' && row.extraDays > 0) {
        const e1 = rec.e1 || {}, e2 = rec.e2 || {};
        s.extra = e1.date ? `추가 ${formatDays(row.extraDays)}일: ${lvpMD(e1.date)} 촉구${e2.date ? ` · ${lvpMD(e2.date)} 통보` : ''}`
            : `추가 ${formatDays(row.extraDays)}일: ${lvpMD(row.sch.e1Start)}~${lvpMD(row.sch.e1End)} 촉구`;
        if (done && !e1.date) s.all = { cls: 'now', text: '추가분 남음' };
    }
    return s;
}

// -----------------------------------------------------------------
// 화면
// -----------------------------------------------------------------
function loadLeavePromotions(force) {
    if (lvpLoaded && !force) return Promise.resolve();
    return Promise.all([db.collection(LVP_COL).get(), db.collection(LVN_COL).get()]).then(([snap, nsnap]) => {
        lvpRecords = {};
        snap.docs.forEach(d => { lvpRecords[d.id] = d.data(); });
        lvpNotices = {};
        nsnap.docs.forEach(d => { lvpNotices[d.id] = d.data(); });
        lvpLoaded = true;
    }).catch(err => {
        console.error('사용촉진 기록 불러오기 실패:', err);
        const box = document.getElementById('lvp-body');
        if (box) box.innerHTML = `<div class="pay-note warn">사용촉진 기록을 불러오지 못했어요. Firebase 콘솔에서 보안 규칙(leave_promotions)을 게시했는지 확인해 주세요.<br><small>${lvpEsc(err.message)}</small></div>`;
        throw err;
    });
}

function renderLeavePromote() {
    const box = document.getElementById('lvp-body');
    if (!box || document.getElementById('lv-panel-promote').style.display === 'none') return;
    const year = Number(document.getElementById('leave-year-select').value);
    loadLeavePromotions().then(() => {
        lvpRows = lvpBuildRows(year);
        const t = lvpToday(), sch = lvpSchedule('annual', year);
        const stage = (from, to, label) => {
            const cls = t > to ? 'past' : t >= from ? 'now' : 'next';
            const tag = t > to ? '지남' : t >= from ? '진행 중' : `D-${lvpDiff(t, from)}`;
            return `<div class="lvp-stage ${cls}"><b>${label}</b><span>${from === to ? lvpKDate(to) + '까지' : `${lvpMD(from)} ~ ${lvpMD(to)}`}</span><em>${tag}</em></div>`;
        };
        const pending1 = lvpRows.annual.filter(r => r.remain > 0 && !lvpRec(r, year).n1?.date).length;
        // 탭마다 '지금 할 일·기한 지남' 인원 표시
        const todo = rows => rows.filter(r => { const s = lvpStatus(r, lvpRec(r, year)); return !s.none && [s.n1, s.plan, s.n2].some(c => c && (c.cls === 'now' || c.cls === 'bad')); }).length;
        const tab = (k, label) => {
            const n = todo(lvpRows[k]);
            return `<button type="button" class="${lvpKindTab === k ? 'on' : ''}" onclick="switchLeavePromoteKind('${k}')">${label} <small>${lvpRows[k].length}명</small>${n ? `<em>${n}</em>` : ''}</button>`;
        };
        const tabs = `<div class="lvp-kind-tabs">${tab('annual', '👤 1년 이상 근무자')}${tab('monthly', '🌱 1년 미만 근무자 (월차)')}</div>`;
        if (lvpKindTab === 'monthly') {
            box.innerHTML = `${tabs}
            <div class="pay-note">
                1년 미만 근무자의 월차는 <b>입사 1년 되는 날 소멸</b>되므로 사람마다 일정이 다릅니다 (근로기준법 제61조 제2항).<br>
                ① 1년 되기 3개월 전 기준 10일 안 1차 촉구 → ② 직원이 10일 안에 사용 계획 → ③ 1년 되기 1개월 전까지 지정 통보 · 1차 촉구 뒤 새로 생긴 월차는 1개월 전 기준 5일 안 촉구, 10일 전까지 지정 통보
            </div>
            <div class="lvp-head"><h3>1차 촉구가 ${year}년에 있는 사람 <small>1차 촉구일 빠른 순</small></h3><span class="lvp-head-btns"><button class="pay-btn sm blue" onclick="printLeavePromoteBulk('monthly', 'n1')" ${lvpRows.monthly.some(r => r.remain > 0) ? '' : 'disabled'}>📄 1차 촉구서 한꺼번에</button></span></div>
            ${lvpTableHtml(lvpRows.monthly, year, 'monthly')}
            <small class="lvp-foot">결재 대기 중인 신청도 사용으로 셉니다.</small>`;
            return;
        }
        box.innerHTML = `${tabs}
            <div class="lvp-timeline">
                <div class="lvp-tl-title">${year}년 1년 이상 근무자 일정 <small>근로기준법 제61조 제1항</small></div>
                ${stage(sch.n1Start, sch.n1End, '① 1차 촉구')}
                <div class="lvp-arrow">→</div>
                <div class="lvp-stage plain"><b>② 직원 사용 계획</b><span>받은 날부터 10일 안</span></div>
                <div class="lvp-arrow">→</div>
                ${stage(`${year}-07-11`, sch.n2Due, '③ 2차 지정 통보')}
            </div>
            <div class="pay-note">
                회사가 ①~③을 서면으로 다 하면, 직원이 끝내 안 쓴 연차는 <b>돈으로 주지 않아도 됩니다</b>. 촉구서·통보서는 인쇄해서 직원 서명을 받고, 전달한 날과 서명 여부를 [기록]에 남겨 주세요.
                ${t > sch.n1End && year === new Date().getFullYear() && pending1 > 0 ? `<br><b style="color:#c92a2a;">${year}년 1차 촉구 기한(${lvpMD(sch.n1End)})이 지나 올해는 적용할 수 없어요. 내년 7월부터 쓰면 됩니다.</b>` : ''}
            </div>

            <div class="lvp-head">
                <h3>${year}년 년차 기준 <small>남은 일수 많은 순</small></h3>
                <span class="lvp-head-btns"><button class="pay-btn sm blue" onclick="printLeavePromoteBulk('annual', 'n1')" ${lvpRows.annual.some(r => r.remain > 0) ? '' : 'disabled'}>📄 1차 촉구서 한꺼번에</button></span>
            </div>
            ${lvpTableHtml(lvpRows.annual, year, 'annual')}
            <small class="lvp-foot">입사 다음 해는 비례 연차와 남은 월차가 섞여 있어, 월차를 먼저 쓴 것으로 보고 년차 남은 일수를 계산합니다. · 결재 대기 중인 신청도 사용으로 셉니다.</small>
        `;
    }).catch(() => {});
}

// 1년 이상 / 1년 미만 탭 (새로고침해도 기억)
let lvpKindTab = recallAdminView('leavePromoteKind') === 'monthly' ? 'monthly' : 'annual';
function switchLeavePromoteKind(k) {
    lvpKindTab = k;
    rememberAdminView('leavePromoteKind', k);
    renderLeavePromote();
}

function lvpTableHtml(rows, year, kind) {
    if (!rows.length) return `<div class="lvp-empty">${kind === 'annual' ? `${year}년 대상자가 없습니다.` : `${year}년에 1차 촉구할 1년 미만 근무자가 없습니다.`}</div>`;
    // 사람마다 카드 한 줄: 왼쪽 작은 정보 / 가운데 ①→②→③ 진행바(강조) / 오른쪽 상태·버튼
    const ICON = { ok: '✓', warn: '!', bad: '!', now: '', wait: '', off: '' };
    const node = (no, label, c, lineDone) => {
        const cls = c ? c.cls : 'off';
        const [main, ...rest] = (c ? c.text : '-').split(/ · | \(/);
        const sub = rest.length ? rest.join(' · ').replace(/\)$/, '') : '';
        return `${lineDone === null ? '' : `<div class="lvp-line ${lineDone ? 'done' : ''}"></div>`}
            <div class="lvp-node ${cls}">
                <div class="lvp-dot">${ICON[cls] || no}</div>
                <div class="lvp-node-label">${label}</div>
                <div class="lvp-node-text">${main}${sub ? `<small>${sub}</small>` : ''}</div>
            </div>`;
    };
    const done = c => c && (c.cls === 'ok' || c.cls === 'warn');
    return `<div class="lvp-cards">${rows.map((r, i) => {
        const s = lvpStatus(r, lvpRec(r, year));
        const meta = [r.emp.department, r.emp.position].filter(Boolean).join(' · ');
        const facts = kind === 'annual'
            ? `입사 ${r.emp.hireDate} · 년차 ${formatDays(r.granted)}일 · 사용 ${formatDays(r.used)}일`
            : `입사 ${r.emp.hireDate} → 1년 ${r.sch.ann} · 사용 ${formatDays(r.used)}일`;
        const info = `<div class="lvp-info">
                <div><b>${lvpEsc(r.emp.name)}</b> <span>${lvpEsc(meta)}</span></div>
                <small>${facts}</small>
                <div class="lvp-left ${r.remain > 0 ? '' : 'zero'}">남은 ${formatDays(r.remain)}일${kind === 'monthly' && r.extraDays > 0 ? ` <small>(1차 ${formatDays(r.n1Days)} + 추가 ${formatDays(r.extraDays)})</small>` : ''}</div>
            </div>`;
        if (s.none) return `<div class="lvp-card none">${info}<div class="lvp-steps lvp-muted">다 써서 촉구할 필요 없음</div><div class="lvp-side"><span class="lvp-chip off">대상 아님</span></div></div>`;
        return `<div class="lvp-card ${s.all.cls}" onclick="openLeavePromote('${kind}', ${i})" title="눌러서 기록 · 인쇄">
            ${info}
            <div class="lvp-steps-wrap">
                <div class="lvp-steps">
                    ${node(1, '1차 촉구', s.n1, null)}
                    ${node(2, '사용 계획', s.plan, done(s.n1))}
                    ${node(3, '2차 지정 통보', s.n2, done(s.plan))}
                </div>
                ${s.extra ? `<div class="lvp-extra">➕ ${s.extra}</div>` : ''}
            </div>
            <div class="lvp-side">
                <span class="lvp-chip ${s.all.cls} big">${s.all.cls === 'ok' ? '✅ ' : ''}${s.all.text}</span>
                <button class="pay-btn sm" onclick="event.stopPropagation(); openLeavePromote('${kind}', ${i})">기록 · 인쇄</button>
            </div>
        </div>`;
    }).join('')}</div>`;
}

// -----------------------------------------------------------------
// 기록 창 (단계별 전달일 · 서명 · 날짜 목록 → 저장 / 인쇄)
// -----------------------------------------------------------------
function openLeavePromote(kind, idx) {
    const row = lvpRows[kind][idx];
    if (!row) return;
    const year = Number(document.getElementById('leave-year-select').value);
    lvpCurrent = { kind, row, year, idx };
    const rec = lvpRec(row, year), sch = row.sch;
    const n1 = rec.n1 || {}, plan = rec.plan || {}, n2 = rec.n2 || {}, e1 = rec.e1 || {}, e2 = rec.e2 || {};
    const defDays = kind === 'monthly' ? row.n1Days : row.remain;
    const step = (key, title, sub, body, printKey) => `
        <div class="lvp-step">
            <div class="lvp-step-head"><b>${title}</b><small>${sub}</small>${printKey ? `<button class="pay-btn sm blue" onclick="sendLeavePromoteOne('${printKey}')" title="직원 수신함으로 보내기 (로그인하면 알림)">📨 ${lvpNotices[lvnId(year, kind, printKey, row.emp)] ? '다시 보내기' : '보내기'}</button><button class="pay-btn sm" onclick="printLeavePromoteOne('${printKey}')">🖨 인쇄</button>` : ''}</div>
            ${printKey ? lvpOnlineLine(lvpNotices[lvnId(year, kind, printKey, row.emp)]) : ''}
            ${body}
        </div>`;
    const dateIn = (id, v, label = '전달한 날') => `<label>${label} <input type="date" id="${id}" value="${v || ''}"></label>`;
    const signIn = (id, v) => `<label class="lvp-chk"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> 직원 서명 받음</label>`;
    const datesIn = (id, v, ph) => `<textarea id="${id}" rows="5" placeholder="${ph}">${lvpEsc(v || '')}</textarea>`;
    const datesPh = `한 줄에 하루씩 (예: ${sch.to.slice(0, 4)}-11-03 / 11/04 / 11/05 반)`;

    let html = `
        <div class="lvp-who">
            <b>${lvpEsc(row.emp.name)}</b> ${lvpEsc([row.emp.department, row.emp.position].filter(Boolean).join(' · '))}
            <span>입사 ${row.emp.hireDate} · ${kind === 'annual' ? `${year}년 년차 ${formatDays(row.granted)}일` : `월차 (~${sch.to})`} · 사용 ${formatDays(row.used)}일 · <b>남은 ${formatDays(row.remain)}일</b></span>
        </div>`;
    html += step('n1', '① 1차 촉구서', `기한 ${lvpMD(sch.n1Start)} ~ ${lvpMD(sch.n1End)} · 남은 일수를 알리고 10일 안에 사용 계획을 내라고 촉구`,
        `<div class="lvp-row">${dateIn('lvp-n1-date', n1.date || '')}<label>알릴 남은 일수 <input type="number" id="lvp-n1-days" step="0.5" min="0" value="${n1.days ?? defDays}" style="width: 80px;"> 일</label>${signIn('lvp-n1-signed', n1.signed)}</div>
        <div class="lvp-row" style="margin-top: 10px;"><label class="lvp-chk"><input type="checkbox" id="lvp-n1-rec" ${n1.rec === false ? '' : 'checked'}> 계획서에 회사 추천일 미리 채우기 <small style="color:#999;">(직원이 고쳐서 제출 · 비워 두면 보내기·인쇄할 때 자동으로 채움)</small></label><button type="button" class="pay-btn sm" onclick="lvpRecommend('n1')">✨ 자동 추천</button></div>
        ${datesIn('lvp-n1-recdates', n1.recDates, '회사 추천일 (참고용) - ' + datesPh)}`, 'n1');
    html += step('plan', '② 직원 사용 계획', '직원이 촉구서를 받은 날부터 10일 안에 낸 사용 예정일',
        `${plan.online ? '<div class="lvp-online">📝 직원이 수신함에서 제출했어요 · 그 날짜로 연차 신청(결재 대기)이 자동으로 만들어졌어요</div>' : ''}<div class="lvp-row">${dateIn('lvp-plan-date', plan.date, '받은 날')}<button type="button" class="pay-btn sm" onclick="lvpImportPlan()" title="1차 촉구서를 전달한 날 이후에 직원이 사이트에서 낸 연차 신청 날짜를 가져와요">📥 연차 신청에서 가져오기</button><button type="button" class="pay-btn sm" onclick="lvpPlanFromRec()" title="직원이 회사 추천일대로 쓰겠다고 한 경우">👍 추천일대로 받음</button></div>${datesIn('lvp-plan-dates', plan.dates, datesPh)}<small id="lvp-plan-sum" class="lvp-sum"></small>`);
    html += step('n2', '③ 2차 지정 통보서', `기한 ${lvpKDate(sch.n2Due)}까지 · 계획을 안 냈거나 모자란 일수만큼 회사가 날짜를 정해 통보`,
        `<div class="lvp-row">${dateIn('lvp-n2-date', n2.date)}${signIn('lvp-n2-signed', n2.signed)}<button type="button" class="pay-btn sm" onclick="lvpRecommend('n2')" title="모자란 일수만큼 ① 연휴 사이·앞뒤 평일 ② 금·월 ③ 나머지 평일 순으로 채워요">✨ 자동 추천</button></div>${datesIn('lvp-n2-dates', n2.dates, '회사가 정한 사용일 - ' + datesPh)}<small id="lvp-n2-sum" class="lvp-sum"></small>`, 'n2');
    if (kind === 'monthly' && row.extraDays > 0) {
        html += `<div class="lvp-sep">1차 촉구 뒤에 생긴 월차 ${formatDays(row.extraDays)}일 (제61조 제2항 단서)</div>`;
        html += step('e1', '④ 추가분 촉구서', `기한 ${lvpMD(sch.e1Start)} ~ ${lvpMD(sch.e1End)} (5일 안)`,
            `<div class="lvp-row">${dateIn('lvp-e1-date', e1.date)}<label>알릴 일수 <input type="number" id="lvp-e1-days" step="0.5" min="0" value="${e1.days ?? row.extraDays}" style="width: 80px;"> 일</label>${signIn('lvp-e1-signed', e1.signed)}</div>`, 'e1');
        html += step('e2', '⑤ 추가분 지정 통보서', `기한 ${lvpKDate(sch.e2Due)}까지`,
            `<div class="lvp-row">${dateIn('lvp-e2-date', e2.date)}${signIn('lvp-e2-signed', e2.signed)}<button type="button" class="pay-btn sm" onclick="lvpRecommend('e2')">✨ 자동 추천</button></div>${datesIn('lvp-e2-dates', e2.dates, '회사가 정한 사용일 - ' + datesPh)}`, 'e2');
    }
    html += `<label class="lvp-memo">메모 <input type="text" id="lvp-memo" value="${lvpEsc(rec.memo || '')}" placeholder="예) 7/3 대면 전달, 사본 보관"></label>`;
    document.getElementById('lvp-modal-body').innerHTML = html;
    ['lvp-plan-dates', 'lvp-n2-dates', 'lvp-n1-days'].forEach(id => document.getElementById(id)?.addEventListener('input', lvpUpdateSums));
    lvpUpdateSums();
    document.getElementById('lvp-modal').style.display = 'flex';
}

function closeLeavePromote() { document.getElementById('lvp-modal').style.display = 'none'; }

// 날짜 목록 아래 "n일 · 남은 m일" 안내
function lvpUpdateSums() {
    if (!lvpCurrent) return;
    const y = Number(lvpCurrent.row.sch.to.slice(0, 4));
    const need = Number(document.getElementById('lvp-n1-days')?.value || 0);
    const plan = lvpParseDates(document.getElementById('lvp-plan-dates')?.value, y);
    const n2 = lvpParseDates(document.getElementById('lvp-n2-dates')?.value, y);
    const p = lvpDatesDays(plan), q = lvpDatesDays(n2);
    const ps = document.getElementById('lvp-plan-sum'), ns = document.getElementById('lvp-n2-sum');
    if (ps) ps.innerHTML = plan.length ? `${formatDays(p)}일 · ${p >= need ? '<b class="ok">남은 일수를 다 채움 → 2차 통보 필요 없음</b>' : `<b class="bad">${formatDays(need - p)}일 모자람 → 2차 통보 필요</b>`}` : '';
    if (ns) ns.innerHTML = n2.length ? `${formatDays(q)}일 지정${plan.length ? ` (계획 ${formatDays(p)}일 + 지정 ${formatDays(q)}일 = ${formatDays(p + q)}일 / ${formatDays(need)}일)` : ''}` : '';
}

function lvpReadForm() {
    const v = id => document.getElementById(id)?.value?.trim() || '';
    const c = id => !!document.getElementById(id)?.checked;
    const num = id => { const x = parseFloat(v(id)); return isNaN(x) ? null : x; };
    const rec = {
        n1: { date: v('lvp-n1-date'), days: num('lvp-n1-days'), signed: c('lvp-n1-signed'), rec: c('lvp-n1-rec'), recDates: v('lvp-n1-recdates') },
        plan: { date: v('lvp-plan-date'), dates: v('lvp-plan-dates') },
        n2: { date: v('lvp-n2-date'), dates: v('lvp-n2-dates'), signed: c('lvp-n2-signed') },
        memo: v('lvp-memo')
    };
    if (document.getElementById('lvp-e1-date')) {
        rec.e1 = { date: v('lvp-e1-date'), days: num('lvp-e1-days'), signed: c('lvp-e1-signed') };
        rec.e2 = { date: v('lvp-e2-date'), dates: v('lvp-e2-dates'), signed: c('lvp-e2-signed') };
    }
    return rec;
}

// 한 사람 기록 저장 (rec = 단계별 내용 전체)
function lvpSaveRecord(kind, row, year, rec) {
    const id = lvpDocId(year, kind, row.emp);
    const data = { ...rec, year, kind, name: row.emp.name, phone: row.emp.phoneLast4 || '', updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
    return db.collection(LVP_COL).doc(id).set(data).then(() => { lvpRecords[id] = data; });
}
const lvpSaveFail = err => alert('저장하지 못했어요: ' + err.message + '\n(Firebase 콘솔에서 보안 규칙을 게시했는지 확인해 주세요)');

function saveLeavePromote() {
    if (!lvpCurrent) return;
    const { kind, row, year } = lvpCurrent;
    const rec = lvpReadForm();
    if (rec.n2.date && !rec.n2.dates) { alert('2차 지정 통보서에 회사가 정한 사용일을 적어 주세요.'); return; }
    lvpSaveRecord(kind, row, year, rec).then(() => {
        closeLeavePromote();
        renderLeavePromote();
    }).catch(lvpSaveFail);
}

// 📥 직원 사용 계획 = 1차 촉구서를 전달한 날 이후에 낸 연차 신청 (대기·승인, 년차·월차) 중 그 뒤 날짜
function lvpImportPlan() {
    if (!lvpCurrent) return;
    const { row } = lvpCurrent;
    const n1 = document.getElementById('lvp-n1-date').value;
    if (!n1) { alert('먼저 ① 1차 촉구서를 전달한 날을 넣어 주세요. (그날 이후에 낸 신청만 가져와요)'); return; }
    const lines = [];
    let firstSubmit = '';
    lvpEmpRequests(row.emp).forEach(({ data }) => {
        if (!ACTIVE_STATUSES.includes(data.status) || !isDeductible(data)) return;
        const sub = data.submittedAt?.toDate ? toYmd(data.submittedAt.toDate()) : '';
        if (sub && sub < n1) return;   // 촉구 전에 낸 신청은 이미 '사용'으로 빠져 있음
        (data.detailLogs || []).forEach(l => {
            if (l.date < n1 || l.date > row.sch.to) return;
            lines.push({ date: l.date, half: (l.days || 1) < 1 });
            if (sub && (!firstSubmit || sub < firstSubmit)) firstSubmit = sub;
        });
    });
    if (!lines.length) { alert(`${lvpMD(n1)} 이후에 낸 연차 신청이 없어요.`); return; }
    const box = document.getElementById('lvp-plan-dates');
    if (box.value.trim() && !confirm('적어 둔 사용 예정일을 연차 신청 날짜로 바꿀까요?')) return;
    lines.sort((a, b) => a.date.localeCompare(b.date));
    box.value = lines.map(x => `${x.date}${x.half ? ' 반' : ''}`).join('\n');
    const pd = document.getElementById('lvp-plan-date');
    if (!pd.value) pd.value = firstSubmit || lvpToday();
    lvpUpdateSums();
}

// ✨ 지정일 자동 추천: 모자란 일수만큼 (계획·이미 낸 신청과 겹치지 않게, 공휴일·주말 빼고)
//    1순위 징검다리(연휴 사이 평일) · 연휴 바로 앞뒤 평일 → 2순위 금·월 → 3순위 나머지 평일 (2·3순위는 남은 기간에 고르게)
function lvpRecommend(step) {
    if (!lvpCurrent) return;
    const { row } = lvpCurrent;
    const y = Number(row.sch.to.slice(0, 4));
    const v = id => document.getElementById(id)?.value || '';
    let need, exclude = [];
    if (step === 'n1') {
        need = Number(v('lvp-n1-days') || 0);
    } else if (step === 'n2') {
        need = Number(v('lvp-n1-days') || 0) - lvpDatesDays(lvpParseDates(v('lvp-plan-dates'), y));
        exclude = lvpParseDates(v('lvp-plan-dates'), y).map(x => x.date);
    } else {
        need = Number(v('lvp-e1-days') || 0);
        exclude = lvpParseDates(v('lvp-n2-dates'), y).map(x => x.date);
    }
    if (need <= 0) { alert('사용 계획으로 남은 일수를 다 채워서 지정할 날이 없어요.'); return; }
    // 이미 낸 연차 신청 날짜도 빼기
    lvpEmpRequests(row.emp).forEach(({ data }) => {
        if (ACTIVE_STATUSES.includes(data.status)) (data.detailLogs || []).forEach(l => exclude.push(l.date));
    });
    const issue = v(`lvp-${step}-date`) || lvpToday();
    const picked = lvpRecommendFor(row, step, issue, need, exclude);
    const start = lvpRecStart(step, issue);
    if (!picked.length) { alert(`${lvpMD(start)} ~ ${lvpMD(row.sch.to)} 사이에 고를 수 있는 평일이 없어요.`); return; }
    const box = document.getElementById(step === 'n1' ? 'lvp-n1-recdates' : `lvp-${step}-dates`);
    if (box.value.trim() && !confirm('적어 둔 날짜를 추천 날짜로 바꿀까요?')) return;
    box.value = lvpRecText(picked);
    if (step === 'n1') document.getElementById('lvp-n1-rec').checked = true;
    if (picked.length < Math.ceil(need)) alert(`남은 기간에 평일이 ${picked.length}일뿐이라 ${formatDays(need)}일을 다 채우지 못했어요.`);
    lvpUpdateSums();
}

// 추천 시작일: 1차는 계획 제출 기한(전달일+10일) 다음 날부터, 2차는 통보한 다음 날부터 (오늘보다 앞이면 내일부터)
function lvpRecStart(step, issue) {
    const base = step === 'n1' ? lvpAddDays(issue, 10) : issue;
    return lvpAddDays(base > lvpToday() ? base : lvpToday(), 1);
}
// 이미 낸 연차 신청 날짜는 빼고 추천
function lvpRecommendFor(row, step, issue, need, exclude = []) {
    const ex = new Set(exclude);
    lvpEmpRequests(row.emp).forEach(({ data }) => {
        if (ACTIVE_STATUSES.includes(data.status)) (data.detailLogs || []).forEach(l => ex.add(l.date));
    });
    return lvpPickDates(lvpRecStart(step, issue), row.sch.to, need, ex);
}
const lvpRecText = picked => picked.map(x => `${x.date}${x.half ? ' 반' : ''}  (${x.tag})`).join('\n');

// 👍 직원이 회사 추천일대로 쓰겠다고 함 → 추천일을 사용 계획으로 복사
function lvpPlanFromRec() {
    const rec = document.getElementById('lvp-n1-recdates').value.trim();
    if (!rec) { alert('① 1차 촉구서에 회사 추천일이 없어요.'); return; }
    const box = document.getElementById('lvp-plan-dates');
    if (box.value.trim() && !confirm('적어 둔 사용 예정일을 추천일로 바꿀까요?')) return;
    box.value = rec;
    const pd = document.getElementById('lvp-plan-date');
    if (!pd.value) pd.value = lvpToday();
    lvpUpdateSums();
}

function lvpPickDates(from, to, need, exclude) {
    const isHol = d => holidays.includes(d);
    // d 바로 앞(dir -1)·뒤(+1)로 이어지는 쉬는 날 묶음: 길이와 공휴일 포함 여부
    const run = (d, dir) => { let x = lvpAddDays(d, dir), n = 0, hol = false; while (isOffDay(x) && n < 15) { if (isHol(x)) hol = true; n++; x = lvpAddDays(x, dir); } return { n, hol }; };
    const cands = [];
    for (let d = from, g = 0; d <= to && g < 400; d = lvpAddDays(d, 1), g++) {
        if (isOffDay(d) || exclude.has(d)) continue;
        const p = run(d, -1), q = run(d, 1), wd = parseYmd(d).getDay();
        let rank, tag;
        if (p.n && q.n && (p.hol || q.hol)) { rank = 0; tag = '징검다리'; }
        else if (p.hol || q.hol) { rank = 1; tag = p.hol ? '연휴 뒤' : '연휴 앞'; }
        else if (wd === 5 || wd === 1) { rank = 2; tag = wd === 5 ? '금요일' : '월요일'; }
        else { rank = 3; tag = '평일'; }
        cands.push({ date: d, rank, tag });
    }
    const total = Math.ceil(need);
    const out = [];
    [0, 1, 2, 3].forEach(rank => {
        const left = total - out.length;
        if (left <= 0) return;
        const pool = cands.filter(c => c.rank === rank);
        if (rank <= 1 || pool.length <= left) out.push(...pool.slice(0, left));
        else for (let i = 0; i < left; i++) out.push(pool[Math.floor((i + 0.5) * pool.length / left)]);   // 고르게
    });
    out.sort((a, b) => a.date.localeCompare(b.date));
    if (out.length === total && need % 1) out[out.length - 1] = { ...out[out.length - 1], half: true };
    return out;
}

// -----------------------------------------------------------------
// 인쇄 (A4 한 장씩 · 촉구서 아래에 직원이 쓰는 사용 계획서 붙임)
// -----------------------------------------------------------------
function lvpSheetHtml(step, row, year, f, opt = {}) {
    const online = !!opt.online;   // 직원 수신함용: 수령 서명란·종이 계획서 대신 화면의 [확인했습니다]·[사용 계획서 작성하기]
    const emp = row.emp, sch = row.sch, monthly = row.kind === 'monthly';
    const isNotice = step === 'n1' || step === 'e1';
    const issue = (f[step] && f[step].date) || lvpToday();
    const days = isNotice ? Number(f[step].days ?? 0) : null;
    const law = monthly ? '근로기준법 제61조 제2항' : '근로기준법 제61조 제1항';
    const periodText = `${lvpKDate(sch.from)} ~ ${lvpKDate(sch.to)}`;
    const title = isNotice ? '연차 유급휴가 사용 촉구서' : '연차 유급휴가 사용 시기 지정 통보서';
    const info = `
        <table class="lv-info">
            <tr><th>소 속</th><td>${lvpEsc(emp.department || '')}</td><th>직 위</th><td>${lvpEsc(emp.position || '')}</td></tr>
            <tr><th>성 명</th><td>${lvpEsc(emp.name)}</td><th>입사일</th><td>${emp.hireDate}</td></tr>
        </table>`;
    let body;
    if (isNotice) {
        const planDue = lvpAddDays(issue, 10);
        const recList = step === 'n1' && f.n1.rec !== false ? lvpParseDates(f.n1.recDates, Number(sch.to.slice(0, 4))) : [];
        body = `
            <table class="lv-num">
                <tr><th>대상 기간</th><th>${monthly ? '발생 월차' : '발생 연차'}</th><th>사용 일수</th><th>미사용 일수</th></tr>
                <tr><td>${periodText}</td><td>${formatDays(step === 'e1' ? days : row.granted)}일</td><td>${step === 'e1' ? '-' : formatDays(row.used) + '일'}</td><td><b>${formatDays(days)}일</b></td></tr>
            </table>
            <p class="lv-text">
                ${step === 'e1' ? '1차 촉구 이후 새로 발생한 연차 유급휴가' : `귀하의 ${monthly ? '입사 후 1년 미만 기간에 발생한 연차 유급휴가(월차)' : `${year}년도 연차 유급휴가`}`} 중 사용하지 않은 일수는 위와 같습니다.
                ${law}에 따라 미사용 휴가의 사용 시기를 정하여 <b>${lvpKDate(planDue)}까지</b>(이 촉구서를 받은 날부터 10일 이내) ${online ? '아래 [사용 계획서 작성하기]에서' : '아래 사용 계획서를 작성해'} 회사에 제출해 주시기 바랍니다.
            </p>
            <p class="lv-text">기한까지 제출하지 않거나 일부만 제출한 경우 회사가 남은 휴가의 사용 시기를 정하여 서면으로 통보하며, 그럼에도 사용하지 않은 휴가는 <b>${lvpKDate(lvpAddDays(sch.to, 1))}에 소멸되고 금전으로 보상하지 않습니다.</b>${online && recList.length ? ' 사용 계획서에는 회사 추천일이 미리 들어가 있으며, 원하는 날짜로 자유롭게 바꿔 제출할 수 있습니다.' : ''}</p>
            ${lvpBottom(issue, emp, online ? '' : '위 촉구서를 받았습니다.')}
            ${online ? '' : `<div class="lv-cut">✂ 절 취 선</div>
            <div class="lv-sub">연차 유급휴가 사용 계획서 <small>(직원 작성 · ${lvpKDate(planDue)}까지 제출)</small></div>
            ${recList.length ? `<div class="lv-rec-pick">아래 날짜는 회사 추천일로 미리 적어 두었습니다. 원하는 날짜로 자유롭게 고쳐 제출하세요.</div>` : ''}
            ${lvpListTable(recList, Math.min(16, Math.max(6, Math.ceil(days) + (Math.ceil(days) % 2))), '사용 예정일')}
            <div class="lv-sign2">제출일　　　　년　　월　　일　　　　제출자　<b>${lvpEsc(emp.name)}</b>　　　　　(서명)</div>`}`;
    } else {
        const list = lvpParseDates(f[step].dates, Number(sch.to.slice(0, 4)));
        const planList = step === 'n2' ? lvpParseDates(f.plan && f.plan.dates, Number(sch.to.slice(0, 4))) : [];
        const notified = Number((step === 'n2' ? f.n1 : f.e1)?.days ?? 0);
        const noticeDate = (step === 'n2' ? f.n1 : f.e1)?.date;
        body = `
            <table class="lv-num">
                <tr><th>대상 기간</th><th>촉구한 미사용 일수</th><th>직원 계획 일수</th><th>회사 지정 일수</th></tr>
                <tr><td>${periodText}</td><td>${formatDays(notified)}일</td><td>${formatDays(lvpDatesDays(planList))}일</td><td><b>${formatDays(lvpDatesDays(list))}일</b></td></tr>
            </table>
            <p class="lv-text">
                회사는 ${noticeDate ? lvpKDate(noticeDate) : '　　　　'}에 귀하에게 미사용 연차 유급휴가의 사용 시기를 정하여 통보하도록 촉구하였으나, 기한까지 ${planList.length ? '일부 휴가에 대해서만' : ''} 사용 시기를 통보받지 못하였습니다.
                이에 ${law}에 따라 남은 휴가의 사용 시기를 아래와 같이 지정하여 통보합니다.
            </p>
            ${lvpListTable(list, 6, '지정 사용일')}
            <p class="lv-text">지정된 날에 휴가를 사용하지 않고 출근하더라도, 사용하지 않은 휴가는 ${lvpKDate(lvpAddDays(sch.to, 1))}에 소멸되며 금전으로 보상하지 않습니다.</p>
            ${lvpBottom(issue, emp, online ? '' : '위 통보서를 받았습니다.')}`;
    }
    return `<div class="lv-page">
        <div class="lv-top"><img src="${new URL(COMPANY_LOGO, location.href).href}" alt="${COMPANY_NAME}" onerror="this.replaceWith(document.createTextNode('${COMPANY_NAME}'))"><span>${law}</span></div>
        <h1>${title}</h1>
        ${info}
        ${body}
    </div>`;
}

// items: [{date, half}] (+ 모자라면 빈 칸을 blank 개까지 채움) → 두 묶음씩 한 줄
function lvpListTable(items, blank, head) {
    const cells = items.map((x, i) => `<td>${i + 1}</td><td>${lvpDateLabel(x)}</td><td>${x.half ? '0.5' : '1'}일</td>`);
    for (let i = cells.length; i < blank; i++) cells.push(`<td>${i + 1}</td><td>　　월　　일 (　)</td><td>　일</td>`);
    if (cells.length % 2) cells.push('<td></td><td></td><td></td>');
    const rows = [];
    for (let i = 0; i < cells.length; i += 2) rows.push(`<tr>${cells[i]}${cells[i + 1]}</tr>`);
    const th = `<th style="width: 7%;">번호</th><th>${head}</th><th style="width: 9%;">일수</th>`;
    return `<table class="lv-plan"><tr>${th}${th}</tr>${rows.join('')}</table>`;
}

function lvpBottom(issue, emp, receiptText) {
    return `
        <div class="lv-issuer">
            <div>${lvpKDate(issue)}</div>
            <div class="lv-co">${COMPANY_NAME} 대표이사　　　　　(인)</div>
        </div>
        ${receiptText ? `<div class="lv-receipt">
            <div>${receiptText}</div>
            <div>년　　　월　　　일</div>
            <div>성명　<b>${lvpEsc(emp.name)}</b>　　　　(서명)</div>
        </div>` : ''}`;
}

function lvpPrint(pagesHtml) {
    const old = document.getElementById('lvp-print-frame');
    if (old) old.remove();
    const frame = document.createElement('iframe');
    frame.id = 'lvp-print-frame';
    frame.style.cssText = 'position: fixed; right: 0; bottom: 0; width: 0; height: 0; border: 0;';
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>연차 사용촉진</title><style>${LVP_PRINT_CSS}</style></head><body>${pagesHtml}</body></html>`);
    doc.close();
    Promise.all(Array.from(doc.images).map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = img.onerror = r; })))
        .then(() => printFrameAndReturnFocus(frame));
}


// -----------------------------------------------------------------
// 단계 준비: 전달한 날이 비어 있으면 오늘, 1차 추천일이 켜져 있고 비어 있으면 자동으로 채움
// -----------------------------------------------------------------
// 기록 창(한 사람): 칸을 채우고 바뀐 게 있으면 저장 → 채운 뒤의 폼 내용
function lvpPrepFormStep(step) {
    const { kind, row, year } = lvpCurrent;
    const dateEl = document.getElementById(`lvp-${step}-date`);
    let changed = false;
    if (dateEl && !dateEl.value) { dateEl.value = lvpToday(); changed = true; }
    const recBox = document.getElementById('lvp-n1-recdates');
    if (step === 'n1' && document.getElementById('lvp-n1-rec')?.checked && recBox && !recBox.value.trim()) {
        const picked = lvpRecommendFor(row, 'n1', dateEl.value, Number(document.getElementById('lvp-n1-days').value || 0));
        if (picked.length) { recBox.value = lvpRecText(picked); changed = true; }
    }
    const f = lvpReadForm();
    return { f, save: changed ? lvpSaveRecord(kind, row, year, f) : Promise.resolve() };
}

// 한꺼번에(여러 사람): 사람마다 1차 내용 준비 → [{ r, f, save }]
function lvpPrepBulkN1(kind, year, rows) {
    const today = lvpToday();
    return rows.map(r => {
        const rec = lvpRecords[lvpDocId(year, kind, r.emp)] || {};
        const n1 = { signed: false, ...(rec.n1 || {}) };
        let changed = false;
        if (!n1.date) { n1.date = today; changed = true; }
        if (n1.days == null) { n1.days = kind === 'monthly' ? r.n1Days : r.remain; changed = true; }
        if (n1.rec !== false && !n1.recDates) {
            const p = lvpRecommendFor(r, 'n1', n1.date, n1.days);
            if (p.length) { n1.rec = true; n1.recDates = lvpRecText(p); changed = true; }
        }
        const { updatedAt, ...rest } = rec;
        return { r, f: { n1 }, save: changed ? lvpSaveRecord(kind, r, year, { ...rest, n1 }) : Promise.resolve() };
    });
}

// 🖨 인쇄 (인쇄하면 전달한 날 오늘로 저장)
function printLeavePromoteOne(step) {
    if (!lvpCurrent) return;
    const f0 = lvpReadForm();
    if ((step === 'n2' || step === 'e2') && !f0[step].dates) {
        if (!confirm('회사가 정한 사용일이 비어 있어요. 날짜 칸을 비운 채로 인쇄할까요?')) return;
    }
    const { f, save } = lvpPrepFormStep(step);
    save.then(() => renderLeavePromote()).catch(lvpSaveFail);
    lvpPrint(lvpSheetHtml(step, lvpCurrent.row, lvpCurrent.year, f));
}

// -----------------------------------------------------------------
// 📨 직원 수신함으로 보내기 (leave_notices · 직원 화면이 로그인 없이 읽으므로 공개 규칙)
//    보낸 순간의 문서(html)를 그대로 남김 · 직원이 연 시각(readAt)·[확인했습니다] 시각(confirmedAt)이 수령 기록
//    1차는 직원이 수신함에서 사용 계획서를 내면 그 날짜로 연차 신청(대기)이 자동으로 만들어짐 (plan)
// -----------------------------------------------------------------
const LVN_COL = 'leave_notices';
let lvpNotices = {};   // id → 보낸 문서
const lvnId = (year, kind, step, emp) => `${year}_${kind}_${step}_${emp.name}_${emp.phoneLast4 || ''}`;
const lvpTsYmd = t => t && t.toDate ? toYmd(t.toDate()) : (typeof t === 'string' ? t : '');
const LVP_STEP_NAME = { n1: '1차 촉구서', n2: '2차 지정 통보서', e1: '추가분 촉구서', e2: '추가분 지정 통보서' };

function lvpNoticeData(step, row, year, f) {
    const sch = row.sch, y = Number(sch.to.slice(0, 4));
    const isNotice = step === 'n1' || step === 'e1';
    const issue = f[step].date || lvpToday();
    return {
        name: row.emp.name, phone: row.emp.phoneLast4 || '', department: row.emp.department || '', position: row.emp.position || '',
        year, kind: row.kind, step,
        title: `연차 유급휴가 ${isNotice ? '사용 촉구서' : '사용 시기 지정 통보서'}${step[0] === 'e' ? ' (추가분)' : ''}`,
        html: lvpSheetHtml(step, row, year, f, { online: true }),
        issueDate: issue, planDue: isNotice ? lvpAddDays(issue, 10) : '',
        periodFrom: sch.from, periodTo: sch.to,
        days: isNotice ? Number(f[step].days ?? 0) : lvpDatesDays(lvpParseDates(f[step].dates, y)),
        recDates: step === 'n1' && f.n1.rec !== false ? lvpParseDates(f.n1.recDates, y) : [],
        dates: isNotice ? [] : lvpParseDates(f[step].dates, y),
        sentAt: firebase.firestore.FieldValue.serverTimestamp(), readAt: null, confirmedAt: null, plan: null
    };
}

function lvpSendNotices(list) {
    return Promise.all(list.map(({ step, row, year, f }) => {
        const id = lvnId(year, row.kind, step, row.emp);
        const data = lvpNoticeData(step, row, year, f);
        return db.collection(LVN_COL).doc(id).set(data).then(() => { lvpNotices[id] = { ...data, sentAt: lvpToday() }; });
    }));
}

function sendLeavePromoteOne(step) {
    if (!lvpCurrent) return;
    const { kind, row, year, idx } = lvpCurrent;
    const f0 = lvpReadForm();
    if ((step === 'n2' || step === 'e2') && !f0[step].dates) { alert('회사가 정한 사용일을 먼저 적어 주세요. (✨ 자동 추천)'); return; }
    const old = lvpNotices[lvnId(year, kind, step, row.emp)];
    if (old && old.plan) { alert('직원이 이미 사용 계획서를 제출해서 다시 보낼 수 없어요.'); return; }
    if (!confirm(old ? `이미 보낸 ${LVP_STEP_NAME[step]}예요. 지금 내용으로 다시 보낼까요?\n(열람·확인 기록은 처음부터 다시 남아요)`
        : `${row.emp.name}님에게 ${LVP_STEP_NAME[step]}를 보낼까요?\n직원이 로그인하면 알림이 뜨고 📬 수신함에서 볼 수 있어요.`)) return;
    const { f, save } = lvpPrepFormStep(step);
    save.then(() => lvpSendNotices([{ step, row, year, f }])).then(() => {
        lvpFlash(`${row.emp.name}님에게 ${LVP_STEP_NAME[step]}를 보냈어요`);
        renderLeavePromote();
        openLeavePromote(kind, idx);
    }).catch(lvpSaveFail);
}

// 기록 창 아래쪽에 잠깐 뜨는 안내
function lvpFlash(msg) {
    let el = document.getElementById('lvp-flash');
    if (!el) { el = document.createElement('div'); el.id = 'lvp-flash'; el.className = 'lvp-flash'; document.body.appendChild(el); }
    el.textContent = '✅ ' + msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 3000);
}

// 보낸 문서 기록 한 줄: 📨 보냄 · 👀 열람 · ✅ 확인 · 📝 계획 제출
function lvpOnlineLine(n) {
    if (!n) return '';
    const parts = [`📨 ${lvpMD(n.issueDate)} 보냄`];
    parts.push(n.readAt ? `👀 ${lvpMD(lvpTsYmd(n.readAt))} 열람` : '<span class="wait">👀 아직 안 읽음</span>');
    if (n.readAt) parts.push(n.confirmedAt ? `✅ ${lvpMD(lvpTsYmd(n.confirmedAt))} 확인` : '<span class="wait">✅ 확인 전</span>');
    if (n.plan) parts.push(`📝 ${lvpMD(lvpTsYmd(n.plan.submittedAt))} 계획 제출 · 연차 신청 ${(n.plan.requestIds || []).length}건 자동 생성`);
    if (n.applied) parts.push(`📝 지정일로 연차 신청 ${(n.applied.requestIds || []).length}건 생성`);
    return `<div class="lvp-online">${parts.join('　·　')}</div>`;
}

// -----------------------------------------------------------------
// 1차 촉구서 한꺼번에: 명단에서 골라 📨 보내기 또는 🖨 인쇄
// -----------------------------------------------------------------
function printLeavePromoteBulk(kind, step) {
    const year = Number(document.getElementById('leave-year-select').value);
    const rows = lvpRows[kind].filter(r => r.remain > 0);
    if (!rows.length) { alert('남은 일수가 있는 직원이 없어요.'); return; }
    let modal = document.getElementById('lvp-bulk-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'lvp-bulk-modal';
        modal.className = 'pay-modal-bg';
        modal.onclick = e => { if (e.target === modal) modal.style.display = 'none'; };
        document.body.appendChild(modal);
    }
    modal.innerHTML = `<div class="pay-modal">
        <div class="mh"><b>📄 1차 촉구서 한꺼번에</b><button class="pay-btn ghost" onclick="document.getElementById('lvp-bulk-modal').style.display='none'">✕</button></div>
        <div class="pay-note">직원을 고르세요. <b>아직 보내지 않은 사람</b>이 미리 선택돼 있어요.<br>
            <b>📨 보내기</b>: 직원이 로그인하면 알림이 뜨고 수신함에서 촉구서를 보고, 사용 계획서를 바로 제출해요 (회사 추천일이 미리 들어감).<br>
            보내거나 인쇄하면 전달한 날이 오늘로 저장됩니다.</div>
        <label class="lvp-bulk-all"><input type="checkbox" id="lvp-bulk-all" onchange="document.querySelectorAll('.lvp-bulk-chk').forEach(c => c.checked = this.checked); lvpBulkCount()"> 전체 선택</label>
        <div class="lvp-bulk-list">${rows.map((r, i) => {
            const n1 = (lvpRecords[lvpDocId(year, kind, r.emp)] || {}).n1 || {};
            const sent = lvpNotices[lvnId(year, kind, 'n1', r.emp)];
            const st = sent ? (sent.plan ? '📝 계획 제출함' : sent.confirmedAt ? '✅ 확인함' : sent.readAt ? '👀 열람함' : '📨 보냄') : n1.date ? `🖨 ${lvpMD(n1.date)} 인쇄 전달 (수신함엔 없음)` : '아직 안 보냄';
            return `<label class="lvp-bulk-item ${sent || n1.date ? 'sent' : ''}">
                <input type="checkbox" class="lvp-bulk-chk" value="${i}" ${sent || n1.date ? '' : 'checked'} onchange="lvpBulkCount()">
                <span class="nm"><b>${lvpEsc(r.emp.name)}</b> <small>${lvpEsc([r.emp.department, r.emp.position].filter(Boolean).join(' · '))}</small></span>
                <span class="rm">남은 ${formatDays(r.remain)}일</span>
                <span class="st">${st}</span>
            </label>`;
        }).join('')}</div>
        <div class="pay-modal-foot">
            <span id="lvp-bulk-cnt" class="sub" style="margin-right: auto; align-self: center;"></span>
            <button class="pay-btn" onclick="document.getElementById('lvp-bulk-modal').style.display='none'">닫기</button>
            <button id="lvp-bulk-print" class="pay-btn" onclick="lvpBulkGo('${kind}', 'print')">🖨 인쇄</button>
            <button id="lvp-bulk-go" class="pay-btn blue" onclick="lvpBulkGo('${kind}', 'send')">📨 보내기</button>
        </div>
    </div>`;
    modal._rows = rows;
    modal.style.display = 'flex';
    lvpBulkCount();
}

function lvpBulkCount() {
    const all = document.querySelectorAll('.lvp-bulk-chk'), on = document.querySelectorAll('.lvp-bulk-chk:checked');
    document.getElementById('lvp-bulk-cnt').textContent = on.length ? `${on.length}명 선택` : '직원을 고르세요';
    document.getElementById('lvp-bulk-go').disabled = !on.length;
    document.getElementById('lvp-bulk-print').disabled = !on.length;
    document.getElementById('lvp-bulk-all').checked = all.length > 0 && on.length === all.length;
}

function lvpBulkGo(kind, mode) {
    const modal = document.getElementById('lvp-bulk-modal');
    const year = Number(document.getElementById('leave-year-select').value);
    let picked = Array.from(document.querySelectorAll('.lvp-bulk-chk:checked')).map(c => modal._rows[Number(c.value)]);
    if (!picked.length) return;
    if (mode === 'send') {
        const locked = picked.filter(r => lvpNotices[lvnId(year, kind, 'n1', r.emp)]?.plan);
        if (locked.length) alert(`이미 계획서를 낸 사람은 빼고 보내요: ${locked.map(r => r.emp.name).join(', ')}`);
        picked = picked.filter(r => !locked.includes(r));
        if (!picked.length) return;
        const again = picked.filter(r => lvpNotices[lvnId(year, kind, 'n1', r.emp)]).length;
        if (!confirm(`${picked.length}명에게 1차 촉구서를 보낼까요?${again ? `\n(그중 ${again}명은 이미 보낸 적이 있어 다시 보내요)` : ''}`)) return;
    }
    const list = lvpPrepBulkN1(kind, year, picked);
    modal.style.display = 'none';
    if (mode === 'print') {
        lvpPrint(list.map(({ r, f }) => lvpSheetHtml('n1', r, year, f)).join(''));
        Promise.all(list.map(x => x.save)).then(() => renderLeavePromote()).catch(lvpSaveFail);
        return;
    }
    Promise.all(list.map(x => x.save))
        .then(() => lvpSendNotices(list.map(({ r, f }) => ({ step: 'n1', row: r, year, f }))))
        .then(() => { lvpFlash(`${list.length}명에게 1차 촉구서를 보냈어요`); renderLeavePromote(); })
        .catch(lvpSaveFail);
}
