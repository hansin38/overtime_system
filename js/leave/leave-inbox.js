// ==========================================
// leave-inbox.js (직원 · 📬 수신함 / 📤 발신함 - 한 페이지, 주소 ?box=out 이면 발신함)
// 📬 수신함: 관리자가 연차 관리 > 📢 사용촉진에서 보낸 촉구서·지정 통보서(leave_notices)
//  - 처음 열면 readAt(열람), [확인했습니다] → confirmedAt(수령 확인)
//  - 1차 촉구서: [사용 계획서 작성하기] → 📤 발신함의 새 메시지(메일 쓰기) 화면
//  - 지정 통보서: [지정일로 연차 신청하기]
// 📤 발신함: 내가 낸 모든 서류 - 연장근무일지 · 연차신청 · 연차 사용 계획서 (제출일 순 · 종류별 거르기 · 결재 상태)
//  - 누르면 서류 양식 그대로 보기 · 수정·회수·결재 요청은 각 화면(연장근무 / 연차신청)에서
//  - 새 메시지: 달력에서 날짜를 눌러 고름 (회사 추천일이 미리 골라져 있음 · 고른 날마다 [전일] 버튼 - 누르면 오전반차 → 오후반차)
//  - 보내면 그 날짜로 연차 신청(결재 대기)이 자동으로 만들어짐 (이어진 평일 한 건 · 반차는 하루씩 따로)
// ==========================================

const firebaseConfig = {
    apiKey: "AIzaSyCpMIytCpZ5F5JRoKABJE7kkgv_RZReFRc",
    authDomain: "hansin-df749.firebaseapp.com",
    projectId: "hansin-df749",
    storageBucket: "hansin-df749.firebasestorage.app",
    messagingSenderId: "908820835514",
    appId: "1:908820835514:web:0e02c604c7cf775d5f2683",
    measurementId: "G-LP10H2WN94"
};
if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

const LVN_COL = 'leave_notices';
const LVI_REASON = '연차 사용 계획 (사용촉진)';
let lviUser = null;
let lviEmp = null;            // 내 사원 정보 (소속·직위)
let lviNotices = [];          // [{ id, data }]
let lviRequests = [];         // 내 연차 신청 [{ id, data }]
let lviOts = [];              // 내 연장근무일지 [{ id, data }]
let lvoFilter = sessionStorage.getItem('lvoFilter') || 'all';   // 발신함 거르기: all | ot | leave | promo
let lvoStage = sessionStorage.getItem('lvoStage') || 'all';     // 결재 상태 거르기: all | wait | done | bad | gray
let lvoSort = sessionStorage.getItem('lvoSort') || 'new';       // 정렬: new 최신순 | old 오래된 순 | stage 상태순(결재 대기 먼저)
let lviOpen = null;           // 보고 있는 문서 { id, data }
let lvoSel = {};              // 새 메시지: 고른 날 { 'YYYY-MM-DD': 'full'|'am'|'pm' }
let lvoMonth = '';            // 새 메시지: 달력에 보이는 달 'YYYY-MM'
let lvoContact = '';

