// ==========================================
// leave-inbox.js (직원 · 📬 수신함)
// 관리자가 연차 관리 > 📢 사용촉진에서 보낸 촉구서·지정 통보서(leave_notices)를 보고
//  - 처음 열면 readAt(열람), [확인했습니다] → confirmedAt(수령 확인) 기록
//  - 1차 촉구서: [사용 계획서 작성하기] → 날짜를 고르고 제출하면 그 날짜로 연차 신청(대기)이 자동으로 만들어짐
//  - 지정 통보서: [지정일로 연차 신청하기] → 지정일로 연차 신청(대기) 생성
// 연차 신청은 이어진 평일끼리 한 건으로 묶음 · 반차는 하루씩 따로 (결재는 연차신청 화면에서 평소처럼)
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
let lviOpen = null;           // 보고 있는 문서 { id, data }
let lviPlanRows = [];         // 계획서 작성 중인 줄 [{ date, type }]

const lviEsc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lviToday = () => toYmd(new Date());
const lviMD = ymd => ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}` : '';
const lviTs = t => t && t.toDate ? toYmd(t.toDate()) : '';
function lviAddDays(ymd, n) { const d = parseYmd(ymd); d.setDate(d.getDate() + n); return toYmd(d); }
function lviNextWorkday(ymd) { let d = lviAddDays(ymd, 1); for (let i = 0; i < 30 && isOffDay(d); i++) d = lviAddDays(d, 1); return d; }
const lviIsNotice = d => d.step === 'n1' || d.step === 'e1';

window.addEventListener('DOMContentLoaded', () => {
    try { lviUser = JSON.parse(sessionStorage.getItem('currentUser')); } catch (e) {}
    if (!lviUser || !lviUser.name || !lviUser.phone) {
        alert("로그인 권한이 없습니다. 로그인 페이지로 이동합니다.");
        location.href = '../index.html';
        return;
    }
    document.getElementById('user-display').innerText = `${lviUser.name}(${lviUser.phone})`;
    lviLoad();
});

function logoutInboxUser() {
    sessionStorage.removeItem('currentUser');
    location.href = '../index.html';
}

function lviLoad(openId) {
    const mine = col => db.collection(col).where(col === 'employees' ? 'name' : (col === LVN_COL ? 'name' : 'employeeName'), '==', lviUser.name)
        .where(col === 'employees' ? 'phoneLast4' : (col === LVN_COL ? 'phone' : 'employeePhone'), '==', lviUser.phone).get();
    Promise.all([mine('employees'), mine(LVN_COL), mine('leave_requests')]).then(([e, n, r]) => {
        lviEmp = e.empty ? null : e.docs[0].data();
        lviNotices = n.docs.map(d => ({ id: d.id, data: d.data() }))
            .sort((a, b) => (b.data.issueDate || '').localeCompare(a.data.issueDate || '') || a.data.step.localeCompare(b.data.step));
        lviRequests = r.docs.map(d => ({ id: d.id, data: d.data() }));
        if (openId && lviNotices.some(x => x.id === openId)) openInboxDoc(openId);
        else lviRenderList();
    }).catch(err => {
        console.error('수신함 불러오기 실패:', err);
        document.getElementById('lvi-list').innerHTML = `<div class="lvi-empty">수신함을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</div>`;
    });
}

// 문서 상태: 새 문서 / 확인 전 / 계획서 작성 필요 / 완료
function lviState(d) {
    if (!d.readAt) return { cls: 'new', text: '새 문서' };
    if (!d.confirmedAt) return { cls: 'todo', text: '확인 전' };
    if (lviIsNotice(d)) return d.plan ? { cls: 'done', text: '계획서 제출함' } : { cls: 'todo', text: '계획서 작성 필요' };
    return d.applied ? { cls: 'done', text: '연차 신청함' } : { cls: 'done', text: '확인함' };
}

function lviRenderList() {
    lviOpen = null;
    const badge = document.getElementById('inbox-badge');
    if (badge) badge.textContent = countInboxTodo(lviNotices.map(x => x.data)) || '';
    document.getElementById('lvi-detail').style.display = 'none';
    const box = document.getElementById('lvi-list');
    box.style.display = 'block';
    if (!lviNotices.length) { box.innerHTML = `<div class="lvi-empty">📭 받은 문서가 없어요.</div>`; return; }
    box.innerHTML = lviNotices.map(({ id, data: d }) => {
        const st = lviState(d);
        return `<div class="lvi-item ${st.cls === 'new' ? 'unread' : ''}" onclick="openInboxDoc('${id}')">
            <div class="lvi-icon">${lviIsNotice(d) ? '📢' : '📅'}</div>
            <div class="lvi-main">
                <b>${lviEsc(d.title)}</b>
                <small>${d.year}년 · ${lviIsNotice(d) ? `미사용 ${formatDays(d.days || 0)}일 · 계획서 제출 기한 ${lviMD(d.planDue)}` : `지정 ${formatDays(d.days || 0)}일`}</small>
            </div>
            <div class="lvi-date">${lviMD(d.issueDate)}</div>
            <span class="lvi-chip ${st.cls}">${st.text}</span>
        </div>`;
    }).join('');
}

function openInboxDoc(id) {
    const n = lviNotices.find(x => x.id === id);
    if (!n) return;
    lviOpen = n;
    const d = n.data;
    // 처음 연 시각 = 열람 기록
    if (!d.readAt) {
        db.collection(LVN_COL).doc(id).update({ readAt: firebase.firestore.FieldValue.serverTimestamp() })
            .then(() => { d.readAt = { toDate: () => new Date() }; lviRenderDetail(); })
            .catch(err => console.error('열람 기록 실패:', err));
    }
    document.getElementById('lvi-list').style.display = 'none';
    document.getElementById('lvi-detail').style.display = 'block';
    lviRenderDetail();
    window.scrollTo(0, 0);
}

function lviRenderDetail() {
    if (!lviOpen) return;
    const { id, data: d } = lviOpen;
    const box = document.getElementById('lvi-detail');
    let action = '';
    if (!d.confirmedAt) {
        action = `<div class="lvi-action">
            <p>문서를 끝까지 읽고 <b>[확인했습니다]</b>를 눌러 주세요. 누른 시각이 ${lviIsNotice(d) ? '촉구서' : '통보서'}를 받은 기록으로 남아요.</p>
            <button class="lvi-btn primary" onclick="confirmInboxDoc()">✅ 확인했습니다</button>
        </div>`;
    } else if (lviIsNotice(d)) {
        action = d.plan ? lviPlanDoneHtml(d.plan, '사용 계획서를 제출했어요') : `<div class="lvi-action">
            <p>✅ ${lviMD(lviTs(d.confirmedAt))}에 확인했어요. 이제 <b>${lviMD(d.planDue)}까지</b> 사용 계획서를 제출해 주세요.</p>
            ${lviPlanRows._for === id ? '' : `<button class="lvi-btn primary" onclick="openInboxPlan()">📝 사용 계획서 작성하기</button>`}
        </div><div id="lvi-plan"></div>`;
    } else {
        action = d.applied ? lviPlanDoneHtml(d.applied, '지정일로 연차 신청을 했어요') : `<div class="lvi-action">
            <p>✅ ${lviMD(lviTs(d.confirmedAt))}에 확인했어요. 회사가 지정한 날로 연차 신청을 만들 수 있어요.</p>
            <div class="lvi-dates">${(d.dates || []).map(x => `<span>${lviMD(x.date)}(${WEEKDAY_NAMES[parseYmd(x.date).getDay()]})${x.half ? ' 반차' : ''}</span>`).join('')}</div>
            <button class="lvi-btn primary" onclick="applyDesignatedDates()">📝 지정일로 연차 신청하기</button>
        </div>`;
    }
    box.innerHTML = `
        <div class="lvi-detail-head">
            <button class="lvi-btn" onclick="lviRenderList()">← 목록</button>
            <div><b>${lviEsc(d.title)}</b><small>${lviMD(d.issueDate)} 받음${d.readAt ? ` · 👀 ${lviMD(lviTs(d.readAt)) || '방금'} 열람` : ''}${d.confirmedAt ? ` · ✅ ${lviMD(lviTs(d.confirmedAt))} 확인` : ''}</small></div>
            <button class="lvi-btn" onclick="printInboxDoc()">🖨 인쇄</button>
        </div>
        <div class="lvi-paper"><iframe id="lvi-frame" title="${lviEsc(d.title)}"></iframe></div>
        ${action}`;
    const frame = document.getElementById('lvi-frame');
    frame.srcdoc = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${LVP_PRINT_CSS} html,body{background:#fff} .lv-page{min-height:auto;margin:0 auto}</style></head><body>${d.html || ''}</body></html>`;
    frame.onload = () => { try { frame.style.height = (frame.contentDocument.body.scrollHeight + 10) + 'px'; } catch (e) {} };
    if (!d.confirmedAt || d.plan || !lviIsNotice(d)) return;
    if (lviPlanRows._for === id) lviRenderPlan();
}