const lviEsc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lviToday = () => toYmd(new Date());
const lviMD = ymd => ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}` : '';
const lviWD = ymd => WEEKDAY_NAMES[parseYmd(ymd).getDay()];
const lviTs = t => t && t.toDate ? toYmd(t.toDate()) : '';
const lviTsFull = t => { if (!t || !t.toDate) return ''; const d = t.toDate(); return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
function lviAddDays(ymd, n) { const d = parseYmd(ymd); d.setDate(d.getDate() + n); return toYmd(d); }
function lviNextWorkday(ymd) { let d = lviAddDays(ymd, 1); for (let i = 0; i < 30 && isOffDay(d); i++) d = lviAddDays(d, 1); return d; }
const lviIsNotice = d => d.step === 'n1' || d.step === 'e1';
const lviSent = d => d.plan || d.applied;   // 발신함에 남는 것

window.addEventListener('DOMContentLoaded', () => {
    try { lviUser = JSON.parse(sessionStorage.getItem('currentUser')); } catch (e) {}
    if (!lviUser || !lviUser.name || !lviUser.phone) {
        alert("로그인 권한이 없습니다. 로그인 페이지로 이동합니다.");
        location.href = '../index.html';
        return;
    }
    document.getElementById('user-display').innerText = `${lviUser.name}(${lviUser.phone})`;
    window.addEventListener('popstate', lviRoute);
    lviLoad().then(lviRoute).catch(() => {});
});

function logoutInboxUser() {
    sessionStorage.removeItem('currentUser');
    location.href = '../index.html';
}

// 주소로 화면 고르기: ?box=in|out & view=문서 & compose=문서
function lviGo(params, replace) {
    const q = new URLSearchParams(params).toString();
    history[replace ? 'replaceState' : 'pushState'](null, '', `${location.pathname}${q ? '?' + q : ''}`);
    lviRoute();
}
function lviRoute() {
    const p = new URLSearchParams(location.search);
    const box = p.get('box') === 'out' ? 'out' : 'in';
    document.getElementById('side-inbox')?.classList.toggle('active', box === 'in');
    document.getElementById('side-outbox')?.classList.toggle('active', box === 'out');
    document.getElementById('lvi-title').innerHTML = box === 'out' ? '📤 발신함' : '📬 수신함';
    document.title = box === 'out' ? '발신함' : '수신함';
    const find = id => lviNotices.find(x => x.id === id);
    if (box === 'out' && p.get('compose') && find(p.get('compose'))) return lvoCompose(find(p.get('compose')));
    if (box === 'out' && p.get('ot')) { const o = lviOts.find(x => x.id === p.get('ot')); if (o) return lvoOtView(o); }
    if (box === 'out' && p.get('leave')) { const l = lviRequests.find(x => x.id === p.get('leave')); if (l) return lvoLeaveView(l); }
    if (p.get('view') && find(p.get('view'))) return box === 'out' ? lvoView(find(p.get('view'))) : lviView(find(p.get('view')));
    return box === 'out' ? lvoList() : lviList();
}

function lviLoad() {
    const q = (col, a, b) => db.collection(col).where(a, '==', lviUser.name).where(b, '==', lviUser.phone).get();
    return Promise.all([q('employees', 'name', 'phoneLast4'), q(LVN_COL, 'name', 'phone'), q('leave_requests', 'employeeName', 'employeePhone'), q('overtime_requests', 'employeeName', 'employeePhone')]).then(([e, n, r, o]) => {
        lviOts = o.docs.map(d => ({ id: d.id, data: d.data() }));
        lviEmp = e.empty ? null : e.docs[0].data();
        lviNotices = n.docs.map(d => ({ id: d.id, data: d.data() }))
            .sort((a, b) => (b.data.issueDate || '').localeCompare(a.data.issueDate || '') || a.data.step.localeCompare(b.data.step));
        lviRequests = r.docs.map(d => ({ id: d.id, data: d.data() }));
        const badge = document.getElementById('inbox-badge');
        if (badge) badge.textContent = countInboxTodo(lviNotices.map(x => x.data)) || '';
    }).catch(err => {
        console.error('수신함 불러오기 실패:', err);
        document.getElementById('lvi-body').innerHTML = `<div class="lvi-empty">수신함을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</div>`;
        throw err;
    });
}

function lviBody(html) { document.getElementById('lvi-body').innerHTML = html; window.scrollTo(0, 0); }

// =================================================================
// 📬 수신함
// =================================================================
function lviState(d) {
    if (!d.readAt) return { cls: 'new', text: '새 문서' };
    if (!d.confirmedAt) return { cls: 'todo', text: '확인 전' };
    const sent = lviSent(d);
    if (sent) { const st = lvoPlanStage(sent); return { cls: st.cls, text: `${d.plan ? '계획서' : '신청'} 보냄 · ${st.text}` }; }
    return lviIsNotice(d) ? { cls: 'todo', text: '계획서 작성 필요' } : { cls: 'done', text: '확인함' };
}

// 메일함처럼: 안 읽은 문서는 굵게 + 파란 점, 읽은 문서는 보통 글씨 · 위쪽 [전체] [안 읽은 문서] [읽은 문서]
let lviFolder = sessionStorage.getItem('lviFolder') || 'all';
function setLviFolder(f) { lviFolder = f; sessionStorage.setItem('lviFolder', f); lviList(); }
function lviList() {
    lviOpen = null;
    if (!lviNotices.length) return lviBody(`<div class="lvi-empty">📭 받은 문서가 없어요.</div>`);
    const unread = lviNotices.filter(n => !n.data.readAt), read = lviNotices.filter(n => n.data.readAt);
    const list = lviFolder === 'unread' ? unread : lviFolder === 'read' ? read : lviNotices;
    const tabs = `<div class="lvi-folders">${[['all', '전체', lviNotices.length], ['unread', '안 읽은 문서', unread.length], ['read', '읽은 문서', read.length]]
        .map(([k, l, c]) => `<button type="button" class="${lviFolder === k ? 'on' : ''}" onclick="setLviFolder('${k}')">${l} <small class="${k === 'unread' && c ? 'hot' : ''}">${c}</small></button>`).join('')}</div>`;
    const ENV_CLOSED = '<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
    const ENV_OPEN = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 10l9-6 9 6v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 10.5l8.5 6 8.5-6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
    const fmt = d => { const t = d.sentAt && d.sentAt.toDate ? d.sentAt.toDate() : null; return t ? `${t.getMonth() + 1}. ${t.getDate()}. ${pad2(t.getHours())}:${pad2(t.getMinutes())}` : `${Number(d.issueDate.slice(5, 7))}. ${Number(d.issueDate.slice(8, 10))}.`; };
    lviBody(tabs + (list.length ? `<div class="lvi-mails">${list.map(({ id, data: d }) => {
        const st = lviState(d), isUnread = !d.readAt;
        const todo = !isUnread && (st.cls === 'todo' || st.cls === 'bad');
        return `<div class="lvi-mail ${isUnread ? 'unread' : 'read'}" onclick="lviGo({ view: '${id}' })">
            <span class="env">${isUnread ? ENV_CLOSED : ENV_OPEN}</span>
            <span class="from">관리자</span>
            <span class="subj"><em>[연차 사용촉진]</em> ${lviEsc(d.title)}${isUnread ? '' : `<small class="${todo ? 'todo' : ''}">· ${st.text}</small>`}</span>
            <span class="date">${fmt(d)}</span>
        </div>`;
    }).join('')}</div>` : `<div class="lvi-empty small">${lviFolder === 'unread' ? '안 읽은 문서가 없어요.' : '읽은 문서가 없어요.'}</div>`));
}

function lviView(n) {
    lviOpen = n;
    const { id, data: d } = n;
    if (!d.readAt) {   // 처음 연 시각 = 열람 기록
        db.collection(LVN_COL).doc(id).update({ readAt: firebase.firestore.FieldValue.serverTimestamp() })
            .then(() => { d.readAt = { toDate: () => new Date() }; if (lviOpen && lviOpen.id === id) lviView(n); })
            .catch(err => console.error('열람 기록 실패:', err));
    }
    let action;
    if (!d.confirmedAt) {
        action = `<div class="lvi-action">
            <p>문서를 끝까지 읽고 <b>[확인했습니다]</b>를 눌러 주세요. 누른 시각이 ${lviIsNotice(d) ? '촉구서' : '통보서'}를 받은 기록으로 남아요.</p>
            <button class="lvi-btn primary" onclick="confirmInboxDoc()">✅ 확인했습니다</button>
        </div>`;
    } else if (lviIsNotice(d)) {
        action = d.plan ? `<div class="lvi-action done">
                <p>📤 ${lviMD(lviTs(d.plan.submittedAt))}에 사용 계획서를 보냈어요.</p>
                <button class="lvi-btn" onclick="lviGo({ box: 'out', view: '${id}' })">📤 발신함에서 보기</button>
            </div>` : `<div class="lvi-action">
                <p>✅ ${lviMD(lviTs(d.confirmedAt))}에 확인했어요. <b>${lviMD(d.planDue)}까지</b> 사용 계획서를 보내 주세요.</p>
                <button class="lvi-btn primary" onclick="lviGo({ box: 'out', compose: '${id}' })">✉️ 사용 계획서 작성하기</button>
            </div>`;
    } else {
        action = d.applied ? `<div class="lvi-action done">
                <p>📤 ${lviMD(lviTs(d.applied.submittedAt))}에 지정일로 연차 신청을 했어요.</p>
                <button class="lvi-btn" onclick="lviGo({ box: 'out', view: '${id}' })">📤 발신함에서 보기</button>
            </div>` : `<div class="lvi-action">
                <p>✅ ${lviMD(lviTs(d.confirmedAt))}에 확인했어요. 회사가 지정한 날로 연차 신청을 만들 수 있어요.</p>
                <div class="lvi-dates">${(d.dates || []).map(x => `<span>${lviMD(x.date)}(${lviWD(x.date)})${x.half ? ' 반차' : ''}</span>`).join('')}</div>
                <button class="lvi-btn primary" onclick="applyDesignatedDates()">📝 지정일로 연차 신청하기</button>
            </div>`;
    }
    // 네이버 메일 읽기 화면처럼: 위 도구 줄 → (노란 안내 줄) → 제목 · 날짜 → 보낸사람/받는사람 → 본문
    const full = t => { const x = t && t.toDate ? t.toDate() : null; return x ? `${x.getFullYear()}. ${x.getMonth() + 1}. ${x.getDate()}. (${WEEKDAY_NAMES[x.getDay()]}) ${pad2(x.getHours())}:${pad2(x.getMinutes())}` : ''; };
    const sent = d.sentAt && d.sentAt.toDate ? full(d.sentAt) : `${d.issueDate.replace(/-/g, '. ')}.`;
    const note = d.plan ? `${full(d.plan.submittedAt)}에 이 문서에 사용 계획서를 보냈습니다.`
        : d.applied ? `${full(d.applied.submittedAt)}에 이 문서의 지정일로 연차 신청을 했습니다.`
        : d.confirmedAt ? `${full(d.confirmedAt)}에 이 문서를 확인했습니다.` : '';
    lviBody(`
        <div class="lvm-bar">
            <button class="lvm-btn" onclick="lviGo({})">← 목록</button>
            ${!d.confirmedAt ? '<button class="lvm-btn" onclick="confirmInboxDoc()">✅ 확인</button>' : ''}
            ${lviIsNotice(d) && d.confirmedAt && !d.plan ? `<button class="lvm-btn" onclick="lviGo({ box: 'out', compose: '${id}' })">✉️ 계획서 쓰기</button>` : ''}
            <span style="flex: 1;"></span>
            <button class="lvm-btn" onclick="printInboxDoc()">🖨 인쇄</button>
        </div>
        ${note ? `<div class="lvm-note">${note}</div>` : ''}
        <div class="lvm-head">
            <h3><em>[연차 사용촉진]</em> ${lviEsc(d.title)}</h3>
            <div class="lvm-date">${sent}</div>
            <div class="lvm-row"><b>보낸사람</b><span>관리자 <small>(주)한신콘설탄트 인사담당</small></span></div>
            <div class="lvm-row"><b>받는사람</b><span>${lviEsc(lviUser.name)}${lviEmp && lviEmp.department ? ` <small>${lviEsc(lviEmp.department)}${lviEmp.position ? ' · ' + lviEsc(lviEmp.position) : ''}</small>` : ''}</span></div>
            ${lviIsNotice(d) ? `<div class="lvm-row"><b>회신기한</b><span>${d.planDue ? d.planDue.replace(/-/g, '. ') + '.' : ''} 까지 사용 계획서 보내기</span></div>` : ''}
        </div>
        <div class="lvm-body">${lviPaperHtml(d)}</div>
        ${action}`);
    lviFitFrames();
}

// 받은 문서 (보낸 그대로의 촉구서·통보서)
function lviPaperHtml(d, small) {
    const doc = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${LVP_PRINT_CSS} html,body{background:#fff} .lv-page{min-height:auto;margin:0 auto}</style></head><body>${d.html || ''}</body></html>`;
    return `<div class="lvi-paper ${small ? 'small' : ''}"><iframe class="lvi-frame" title="${lviEsc(d.title)}" srcdoc="${lviEsc(doc)}"></iframe></div>`;
}
function lviFitFrames() {
    document.querySelectorAll('.lvi-frame').forEach(f => {
        const fit = () => { try { f.style.height = (f.contentDocument.body.scrollHeight + 10) + 'px'; } catch (e) {} };
        f.onload = fit; fit();
    });
}