function lviPlanDoneHtml(p, title) {
    const items = p.items || [];
    return `<div class="lvi-action done">
        <p>📝 ${lviMD(lviTs(p.submittedAt))}에 ${title}. 이 날짜로 <b>연차 신청 ${(p.requestIds || []).length}건</b>이 만들어졌어요.</p>
        <div class="lvi-dates">${items.map(x => `<span>${lviMD(x.date)}(${WEEKDAY_NAMES[parseYmd(x.date).getDay()]})${x.type !== 'full' ? ` ${HALF_LABELS[x.type]}` : ''}</span>`).join('')}</div>
        <p class="sub">결재는 <a href="leave-apply.html">🏖️ 연차신청</a> 화면의 [제출내역조회]에서 평소처럼 요청해 주세요. 날짜를 바꾸려면 거기서 회수한 뒤 다시 신청하면 돼요.</p>
    </div>`;
}

function confirmInboxDoc() {
    const { id, data: d } = lviOpen;
    db.collection(LVN_COL).doc(id).update({ confirmedAt: firebase.firestore.FieldValue.serverTimestamp() })
        .then(() => { d.confirmedAt = { toDate: () => new Date() }; lviRenderDetail(); if (lviIsNotice(d)) openInboxPlan(); })
        .catch(err => alert('확인 기록을 남기지 못했어요: ' + err.message));
}