function confirmInboxDoc() {
    const { id, data: d } = lviOpen;
    db.collection(LVN_COL).doc(id).update({ confirmedAt: firebase.firestore.FieldValue.serverTimestamp() })
        .then(() => { d.confirmedAt = { toDate: () => new Date() }; lviView(lviOpen); })
        .catch(err => alert('확인 기록을 남기지 못했어요: ' + err.message));
}

function printInboxDoc() {
    const f = document.querySelector('.lvi-frame');
    if (f && f.contentWindow) { f.contentWindow.focus(); f.contentWindow.print(); }
}

// =================================================================
// 📤 발신함
// =================================================================
// 만들어진 연차 신청의 결재 상태 요약
function lvoReqSummary(ids) {
    const cnt = {};
    (ids || []).forEach(rid => {
        const r = lviRequests.find(x => x.id === rid);
        const st = r ? lvoStatusText(leaveDisplayStatus(r.data)) : '삭제됨';
        cnt[st] = (cnt[st] || 0) + 1;
    });
    return Object.entries(cnt).map(([k, v]) => `${k} ${v}건`).join(' · ');
}
const lvoStatusText = st => st === '대기' || st === '재전송' ? '결재 대기' : st;
const lvoDays = items => (items || []).reduce((a, x) => a + (x.type === 'full' ? 1 : 0.5), 0);

// 발신함 한 줄 = 서류 하나 { type, at(제출 시각 ms), html }
// 보낸 계획서의 진행 단계: 보냄 → 결재 대기 → 승인 완료 (만들어진 연차 신청들의 결재 상태로 판단)
function lvoPlanStage(s) {
    const sts = (s.requestIds || []).map(rid => { const r = lviRequests.find(x => x.id === rid); return r ? leaveDisplayStatus(r.data) : '삭제됨'; });
    if (!sts.length) return { cls: 'gray', text: '보냄' };
    if (sts.every(x => x === '승인')) return { cls: 'done', text: '승인 완료' };
    if (sts.some(x => x === '반려' || x === '승인취소')) return { cls: 'bad', text: '반려 있음' };
    if (sts.some(x => x === '작성' || x === '삭제됨')) return { cls: 'gray', text: '일부 회수' };
    const ok = sts.filter(x => x === '승인').length;
    return { cls: 'todo', text: ok ? `결재 중 (${ok}/${sts.length} 승인)` : '결재 대기' };
}
function lvoStageChip(s) {
    const st = lvoPlanStage(s);
    return `<span class="lvo-stage"><span class="sent">✓ 보냄</span><span class="arrow">→</span><span class="lvi-chip ${st.cls}">${st.text}</span></span>`;
}

function lvoRows() {
    const ms = t => t && t.toDate ? t.toDate().getTime() : 0;
    const rows = [];
    // 사용 계획서로 만들어진 연차 신청은 계획서 한 줄 안에 묶어서 보여 줌 (따로 또 나오면 헷갈림)
    const inPlan = new Set();
    lviNotices.forEach(({ data: d }) => { const sd = lviSent(d); if (sd) (sd.requestIds || []).forEach(x => inPlan.add(x)); });
    lviOts.forEach(({ id, data: d }) => rows.push({ type: 'ot', at: ms(d.submittedAt), go: `{ box: 'out', ot: '${id}' }`, icon: '📝',
        title: d.title || '연장근무일지', sub: `연장근무일지 · ${Number(d.totalHours || 0).toFixed(1)}시간 · ${(d.detailLogs || []).length}건`, chip: lvoOtChip(d.status), stage: lvoStageKey(d.status) }));
    lviRequests.filter(({ id }) => !inPlan.has(id)).forEach(({ id, data: d }) => rows.push({ type: 'leave', at: ms(d.submittedAt), go: `{ box: 'out', leave: '${id}' }`, icon: '🏖️',
        title: `${leaveTypeLabel(d)} ${periodSummary(d)}`, sub: `연차신청 · ${formatDays(d.totalDays || 0)}일${d.promotionNotice ? ' · 📢 사용 계획으로 신청' : ''}`, chip: lvoStatusChip(leaveDisplayStatus(d)), stage: lvoStageKey(leaveDisplayStatus(d)) }));
    lviNotices.forEach(({ id, data: d }) => { const s = lviSent(d); if (s) rows.push({ type: 'promo', at: ms(s.submittedAt), go: `{ box: 'out', view: '${id}' }`, icon: '📢',
        title: d.plan ? '연차 사용 계획서' : '연차 신청 (회사 지정일)', sub: `사용촉진 · ${lviMD(lviTs(s.submittedAt))} 보냄 · ${formatDays(lvoDays(s.items))}일 · 연차 신청 ${(s.requestIds || []).length}건 (${lvoReqSummary(s.requestIds)})`, chip: lvoStageChip(s), stage: ({ todo: 'wait', done: 'done', bad: 'bad', gray: 'gray' })[lvoPlanStage(s).cls] }); });
    return rows.sort((x, y) => y.at - x.at);
}
function lvoOtChip(st) {
    const map = { '대기': ['todo', '결재 대기'], '재전송': ['todo', '결재 대기'], '승인': ['done', '승인'], '반송': ['bad', '반송'], '작성': ['gray', '회수함'] };
    const [cls, text] = map[st] || ['gray', st || '-'];
    return `<span class="lvi-chip ${cls}">${text}</span>`;
}
const lvoAt = ms => { if (!ms) return ''; const d = new Date(ms); return `${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '. ' : ''}${d.getMonth() + 1}/${d.getDate()}`; };
// 결재 상태 묶음: 결재 대기·결재 중 / 승인 / 반려·반송 / 회수
function lvoStageKey(st) {
    if (st === '승인') return 'done';
    if (st === '반려' || st === '반송' || st === '승인취소') return 'bad';
    if (st === '작성') return 'gray';
    return 'wait';
}
const LVO_STAGES = [['all', '전체'], ['wait', '결재 대기·중'], ['done', '승인'], ['bad', '반려·반송'], ['gray', '회수']];
const LVO_STAGE_ORDER = { wait: 0, bad: 1, done: 2, gray: 3 };
function setLvoStage(v) { lvoStage = v; sessionStorage.setItem('lvoStage', v); lvoList(); }
function setLvoSort(v) { lvoSort = v; sessionStorage.setItem('lvoSort', v); lvoList(); }
function setLvoFilter(f) { lvoFilter = f; sessionStorage.setItem('lvoFilter', f); lvoList(); }