function printInboxDoc() {
    const frame = document.getElementById('lvi-frame');
    if (frame && frame.contentWindow) { frame.contentWindow.focus(); frame.contentWindow.print(); }
}

// -----------------------------------------------------------------
// 📝 사용 계획서 작성 (회사 추천일이 미리 들어감 · 고치고 더하고 빼기)
// -----------------------------------------------------------------
function openInboxPlan() {
    const d = lviOpen.data;
    lviPlanRows = (d.recDates || []).map(x => ({ date: x.date, type: x.half ? 'am' : 'full' }));
    if (!lviPlanRows.length) lviPlanRows.push({ date: '', type: 'full' });
    lviPlanRows._for = lviOpen.id;
    lviRenderPlan();
    setTimeout(() => document.getElementById('lvi-plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
}

function lviRenderPlan() {
    const box = document.getElementById('lvi-plan');
    if (!box) return;
    const d = lviOpen.data;
    box.innerHTML = `<div class="lvi-plan">
        <div class="lvi-plan-head">
            <b>📝 연차 유급휴가 사용 계획서</b>
            <small>${d.recDates && d.recDates.length ? '회사 추천일이 미리 들어가 있어요. 원하는 날짜로 자유롭게 바꾸거나 빼고 더해서 제출하세요.' : '사용할 날짜를 골라 주세요.'}</small>
        </div>
        <div class="lvi-plan-rows">${lviPlanRows.map((r, i) => `
            <div class="lvi-plan-row">
                <span class="no">${i + 1}</span>
                <input type="date" value="${r.date}" min="${lviToday()}" max="${d.periodTo}" onchange="lviPlanSet(${i}, 'date', this.value)">
                <span class="wd">${r.date ? WEEKDAY_NAMES[parseYmd(r.date).getDay()] + '요일' : ''}</span>
                <select onchange="lviPlanSet(${i}, 'type', this.value)">
                    <option value="full" ${r.type === 'full' ? 'selected' : ''}>전일 (1일)</option>
                    <option value="am" ${r.type === 'am' ? 'selected' : ''}>오전반차 (0.5일)</option>
                    <option value="pm" ${r.type === 'pm' ? 'selected' : ''}>오후반차 (0.5일)</option>
                </select>
                <button type="button" class="lvi-x" onclick="lviPlanDel(${i})" title="이 줄 빼기">✕</button>
                <span class="err">${lviRowError(r, i)}</span>
            </div>`).join('')}
        </div>
        <button type="button" class="lvi-btn" onclick="lviPlanAdd()">＋ 날짜 추가</button>
        <div class="lvi-plan-sum" id="lvi-plan-sum"></div>
        <label class="lvi-contact">비상연락처 <input type="text" id="lvi-contact" placeholder="휴가 중 연락 가능한 번호 (없으면 -)" value="${lviEsc(lviPlanRows._contact || '')}" oninput="lviPlanRows._contact = this.value"></label>
        <p class="sub">제출하면 이 날짜로 <b>연차 신청(결재 대기)</b>이 자동으로 만들어져요. 이어진 평일은 한 건으로 묶고, 반차는 하루씩 따로 신청돼요.</p>
        <button class="lvi-btn primary big" onclick="submitInboxPlan()">제출하기</button>
    </div>`;
    lviPlanSum();
}

function lviPlanSet(i, key, v) { lviPlanRows[i][key] = v; lviRenderPlan(); }
function lviPlanDel(i) { lviPlanRows.splice(i, 1); if (!lviPlanRows.length) lviPlanRows.push({ date: '', type: 'full' }); lviRenderPlan(); }
function lviPlanAdd() { lviPlanRows.push({ date: '', type: 'full' }); lviRenderPlan(); }

// 이미 신청(대기·승인)한 날짜
function lviTakenDates() {
    const s = new Set();
    lviRequests.forEach(({ data }) => { if (ACTIVE_STATUSES.includes(data.status)) (data.detailLogs || []).forEach(l => s.add(l.date)); });
    return s;
}
function lviRowError(r, i) {
    if (!r.date) return '';
    const d = lviOpen.data;
    if (isOffDay(r.date)) return '주말·공휴일이에요';
    if (r.date < lviToday()) return '지난 날짜예요';
    if (r.date > d.periodTo) return `${lviMD(d.periodTo)}까지만 쓸 수 있어요`;
    if (lviPlanRows.findIndex(x => x.date === r.date) !== i) return '같은 날짜가 있어요';
    if (lviTakenDates().has(r.date)) return '이미 신청한 날이에요';
    return '';
}

function lviPlanSum() {
    const d = lviOpen.data;
    const sum = lviPlanRows.filter(r => r.date).reduce((s, r) => s + (r.type === 'full' ? 1 : 0.5), 0);
    const need = Number(d.days || 0);
    const el = document.getElementById('lvi-plan-sum');
    if (!el) return;
    el.innerHTML = `합계 <b>${formatDays(sum)}일</b> / 미사용 ${formatDays(need)}일　`
        + (sum > need ? `<span class="bad">남은 일수보다 ${formatDays(sum - need)}일 많아요</span>`
        : sum < need ? `<span class="warn">모자란 ${formatDays(need - sum)}일은 회사가 날짜를 정해 통보해요</span>`
        : `<span class="ok">✓ 남은 일수를 다 채웠어요</span>`);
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

function submitInboxPlan() {
    const d = lviOpen.data;
    const items = lviPlanRows.filter(r => r.date).map(r => ({ date: r.date, type: r.type }));
    if (!items.length) { alert('사용할 날짜를 하나 이상 골라 주세요.'); return; }
    const bad = lviPlanRows.map((r, i) => lviRowError(r, i)).filter(Boolean);
    if (bad.length) { alert('빨간 글씨로 표시된 날짜를 고쳐 주세요.'); return; }
    const sum = items.reduce((s, r) => s + (r.type === 'full' ? 1 : 0.5), 0), need = Number(d.days || 0);
    if (sum > need) { alert(`미사용 일수(${formatDays(need)}일)보다 많아요. 날짜를 줄여 주세요.`); return; }
    const contact = (document.getElementById('lvi-contact')?.value || '').trim();
    if (!contact) { alert('비상연락처를 입력해 주세요. (없으면 - 입력)'); document.getElementById('lvi-contact').focus(); return; }
    const groups = lviGroup(items);
    if (!confirm(`사용 계획서를 제출할까요?\n\n${formatDays(sum)}일 · 연차 신청 ${groups.length}건이 결재 대기로 만들어져요.${sum < need ? `\n모자란 ${formatDays(need - sum)}일은 회사가 날짜를 정해 통보해요.` : ''}`)) return;
    lviCreateRequests(items, 'plan', { contact }).then(ids => {
        alert(`제출했어요. 연차 신청 ${ids.length}건이 만들어졌어요.\n결재는 🏖️ 연차신청 화면 [제출내역조회]에서 평소처럼 요청해 주세요.`);
        lviPlanRows = [];
        lviLoad(lviOpen.id);
    }).catch(err => alert('제출하지 못했어요: ' + err.message));
}

// 📅 지정 통보서: 지정일로 연차 신청
function applyDesignatedDates() {
    const d = lviOpen.data;
    const taken = lviTakenDates();
    const items = (d.dates || []).filter(x => !taken.has(x.date)).map(x => ({ date: x.date, type: x.half ? 'am' : 'full' }));
    const skipped = (d.dates || []).length - items.length;
    if (!items.length) { alert('지정일이 모두 이미 신청돼 있어요.'); return; }
    const contact = prompt('휴가 중 연락 가능한 번호를 적어 주세요. (없으면 -)', '-');
    if (contact === null) return;
    if (!confirm(`지정일 ${items.length}일로 연차 신청을 만들까요?${skipped ? `\n(이미 신청한 ${skipped}일은 빼요)` : ''}`)) return;
    lviCreateRequests(items, 'applied', { contact: contact.trim() || '-' }).then(ids => {
        alert(`연차 신청 ${ids.length}건이 만들어졌어요.\n결재는 🏖️ 연차신청 화면 [제출내역조회]에서 요청해 주세요.`);
        lviLoad(lviOpen.id);
    }).catch(err => alert('신청하지 못했어요: ' + err.message));
}

// 다른 화면(메뉴·연차신청)에서 알림 개수 확인용
function countInboxTodo(notices) {
    return notices.filter(d => !d.confirmedAt || (lviIsNotice(d) && !d.plan)).length;
}