function lvoList() {
    lviOpen = null;
    const drafts = lviNotices.filter(({ data: d }) => lviIsNotice(d) && d.confirmedAt && !d.plan);
    const all = lvoRows();
    const byType = lvoFilter === 'all' ? all : all.filter(x => x.type === lvoFilter);
    const rows = (lvoStage === 'all' ? byType : byType.filter(x => x.stage === lvoStage)).slice();
    if (lvoSort === 'old') rows.reverse();
    if (lvoSort === 'stage') rows.sort((x, y) => LVO_STAGE_ORDER[x.stage] - LVO_STAGE_ORDER[y.stage] || y.at - x.at);
    const cnt = t => all.filter(x => t === 'all' || x.type === t).length;
    const scnt = k => byType.filter(x => k === 'all' || x.stage === k).length;
    let html = '';
    const ENV_EDIT = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 20h4l10-10-4-4L4 16z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M13.5 6.5l4 4" stroke="currentColor" stroke-width="1.8"/></svg>';
    if (drafts.length) {
        html += `<div class="lvo-section">✏️ 작성할 계획서</div><div class="lvi-mails">` + drafts.map(({ id, data: d }) => `
            <div class="lvi-mail unread" onclick="lviGo({ box: 'out', compose: '${id}' })">
                <span class="env">${ENV_EDIT}</span>
                <span class="from">관리자</span>
                <span class="subj"><em>[연차 사용촉진]</em> 연차 사용 계획서 <small class="todo">· Re: ${lviEsc(d.title)}${localStorage.getItem('lvo_draft_' + id) ? ' · 작성 중' : ' · 작성하기'}</small></span>
                <span class="date">기한 ${lviMD(d.planDue)}</span>
            </div>`).join('') + '</div>';
    }
    html += `<div class="lvo-section lvo-filter-row"><span>📤 제출한 서류</span><div class="lvo-filters">${[['all', '전체'], ['ot', '📝 연장근무'], ['leave', '🏖️ 연차'], ['promo', '📢 사용촉진']]
        .map(([k, l]) => `<button type="button" class="${lvoFilter === k ? 'on' : ''}" onclick="setLvoFilter('${k}')">${l} <small>${cnt(k)}</small></button>`).join('')}</div></div>`;
    html += `<div class="lvo-stage-row"><div class="lvo-stages"><span>결재 상태</span>${LVO_STAGES.map(([k, l]) => `<button type="button" class="st-${k} ${lvoStage === k ? 'on' : ''}" onclick="setLvoStage('${k}')">${l} <small>${scnt(k)}</small></button>`).join('')}</div>
        <select class="lvo-sort" onchange="setLvoSort(this.value)">${[['new', '최신순'], ['old', '오래된 순'], ['stage', '상태순 (결재 대기 먼저)']].map(([k, l]) => `<option value="${k}" ${lvoSort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
    const ENV_SENT = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 11l18-8-8 18-2-8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
    const LABEL = { ot: '연장근무', leave: '연차신청', promo: '연차 사용촉진' };
    const atText = ms => { if (!ms) return ''; const t = new Date(ms); return `${t.getMonth() + 1}. ${t.getDate()}. ${pad2(t.getHours())}:${pad2(t.getMinutes())}`; };
    html += rows.length ? `<div class="lvi-mails">${rows.map(x => `
        <div class="lvi-mail sent" onclick="lviGo(${x.go})">
            <span class="env">${ENV_SENT}</span>
            <span class="from">관리자</span>
            <span class="subj"><em>[${LABEL[x.type]}]</em> ${lviEsc(x.title)} <small class="st-${x.stage}">· ${x.chip.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}</small></span>
            <span class="date">${atText(x.at)}</span>
        </div>`).join('')}</div>` : `<div class="lvi-empty small">${lvoStage === 'all' ? '제출한 서류가 없어요.' : '이 상태의 서류가 없어요.'}</div>`;
    lviBody(html);
}

// 메일 읽기 화면 머리 (수신함·발신함 공용): 도구 줄 → 노란 안내 줄 → [분류] 제목 · 날짜 → 보낸사람/받는사람
const lvmFull = t => { const x = t && t.toDate ? t.toDate() : (t instanceof Date ? t : null); return x ? `${x.getFullYear()}. ${x.getMonth() + 1}. ${x.getDate()}. (${WEEKDAY_NAMES[x.getDay()]}) ${pad2(x.getHours())}:${pad2(x.getMinutes())}` : ''; };
function lvmHead({ back, label, title, date, rows, right, note, buttons }) {
    return `<div class="lvm-bar"><button class="lvm-btn" onclick="${back}">← 목록</button>${buttons || ''}<span style="flex: 1;"></span>${right || ''}</div>
        ${note ? `<div class="lvm-note">${note}</div>` : ''}
        <div class="lvm-head"><h3><em>[${label}]</em> ${title}</h3><div class="lvm-date">${date}</div>
            ${rows.map(([k, v]) => `<div class="lvm-row"><b>${k}</b><span>${v}</span></div>`).join('')}</div>`;
}
const lvmMe = () => `${lviEsc(lviUser.name)}${lviEmp && lviEmp.department ? ` <small>${lviEsc(lviEmp.department)}${lviEmp.position ? ' · ' + lviEsc(lviEmp.position) : ''}</small>` : ''}`;

// 📝 연장근무일지 보기 (연장근무 화면 상세와 같은 양식)
function lvoOtView({ id, data: d }) {
    lviOpen = null;
    lviBody(`
        ${lvmHead({ back: "lviGo({ box: 'out' })", label: '연장근무', title: lviEsc(d.title || '연장근무일지'), date: lvmFull(d.submittedAt), right: lvoOtChip(d.status),
            rows: [['보낸사람', lvmMe()], ['받는사람', '관리자'], ['내용', `연장근무일지 · ${Number(d.totalHours || 0).toFixed(1)}시간 · ${(d.detailLogs || []).length}건`]] })}
        <div class="lvo-doc">${renderOvertimeSheetHtml(d)}</div>
        <div class="lvo-go"><a href="../employee.html">📝 연장근무 화면에서 회수·재작성하기 →</a></div>`);
}

// 🏖️ 연차신청서 보기 (연차신청 화면 상세와 같은 양식)
function lvoLeaveView({ id, data: d }) {
    lviOpen = null;
    const why = [d.rejectReason ? `반려 사유: ${lviEsc(d.rejectReason)}` : '', d.cancelReason ? `승인취소 사유: ${lviEsc(d.cancelReason)}` : ''].filter(Boolean).join('<br>');
    const reason = why ? `<div class="lvo-why">${why}</div>` : '';
    lviBody(`
        ${lvmHead({ back: "lviGo({ box: 'out' })", label: '연차신청', title: `${leaveTypeLabel(d)} ${periodSummary(d)}`, date: lvmFull(d.submittedAt), right: lvoStatusChip(leaveDisplayStatus(d)),
            rows: [['보낸사람', lvmMe()], ['받는사람', '관리자'], ['내용', `${leaveTypeLabel(d)} · ${formatDays(d.totalDays || 0)}일${d.promotionNotice ? ' · 📢 사용 계획으로 신청' : ''}`]] })}
        ${reason}
        <div class="lvo-doc print-paper">${renderLeaveSheetHtml(d, lviRequests)}</div>
        <div class="lvo-go"><a href="leave-apply.html">🏖️ 연차신청 화면에서 결재 요청·회수하기 →</a></div>`);
}

// 보낸 문서 보기
function lvoView(n) {
    lviOpen = n;
    const d = n.data, s = lviSent(d);
    if (!s) return lviGo({ box: 'out' }, true);
    const reqs = (s.requestIds || []).map(rid => lviRequests.find(x => x.id === rid)).filter(Boolean);
    const title = d.plan ? '연차 사용 계획서' : '연차 신청 (회사 지정일)';
    lviBody(`
        ${lvmHead({ back: "lviGo({ box: 'out' })", label: '연차 사용촉진', title: `${title} <span class="re">Re: ${lviEsc(d.title)}</span>`, date: lvmFull(s.submittedAt), right: lvoStageChip(s),
            note: `${lvmFull(s.submittedAt)}에 관리자에게 보냈습니다.`, buttons: '<button class="lvm-btn" onclick="printInboxDoc()">🖨 인쇄</button>',
            rows: [['보낸사람', lvmMe()], ['받는사람', '관리자']] })}
        <div class="lvo-mail lvm-plain">
            <div class="lvo-mail-body lvo-sent-body">
                <div class="lvi-paper"><iframe class="lvi-frame" title="${title}" srcdoc="${lviEsc(lvoSheetDoc(d, s))}"></iframe></div>
            </div>
            <details class="lvo-quote"><summary>받은 문서 보기 · ${lviEsc(d.title)} (${lviMD(d.issueDate)})</summary>${lviPaperHtml(d, true)}</details>
        </div>`);
    document.querySelector('.lvo-quote')?.addEventListener('toggle', lviFitFrames);
    lviFitFrames();
}

// 보낸 계획서 = 인쇄물(촉구서 양식)과 같은 A4 문서 · 제출일·제출자 아래 (전자 제출)
function lvoSheetDoc(d, s) {
    const items = s.items || [];
    const t = s.submittedAt && s.submittedAt.toDate ? s.submittedAt.toDate() : new Date();
    const kdate = ymd => { const x = parseYmd(ymd); return `${x.getFullYear()}년 ${x.getMonth() + 1}월 ${x.getDate()}일`; };
    const label = x => `${kdate(x.date)} (${lviWD(x.date)}요일)${x.type === 'full' ? '' : ' ' + HALF_LABELS[x.type]}`;
    const cells = items.map((x, i) => `<td>${i + 1}</td><td>${label(x)}</td><td>${x.type === 'full' ? '1' : '0.5'}일</td>`);
    if (cells.length % 2) cells.push('<td></td><td></td><td></td>');
    const rows = [];
    for (let i = 0; i < cells.length; i += 2) rows.push(`<tr>${cells[i]}${cells[i + 1]}</tr>`);
    const th = '<th style="width: 7%;">번호</th><th>' + (d.plan ? '사용 예정일' : '지정 사용일') + '</th><th style="width: 9%;">일수</th>';
    const law = d.kind === 'monthly' ? '근로기준법 제61조 제2항' : '근로기준법 제61조 제1항';
    const emp = lviEmp || {};
    const logo = new URL(COMPANY_LOGO, location.href).href;
    const body = `<div class="lv-page">
        <div class="lv-top"><img src="${logo}" alt="${COMPANY_NAME}" onerror="this.replaceWith(document.createTextNode('${COMPANY_NAME}'))"><span>${law}</span></div>
        <h1>${d.plan ? '연차 유급휴가 사용 계획서' : '연차 유급휴가 사용 신청서'}</h1>
        <table class="lv-info">
            <tr><th>소 속</th><td>${lviEsc(emp.department || '')}</td><th>직 위</th><td>${lviEsc(emp.position || '')}</td></tr>
            <tr><th>성 명</th><td>${lviEsc(lviUser.name)}</td><th>입사일</th><td>${lviEsc(emp.hireDate || '')}</td></tr>
        </table>
        <table class="lv-num">
            <tr><th>대상 기간</th><th>${d.plan ? '미사용 일수' : '지정 일수'}</th><th>${d.plan ? '계획 일수' : '신청 일수'}</th></tr>
            <tr><td>${kdate(d.periodFrom)} ~ ${kdate(d.periodTo)}</td><td>${formatDays(d.days || 0)}일</td><td><b>${formatDays(lvoDays(items))}일</b></td></tr>
        </table>
        <p class="lv-text">${kdate(d.issueDate)}자 ${lviEsc(d.title)}에 따라 ${d.plan ? '미사용 연차 유급휴가의 사용 시기를 아래와 같이 정하여 제출합니다.' : '회사가 지정한 날에 연차 유급휴가를 아래와 같이 사용하겠습니다.'}</p>
        <table class="lv-plan"><tr>${th}${th}</tr>${rows.join('')}</table>
        <div class="lv-issuer">
            <div>${t.getFullYear()}년 ${t.getMonth() + 1}월 ${t.getDate()}일</div>
            <div class="lv-co">제출자　${lviEsc(lviUser.name)}　<span style="color:#e03131; font-weight:bold; font-size:13px;">(전자 제출)</span></div>
        </div>
    </div>`;
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${LVP_PRINT_CSS} html,body{background:#fff} .lv-page{min-height:auto;margin:0 auto}</style></head><body>${body}</body></html>`;
}
// 제출일 · 제출자 (서명) - 종이 계획서 아래 칸처럼 · 로그인한 본인이 보낸 기록이라 '전자 제출'로 표시
function lvoSignLine(s) {
    const t = s.submittedAt && s.submittedAt.toDate ? s.submittedAt.toDate() : null;
    const when = t ? `${t.getFullYear()}년 ${t.getMonth() + 1}월 ${t.getDate()}일` : '';
    const stamp = t ? `${t.getFullYear()}.${pad2(t.getMonth() + 1)}.${pad2(t.getDate())} ${pad2(t.getHours())}:${pad2(t.getMinutes())}` : '';
    return `<div class="lvo-sign">
        <span>제출일</span><b>${when}</b>
        <span>제출자</span><b class="nm">${lviEsc(lviUser.name)}</b>
        <span class="esign" title="로그인한 본인이 사이트에서 보낸 기록 · ${stamp}">(전자 제출)</span>
    </div>`;
}

function lvoStatusChip(st) {
    if (st === '작성') return '<span class="lvi-chip gray">회수함</span>';
    const cls = st === '승인' ? 'done' : (st === '반려' || st === '승인취소') ? 'bad' : 'todo';
    return `<span class="lvi-chip ${cls}">${lvoStatusText(st)}</span>`;
}

// -----------------------------------------------------------------
// ✉️ 새 메시지: 연차 사용 계획서 (달력에서 날짜 고르기)
// -----------------------------------------------------------------
function lvoCompose(n) {
    const d = n.data;
    if (d.plan) return lviGo({ box: 'out', view: n.id }, true);
    if (!d.confirmedAt) return lviGo({ view: n.id }, true);
    if (!lviOpen || lviOpen.id !== n.id || !lvoMonth) {
        lviOpen = n;
        // 작성 중이던 내용이 있으면 이어서, 없으면 회사 추천일을 미리 골라 둠
        let draft = null;
        try { draft = JSON.parse(localStorage.getItem('lvo_draft_' + n.id)); } catch (e) {}
        lvoSel = {};
        if (draft && draft.sel) { lvoSel = draft.sel; lvoContact = draft.contact || ''; }
        else { const taken = lviTakenDates(); (d.recDates || []).forEach(x => { if (!taken.has(x.date)) lvoSel[x.date] = x.half ? 'am' : 'full'; }); lvoContact = ''; }
        const firstSel = Object.keys(lvoSel).sort()[0];
        lvoMonth = (firstSel || lvoMinDate()).slice(0, 7);
    }
    lviBody(`
        <div class="lvi-detail-head">
            <button class="lvi-btn" onclick="lviGo({ box: 'out' })">← 발신함</button>
            <div><b>✉️ 새 메시지</b><small>연차 사용 계획서 · 보내는 기한 ${lviMD(d.planDue)}</small></div>
            <button class="lvi-btn primary" onclick="sendInboxPlan()">📤 보내기</button>
        </div>
        <div class="lvo-mail">
            <div class="lvo-field"><span>받는 사람</span><b>관리자</b></div>
            <div class="lvo-field"><span>제목</span><b>연차 사용 계획서 (Re: ${lviEsc(d.title)} ${lviMD(d.issueDate)})</b></div>
            <div class="lvo-mail-body">
                <p class="lvo-hint">쓸 날을 달력에서 눌러 고르세요. ${d.recDates && d.recDates.length ? '<b>회사 추천일이 미리 골라져 있어요</b> - 원하는 날로 자유롭게 바꾸세요. ' : ''}</p>
                <div id="lvo-cal"></div>
                <div id="lvo-notice" class="lvo-notice"></div>
                <div id="lvo-picked"></div>
                <p class="sub">보내면 이 날짜로 <b>연차 신청(결재 대기)</b>이 자동으로 만들어져요. 이어진 평일은 한 건으로 묶고, 반차는 하루씩 따로 신청돼요.</p>
            </div>
            <details class="lvo-quote"><summary>받은 문서 보기 · ${lviEsc(d.title)} (${lviMD(d.issueDate)})</summary>${lviPaperHtml(d, true)}</details>
        </div>`);
    document.querySelector('.lvo-quote')?.addEventListener('toggle', lviFitFrames);
    lvoRenderCal();
}

const lvoMinDate = () => { const d = lviOpen.data; const t = lviToday(); return t > d.issueDate ? t : d.issueDate; };
function lvoSaveDraft() { if (lviOpen) localStorage.setItem('lvo_draft_' + lviOpen.id, JSON.stringify({ sel: lvoSel, contact: lvoContact })); }

function lvoRenderCal() {
    const d = lviOpen.data;
    const [y, m] = lvoMonth.split('-').map(Number);
    const first = new Date(y, m - 1, 1), last = new Date(y, m, 0).getDate();
    const min = lvoMinDate(), max = d.periodTo, taken = lviTakenDates();
    const canPrev = lvoMonth > min.slice(0, 7), canNext = lvoMonth < max.slice(0, 7);
    const selIn = Object.keys(lvoSel).filter(k => k.startsWith(lvoMonth)).length;
    let cells = '';
    for (let i = 0; i < first.getDay(); i++) cells += '<div class="lvo-day empty"></div>';
    for (let day = 1; day <= last; day++) {
        const ymd = `${y}-${pad2(m)}-${pad2(day)}`, wd = new Date(y, m - 1, day).getDay();
        const hol = holidays.includes(ymd), off = isOffDay(ymd);
        const out = ymd < min || ymd > max, isTaken = taken.has(ymd), sel = lvoSel[ymd];
        const cls = ['lvo-day', wd === 0 || hol ? 'sun' : wd === 6 ? 'sat' : '', off ? 'off' : '', out ? 'out' : '',  isTaken ? 'taken' : '', sel ? `sel ${sel}` : '', ymd === lviToday() ? 'today' : ''].filter(Boolean).join(' ');
        const can = !off && !out && !isTaken;
        const locked = can && !sel && lvoSum() >= lvoNeed();
        const tip = locked ? '남은 일수를 다 골랐어요' : isTaken ? '이미 신청한 날' : off ? (hol ? '공휴일' : '주말') : out ? '고를 수 없는 날' : sel ? '다시 누르면 빼기' : '눌러서 고르기';
        cells += `<div class="${cls}${locked ? ' locked' : ''}" ${can ? `onclick="lvoToggle('${ymd}')"` : ''} title="${tip}"><span>${day}</span>${sel ? `<em>${sel === 'full' ? '연차' : sel === 'am' ? '오전' : '오후'}</em>` : isTaken ? '<em>신청함</em>' : ''}</div>`;
    }
    document.getElementById('lvo-cal').innerHTML = `
        <div class="lvo-cal">
            <div class="lvo-cal-head">
                <button type="button" class="lvi-btn" onclick="lvoMove(-1)" ${canPrev ? '' : 'disabled'}>◀</button>
                <b>${y}년 ${m}월</b><small>${formatDays(lvoSum())} / ${formatDays(lvoNeed())}일 고름</small>
                <button type="button" class="lvi-btn" onclick="lvoMove(1)" ${canNext ? '' : 'disabled'}>▶</button>
            </div>
            <div class="lvo-week">${WEEKDAY_NAMES.map((w, i) => `<div class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('')}</div>
            <div class="lvo-grid">${cells}</div>
            <div class="lvo-legend"><span class="sw sel"></span>고른 날 <span class="sw half"></span>반차 <span class="sw taken"></span>이미 신청함　·　고를 수 있는 기간 ${lviMD(min)} ~ ${lviMD(max)}</div>
        </div>`;
    lvoRenderPicked();
}

function lvoMove(k) {
    const [y, m] = lvoMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + k, 1);
    lvoMonth = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
    lvoRenderCal();
}
// 남은 일수(미사용)까지만 고를 수 있음 · 0.5일 남으면 반차로 고름
const lvoNeed = () => Number(lviOpen.data.days || 0);
const lvoSum = () => lvoDays(lvoItems());
function lvoToggle(ymd) {
    if (lvoSel[ymd]) delete lvoSel[ymd];
    else {
        const left = lvoNeed() - lvoSum();
        if (left <= 0) { lvoNotice(`남은 ${formatDays(lvoNeed())}일을 다 골랐어요. 다른 날로 바꾸려면 고른 날을 먼저 빼 주세요.`); return; }
        lvoSel[ymd] = left >= 1 ? 'full' : 'am';
        if (left < 1) lvoNotice('0.5일 남아서 오전반차로 골랐어요.');
    }
    lvoSaveDraft(); lvoRenderCal();
}
function lvoNotice(msg) {
    const el = document.getElementById('lvo-notice');
    if (!el) return;
    el.textContent = '⚠️ ' + msg; el.classList.add('show');
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 3200);
}
const HALF_CYCLE = { full: 'am', am: 'pm', pm: 'full' };
function lvoCycle(ymd) {
    let next = HALF_CYCLE[lvoSel[ymd]] || 'full';
    // 오후반차 → 전일로 바꾸면 0.5일 늘어나는데 남은 일수를 넘으면 오전반차로 돌아감
    if (next === 'full' && lvoSum() + 0.5 > lvoNeed()) { next = 'am'; lvoNotice('남은 일수를 넘어서 전일로는 바꿀 수 없어요.'); }
    lvoSel[ymd] = next; lvoSaveDraft(); lvoRenderCal();
}
function lvoRemove(ymd) { delete lvoSel[ymd]; lvoSaveDraft(); lvoRenderCal(); }
function lvoGoMonth(ymd) { lvoMonth = ymd.slice(0, 7); lvoRenderCal(); }

function lvoItems() { return Object.keys(lvoSel).sort().map(date => ({ date, type: lvoSel[date] })); }

// 고른 날 표 (인쇄물 계획서처럼 한 줄에 두 날씩: 번호 · 사용 예정일 · 구분 · 일수)
function lvoPickTable(items, readonly) {
    // 칸 수는 미사용 일수만큼 고정 (4일이면 2줄, 10일이면 5줄) · 빈 칸은 '달력에서 고르세요'
    const slots = readonly ? items.length : Math.max(Math.ceil(lvoNeed()), items.length, 1);
    const cell = (x, i) => x ? `<td class="no">${i + 1}</td>
        <td class="dt" ${readonly ? '' : `onclick="lvoGoMonth('${x.date}')" title="달력에서 보기"`}>${x.date.slice(0, 4)}년 ${Number(x.date.slice(5, 7))}월 ${Number(x.date.slice(8, 10))}일 (${lviWD(x.date)})</td>
        <td class="tp">${readonly ? `<span class="lvo-type-ro ${x.type}">${x.type === 'full' ? '전일' : HALF_LABELS[x.type]}</span>` : `<button type="button" class="lvo-type ${x.type}" onclick="lvoCycle('${x.date}')" title="누를 때마다 전일 → 오전반차 → 오후반차">${x.type === 'full' ? '전일' : HALF_LABELS[x.type]} <small>⇄</small></button>`}</td>
        <td class="dy">${x.type === 'full' ? '1' : '0.5'}일</td>
        <td class="rm">${readonly ? '' : `<i onclick="lvoRemove('${x.date}')" title="빼기">✕</i>`}</td>` : (i < slots ? `<td class="no">${i + 1}</td><td class="empty" colspan="3">달력에서 날짜를 고르세요</td><td class="rm"></td>` : '<td class="no"></td><td colspan="3"></td><td class="rm"></td>');
    const rows = [];
    for (let i = 0; i < slots; i += 2) rows.push(`<tr>${cell(items[i], i).replace('class="rm"', 'class="rm mid"')}${cell(items[i + 1], i + 1)}</tr>`);
    const th = '<th class="no">번호</th><th>사용 예정일</th><th class="tp">구분</th><th class="dy">일수</th><th class="rm"></th>';
    return `<table class="lvo-table${readonly ? ' readonly' : ''}"><thead><tr>${th}${th}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function lvoRenderPicked() {
    const d = lviOpen.data;
    const items = lvoItems();
    const sum = lvoDays(items), need = Number(d.days || 0);
    const msg = sum > need ? `<span class="bad">남은 일수보다 ${formatDays(sum - need)}일 많아요</span>`
        : sum < need ? `<span class="warn">모자란 ${formatDays(need - sum)}일은 회사가 날짜를 정해 통보해요</span>`
        : `<span class="ok">✓ 남은 일수를 다 채웠어요</span>`;
    document.getElementById('lvo-picked').innerHTML = `
        ${lvoPickTable(items)}
        ${items.length ? '<p class="lvo-pick-hint">💡 반차는 고른 날의 <b>[전일]</b> 버튼을 누르면 <b>오전반차 → 오후반차</b>로 바뀌어요.</p>' : ''}
        <div class="lvo-sum">합계 <b>${formatDays(sum)}일</b> / 미사용 ${formatDays(need)}일　${msg}</div>`;
}

// 이미 신청(대기·승인)한 날짜
function lviTakenDates() {
    const s = new Set();
    lviRequests.forEach(({ data }) => { if (ACTIVE_STATUSES.includes(data.status)) (data.detailLogs || []).forEach(l => s.add(l.date)); });
    return s;
}

function sendInboxPlan() {
    const d = lviOpen.data;
    const items = lvoItems();
    if (!items.length) { alert('쓸 날을 달력에서 하나 이상 골라 주세요.'); return; }
    const sum = lvoDays(items), need = Number(d.days || 0);
    if (sum > need) { alert(`미사용 일수(${formatDays(need)}일)보다 많아요. 날짜를 줄여 주세요.`); return; }
    const groups = lviGroup(items);
    if (!confirm(`사용 계획서를 보낼까요?\n\n${formatDays(sum)}일 · 연차 신청 ${groups.length}건이 결재 대기로 만들어져요.${sum < need ? `\n모자란 ${formatDays(need - sum)}일은 회사가 날짜를 정해 통보해요.` : ''}`)) return;
    const id = lviOpen.id;
    lviCreateRequests(items, 'plan', { contact: '-' }).then(ids => {
        localStorage.removeItem('lvo_draft_' + id);
        alert(`보냈어요. 연차 신청 ${ids.length}건이 만들어졌어요.\n결재는 🏖️ 연차신청 화면 [제출내역조회]에서 평소처럼 요청해 주세요.`);
        return lviLoad().then(() => lviGo({ box: 'out', view: id }, true));
    }).catch(err => alert('보내지 못했어요: ' + err.message));
}

// 날짜들 → 연차 신청 묶음 (이어진 평일 전일끼리 한 건 · 반차는 따로 · 연도가 바뀌면 나눔)
function lviGroup(items) {
    const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
    const groups = [];
    sorted.forEach(it => {
        const last = groups[groups.length - 1];
        const prev = last && last[last.length - 1];
        if (it.type === 'full' && prev && prev.type === 'full' && lviNextWorkday(prev.date) === it.date && prev.date.slice(0, 4) === it.date.slice(0, 4)) last.push(it);
        else groups.push([it]);
    });
    return groups;
}

function lviRequestData(group, kind, contact, noticeId) {
    const first = group[0], last = group[group.length - 1];
    const logs = group.map(x => ({ date: x.date, type: x.type, days: x.type === 'full' ? 1 : 0.5 }));
    return {
        leaveType: kind === 'monthly' ? 'monthly' : 'annual', leaveTypeEtc: '',
        startDate: first.date, endDate: last.date,
        halfDay: group.length === 1 && first.type !== 'full' ? first.type : 'full',
        reason: LVI_REASON, emergencyContact: contact || '-',
        detailLogs: logs, totalDays: logs.reduce((s, l) => s + l.days, 0),
        employeeName: lviUser.name, employeePhone: lviUser.phone,
        department: lviEmp?.department || '', position: lviEmp?.position || '',
        submittedAt: firebase.firestore.FieldValue.serverTimestamp(),
        deductible: true, fiscalYear: Number(first.date.slice(0, 4)), status: '대기',
        promotionNotice: noticeId
    };
}

// 연차 신청 여러 건 + 문서 기록을 한 번에 저장 (중간에 실패하면 아무것도 안 남음)
function lviCreateRequests(items, field, extra) {
    const { id, data: d } = lviOpen;
    const batch = db.batch();
    const ids = [];
    lviGroup(items).forEach(g => {
        const ref = db.collection('leave_requests').doc();
        ids.push(ref.id);
        batch.set(ref, lviRequestData(g, d.kind, extra.contact, id));
    });
    const rec = { submittedAt: firebase.firestore.FieldValue.serverTimestamp(), items, requestIds: ids, ...extra };
    batch.update(db.collection(LVN_COL).doc(id), { [field]: rec });
    return batch.commit().then(() => ids);
}

// 📅 지정 통보서: 지정일로 연차 신청
function applyDesignatedDates() {
    const d = lviOpen.data;
    const taken = lviTakenDates();
    const items = (d.dates || []).filter(x => !taken.has(x.date)).map(x => ({ date: x.date, type: x.half ? 'am' : 'full' }));
    const skipped = (d.dates || []).length - items.length;
    if (!items.length) { alert('지정일이 모두 이미 신청돼 있어요.'); return; }
    if (!confirm(`지정일 ${items.length}일로 연차 신청을 만들까요?${skipped ? `\n(이미 신청한 ${skipped}일은 빼요)` : ''}`)) return;
    const id = lviOpen.id;
    lviCreateRequests(items, 'applied', { contact: '-' }).then(ids => {
        alert(`연차 신청 ${ids.length}건이 만들어졌어요.\n결재는 🏖️ 연차신청 화면 [제출내역조회]에서 요청해 주세요.`);
        return lviLoad().then(() => lviGo({ box: 'out', view: id }, true));
    }).catch(err => alert('신청하지 못했어요: ' + err.message));
}

// 알림 개수: 확인 전이거나 계획서를 아직 안 보낸 촉구서
function countInboxTodo(notices) {
    return notices.filter(d => !d.confirmedAt || (lviIsNotice(d) && !d.plan)).length;
}
