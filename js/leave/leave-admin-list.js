// 🏖️ 연차 관리 (관리자) - 신청 내역 · 전 직원 연차 현황 · 상세보기 · 휴게 미사용 · 종류 바꾸기 · 승인/반려 (leave-admin-list.js)

// ==========================================
// 🏖️ 연차 관리 (관리자는 연차 갯수 관리·사용촉진용 / 서명은 결재자가 링크로 진행)
// 휴가 종류·연차 계산·휴가신청서 양식은 js/leave/leave-common.js 공용
// ==========================================
let leaveAdminRequests = []; // 전체 연차 신청 [{ id, data }]
let leaveAdminLoaded = false;
let leaveAdminEmployees = []; // 사원정보 (연차 현황표·직원명 목록용)
function initLeaveYearSelect() {
    const sel = document.getElementById('leave-year-select');
    if (!sel || sel.options.length) return;
    const thisYear = new Date().getFullYear();
    for (let y = thisYear + 1; y >= thisYear - 3; y--) {
        sel.innerHTML += `<option value="${y}" ${y === thisYear ? 'selected' : ''}>${y}년</option>`;
    }
}

function loadLeaveAdmin() {
    Promise.all([db.collection("employees").get(), db.collection("leave_requests").get()])
        .then(([empSnap, reqSnap]) => {
            leaveAdminRequests = reqSnap.docs.map(doc => ({ id: doc.id, data: doc.data() }));
            leaveAdminEmployees = empSnap.docs.map(doc => doc.data());
            fillDeptOptions(document.getElementById('leave-search-dept'), leaveAdminEmployees, '전체');
            fillLeaveNameOptions();
            applyLeaveFilters();
        })
        .catch(err => console.error("연차 관리 데이터 로드 실패:", err));
}

// 🔍 직원명 목록: 사원정보 + 신청 내역에만 있는 이름 (가나다순), 고른 값은 다시 불러와도 유지
function fillLeaveNameOptions() {
    const sel = document.getElementById('leave-search-name');
    if (!sel) return;
    const keep = sel.value;
    const dept = document.getElementById('leave-search-dept')?.value || '';
    const names = [...new Set(leaveAdminEmployees.map(e => e.name).concat(leaveAdminRequests.map(r => r.data.employeeName)).filter(Boolean))]
        .filter(n => !dept || leaveDeptOf(n) === dept)
        .sort((a, b) => a.localeCompare(b, 'ko'));
    sel.innerHTML = `<option value="">전체</option>` + names.map(n => `<option value="${n}">${n}</option>`).join('');
    sel.value = names.includes(keep) ? keep : '';
}

// 이름 → 부서 (👥 직원 관리의 부서, 사원정보에 없는 이름은 '')
function leaveDeptOf(name) {
    const e = leaveAdminEmployees.find(x => (x.name || '').trim() === (name || '').trim());
    return ((e && e.department) || '').trim();
}

// 부서를 바꾸면 직원명 목록을 그 부서 사람으로 줄이고 다시 그림
function onLeaveDeptChange() {
    fillLeaveNameOptions();
    applyLeaveFilters();
}

// 연도·직원명·상태 적용 (다시 불러오지 않고 받아 둔 자료로 다시 그림)
function applyLeaveFilters() {
    const year = Number(document.getElementById('leave-year-select').value);
    renderLeaveSummary(year, leaveAdminEmployees);
    renderLeaveRequestList(year);
    renderLeavePromote();   // 사용촉진 탭을 보고 있을 때만 다시 그림 (js/leave/leave-promote.js)
}

// 신청 내역 정렬: key 'submitted'(제출일) / 'start'(휴가 시작일), dir -1 최신순(기본) / 1 오래된 순
// 머리글을 누르면 그 기준으로, 같은 머리글을 다시 누르면 방향만 바뀜
let leaveSort = { key: 'submitted', dir: -1 };
function toggleLeaveSort(key) {
    leaveSort = leaveSort.key === key ? { key, dir: -leaveSort.dir } : { key, dir: -1 };
    renderLeaveRequestList(Number(document.getElementById('leave-year-select').value));
}

// [조회]: 연도·직원명·상태 적용 - 지금 보고 있는 작은 탭 그대로 (2026-11-23 사용자 요청)
function searchLeaveRequests() {
    applyLeaveFilters();
}

// 연차 관리 안의 작은 탭: 'list' 신청 내역(기본) / 'summary' 전 직원 연차 현황
function switchLeaveSubTab(tab) {
    rememberAdminView('leaveSubTab', tab);
    document.getElementById('lv-panel-list').style.display = tab === 'list' ? 'block' : 'none';
    document.getElementById('lv-panel-summary').style.display = tab === 'summary' ? 'block' : 'none';
    document.getElementById('lv-panel-promote').style.display = tab === 'promote' ? 'block' : 'none';
    document.getElementById('lv-subtab-list').classList.toggle('on', tab === 'list');
    document.getElementById('lv-subtab-summary').classList.toggle('on', tab === 'summary');
    document.getElementById('lv-subtab-promote').classList.toggle('on', tab === 'promote');
    if (tab === 'promote') renderLeavePromote();   // js/leave/leave-promote.js
}

function resetLeaveFilters() {
    document.getElementById('leave-search-dept').value = '';
    fillLeaveNameOptions();
    document.getElementById('leave-search-name').value = '';
    document.getElementById('leave-search-status').value = '';
    applyLeaveFilters();
}

// 전 직원 연차 현황 정렬: 'remain' 잔여 많은 순(기본) / 'name' 이름 / 'hire' 입사일 (dir 1 오름차순, -1 내림차순)
let leaveSumSort = { key: 'remain', dir: -1 };
function toggleLeaveSumSort(key) {
    if (document.getElementById('leave-search-name').value) return;   // 직원명 '전체'일 때만 정렬
    leaveSumSort = leaveSumSort.key === key ? { key, dir: -leaveSumSort.dir } : { key, dir: 1 };
    renderLeaveSummary(Number(document.getElementById('leave-year-select').value), leaveAdminEmployees);
}

// 사원별 발생/사용/대기/잔여 (잔여 많은 순 → 사용촉진 대상이 위로)
function renderLeaveSummary(year, employees) {
    const tbody = document.getElementById('leave-summary-tbody');
    if (!tbody) return;
    const pickName = document.getElementById('leave-search-name')?.value || '';
    const pickDept = document.getElementById('leave-search-dept')?.value || '';
    // 상태를 고르면 그 상태의 신청이 그해에 있는 직원만 (대기는 재전송·결재중 포함)
    const pickStatus = document.getElementById('leave-search-status')?.value || '';
    const hasStatus = emp => leaveAdminRequests.some(({ data }) => data.employeeName === emp.name && data.employeePhone === emp.phoneLast4 && data.fiscalYear === year
        && (() => { const st = leaveDisplayStatus(data); return st === pickStatus || (pickStatus === '대기' && (st === '재전송' || st === '결재중')); })());
    const rows = employees.filter(emp => (!pickName || emp.name === pickName) && (!pickDept || (emp.department || '').trim() === pickDept) && (!pickStatus || hasStatus(emp))).map(emp => {
        let used = 0, pending = 0;
        const mine = leaveAdminRequests.filter(({ data }) => data.employeeName === emp.name && data.employeePhone === emp.phoneLast4);
        mine.forEach(({ data }) => {
            if (data.fiscalYear !== year || !isDeductible(data)) return;
            const st = leaveDisplayStatus(data);   // 최종 승인만 '사용', 과장 서명만 된 결재중은 '결재 대기'
            if (st === "승인") used += data.totalDays || 0;
            else if (st === "대기" || st === "재전송" || st === "결재중") pending += data.totalDays || 0;
        });
        const detail = calcLeaveDetail(emp.hireDate, year, mine);   // 오늘까지 발생 + 연말까지 예정
        const entitlement = detail.granted;
        const remaining = entitlement - used - pending;
        return { emp, entitlement, detail, used, pending, remaining };
    }).sort((a, b) => {
        // 기본: 잔여 많은 순 (사용촉진 대상이 위로) / 이름·입사일 머리글을 누르면 그 기준 (빈 입사일은 맨 아래)
        const byName = (a.emp.name || '').localeCompare(b.emp.name || '', 'ko');
        if (leaveSumSort.key === 'name') return leaveSumSort.dir * byName;
        if (leaveSumSort.key === 'hire') {
            const x = a.emp.hireDate || '', y = b.emp.hireDate || '';
            if (!x || !y) return x === y ? byName : (x ? -1 : 1);
            return leaveSumSort.dir * x.localeCompare(y) || byName;
        }
        return b.remaining - a.remaining || byName;
    });
    // 머리글 정렬 표시: 직원명 '전체'로 볼 때만 (한 사람만 보면 정렬할 게 없으니 일반 머리글)
    const canSort = !pickName;
    const arrow = k => leaveSumSort.key === k ? (leaveSumSort.dir > 0 ? '▲' : '▼') : '↕';
    [['lvsum-sort-name', 'name', '이름'], ['lvsum-sort-hire', 'hire', '입사일']].forEach(([id, k, label]) => {
        const th = document.getElementById(id);
        if (!th) return;
        th.innerText = canSort ? `${label} ${arrow(k)}` : label;
        th.classList.toggle('lv-sort-th', canSort);
    });

    if (rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="color: #888;">${pickDept && !pickName && !pickStatus ? `${pickDept} 부서에 등록된 사원이 없습니다.` : pickStatus ? `${year}년 '${pickStatus}' 신청이 있는 직원이 없습니다.` : pickName ? `${pickName} 님은 사원정보에 없습니다.` : '등록된 사원이 없습니다.'}</td></tr>`;
        return;
    }
    tbody.innerHTML = rows.map(r => {
        const noHire = !r.emp.hireDate;
        const rate = r.entitlement > 0 ? Math.round((r.used / r.entitlement) * 100) : 0;
        // 잔여가 발생의 절반 이상이면 주황(사용촉진 대상), 마이너스면 빨강
        const remainColor = r.remaining < 0 ? 'var(--danger-color)' : (r.entitlement > 0 && r.remaining >= r.entitlement / 2 ? '#e67e22' : '#333');
        return `<tr>
            <td>${r.emp.name}${r.emp.department ? `<br><small style="color: #888;">${r.emp.department}</small>` : ''}</td>
            <td>${noHire ? '<span style="color: var(--danger-color);">미등록</span>' : r.emp.hireDate}</td>
            <td title="${noHire ? '' : r.detail.parts.map(p => `${p.date} ${p.label} ${p.days}일`).join('\n')}">${noHire ? '-' : formatDays(r.entitlement) + '일'}${!noHire && r.detail.yearTotal > r.entitlement ? `<br><small style="color: #888; white-space: nowrap;">연말까지 ${formatDays(r.detail.yearTotal)}일<br>다음 ${r.detail.next.slice(5).replace('-', '/')}</small>` : ''}</td>
            <td>${formatDays(r.used)}일</td>
            <td>${r.pending > 0 ? formatDays(r.pending) + '일' : '-'}</td>
            <td><b style="color: ${remainColor};">${noHire ? '-' : formatDays(r.remaining) + '일'}</b></td>
            <td>${noHire ? '-' : rate + '%'}</td>
        </tr>`;
    }).join('');
}

// 결재 칸 표시 (표 머리글 순서: 과장 / 전무)
function leaveSignStatusHtml(data) {
    if (data.imported) return '<span style="color: #888;">📁 이전 자료</span>';   // 엑셀로 올린 이전 내역 (종이 결재)
    if (data.adminApproval) {   // 관리자 대결: 서명된 칸은 그대로, 부재 결재자 한 칸(전무 우선)만 '관리자'
        const adminSlot = adminApprovalSlot(data.signatures);
        return ['manager', 'director'].map(slot => {
            const s = data.signatures && data.signatures[slot];
            if (s) return `✅ ${signatureDateText(s)}`;
            return slot === adminSlot ? `<span style="color: #2b8a3e; white-space: nowrap;" title="${(data.adminApproval.reason || '').replace(/"/g, '&quot;')}">🛡️ 관리자</span>` : '⬜';
        }).join(' / ');
    }
    return ['manager', 'director'].map(slot => {
        const s = data.signatures && data.signatures[slot];
        return s ? `✅ ${signatureDateText(s)}` : '⬜';
    }).join(' / ');
}

function renderLeaveRequestList(year) {
    const tbody = document.getElementById('leave-admin-tbody');
    if (!tbody) return;
    const pickName = document.getElementById('leave-search-name')?.value || '';
    const pickDept = document.getElementById('leave-search-dept')?.value || '';
    const pickStatus = document.getElementById('leave-search-status')?.value || '';
    const statusOk = s => !pickStatus || s === pickStatus || (pickStatus === "대기" && (s === "재전송" || s === "결재중"));
    const list = leaveAdminRequests
        .filter(({ data }) => data.fiscalYear === year && data.status !== "작성") // 회수(작성) 건 제외
        .filter(({ data }) => (!pickName || data.employeeName === pickName) && (!pickDept || leaveDeptOf(data.employeeName) === pickDept) && statusOk(leaveDisplayStatus(data)))
        // 제출일 또는 휴가 시작일 순 (▼ 최신순 / ▲ 오래된 순), 같으면 다른 기준도 같은 방향
        // (엑셀로 올린 이전 자료는 같은 신청일이 여러 건)
        .sort((a, b) => {
            const bySub = (a.data.submittedAt?.toMillis?.() || 0) - (b.data.submittedAt?.toMillis?.() || 0);
            const byStart = String(a.data.startDate || '').localeCompare(String(b.data.startDate || ''));
            return leaveSort.dir * (leaveSort.key === 'start' ? (byStart || bySub) : (bySub || byStart));
        });
    const arrow = leaveSort.dir < 0 ? '▼' : '▲';
    const thSub = document.getElementById('leave-sort-submitted'), thStart = document.getElementById('leave-sort-start');
    if (thSub) thSub.innerText = `제출일 ${leaveSort.key === 'submitted' ? arrow : '↕'}`;
    if (thStart) thStart.innerText = `휴가 기간 ${leaveSort.key === 'start' ? arrow : '↕'}`;

    // 제목 옆 건수: 조건이 있으면 '조건 · N건'
    const countEl = document.getElementById('leave-list-count');
    if (countEl) {
        const label = [pickDept, pickName, pickStatus && (pickStatus === "대기" ? "대기·결재중" : pickStatus)].filter(Boolean).join(' · ');
        countEl.innerText = `${label ? label + ' · ' : ''}${list.length}건`;
    }
    if (list.length === 0) {
        const cond = [pickDept, pickName, pickStatus && `'${pickStatus}'`].filter(Boolean).join(' · ');
        tbody.innerHTML = `<tr><td colspan="8" style="color: #888;">${year}년${cond ? ` ${cond}` : ''} 연차 신청 내역이 없습니다.</td></tr>`;
        return;
    }
    const statusColors = { "승인": "var(--success-color)", "반려": "var(--danger-color)", "승인취소": "var(--danger-color)", "대기": "#f39c12", "재전송": "#3498db", "결재중": "#007aff" };
    const btnStyle = "padding: 5px 8px; font-size: 12px; height: 32px; width: auto;";
    const dangerStyle = `${btnStyle} color: var(--danger-color); border-color: var(--danger-color);`;
    tbody.innerHTML = list.map(({ id, data }) => {
        const submitted = data.submittedAt ? data.submittedAt.toDate().toLocaleDateString() : '-';
        const st = leaveDisplayStatus(data);   // 과장 서명만 → '결재중' (전무 서명·관리자 승인이 있어야 '승인')
        const canReject = data.status === "대기" || data.status === "재전송" || st === "결재중";
        const canAdminApprove = ACTIVE_STATUSES.includes(data.status) && !leaveIsFinal(data);
        return `<tr>
            <td>${submitted}</td>
            <td>${data.employeeName}${leaveDeptOf(data.employeeName) ? `<br><small style="color: #888;">${leaveDeptOf(data.employeeName)}</small>` : ''}</td>
            <td>${leaveTypeLabel(data)}${data.breakWaiver ? `<br>${breakWaiverBadge(data)}` : ''}</td>
            <td class="lv-period">${periodSummary(data).split(' ~ ').map(x => `<span>${x}</span>`).join(' ~ ')}</td>
            <td>${formatDays(data.totalDays || 0)}일</td>
            <td>${leaveSignStatusHtml(data)}</td>
            <td><span class="status-badge" style="color: ${statusColors[st] || '#888'};">${st}</span></td>
            <td><div style="display: flex; flex-wrap: wrap; gap: 4px; justify-content: center;">
                <button onclick="viewLeaveDetail('${id}')" class="btn-batch-delete" style="${btnStyle}">상세보기</button>
                ${canAdminApprove ? `<button onclick="adminApproveLeave('${id}')" class="btn-batch-delete" style="${btnStyle} color: var(--success-color); border-color: var(--success-color);" title="결재자 부재 시 관리자가 대신 승인">관리자 승인</button>` : ''}
                ${canReject ? `<button onclick="rejectLeaveRequest('${id}')" class="btn-batch-delete" style="${dangerStyle}">반려</button>` : ''}
                ${st === "승인" ? `<button onclick="cancelLeaveApproval('${id}')" class="btn-batch-delete" style="${dangerStyle}">승인취소</button>` : ''}
            </div></td>
        </tr>`;
    }).join('');
}

function viewLeaveDetail(docId) {
    const req = leaveAdminRequests.find(r => r.id === docId);
    if (!req) return;
    const d = req.data;
    const sameEmployee = leaveAdminRequests.filter(r => r.data.employeeName === d.employeeName && r.data.employeePhone === d.employeePhone);
    document.getElementById('leave-detail-sheet').innerHTML = renderLeaveSheetHtml(d, sameEmployee);
    const extra = [];
    if (d.adminApproval) extra.push(`<div><b>관리자 승인(대결):</b> ${d.adminApproval.reason || ''} (${d.adminApproval.at?.toDate ? d.adminApproval.at.toDate().toLocaleString() : ''})</div>`);   // 관리자 계정은 기록만 하고 화면엔 안 보임
    if (d.rejectReason) extra.push(`<div><b>반려 사유:</b> ${d.rejectReason}</div>`);
    if (d.cancelReason) extra.push(`<div><b>승인취소 사유:</b> ${d.cancelReason} (${d.canceledAt ? d.canceledAt.toDate().toLocaleString() : ''})</div>`);
    document.getElementById('leave-detail-top').innerHTML = d.breakWaiver ? renderBreakWaiverAdmin(docId, d) : '';
    document.getElementById('leave-detail-extra').innerHTML = extra.join('');
    renderLeaveTypeEdit(docId, d);
    document.getElementById('leave-detail-modal').style.display = 'block';
}

// ☕ 휴게시간 미사용 요청 (근로기준법 제54조 제1항 단서): 연차 결재와 따로 회사가 승인/거절
function renderBreakWaiverAdmin(docId, d) {
    const bw = d.breakWaiver;
    const decided = bw.decidedAt?.toDate ? ` (${bw.decidedAt.toDate().toLocaleString()})` : '';
    const btn = (v, label, color) => `<button type="button" class="btn-batch-delete" ${color ? `style="color: ${color}; border-color: ${color};"` : ''} onclick="decideBreakWaiver('${docId}', '${v}')">${label}</button>`;
    return `<div class="bw-admin${bw.status === '승인' || bw.status === '거절' ? '' : ' pending'}">
        <b>☕ 휴게 미사용 요청</b>
        <span>${bw.date ? formatKoreanDate(bw.date) : ''} ${HALF_LABELS[bw.half] || ''}</span>
        <b style="color: ${BREAK_WAIVER_COLORS[bw.status] || '#888'};">${breakWaiverStatusText(bw)}</b>
        <div class="bw-actions">${bw.status === '승인' ? btn('거절', '승인 철회')
            : bw.status === '거절' ? btn('승인', '다시 승인')
            : btn('승인', '승인', 'var(--success-color)') + btn('거절', '거절', 'var(--danger-color)')}</div>
        <small>직원 요청 ${bw.checkedAt ? new Date(bw.checkedAt).toLocaleString() : ''}${decided ? ` · 회사 확인${decided}` : ''} · 승인하면 그날 4시간 근무 후 휴게 없이 퇴근</small>
    </div>`;
}
function decideBreakWaiver(docId, decision) {
    const req = leaveAdminRequests.find(r => r.id === docId);
    if (!req || !req.data.breakWaiver) return;
    let note = '';
    if (decision === '거절') {
        note = prompt('거절 사유 (업무 특성·안전 등, 직원에게 보임):', '업무상 휴게 부여 필요');
        if (note === null) return;
        note = note.trim();
    } else if (!confirm(`${req.data.employeeName} 님 ${req.data.breakWaiver.date} 휴게시간 미사용을 승인할까요?
→ 그날 4시간 근무 후 휴게 없이 바로 퇴근`)) return;
    const bw = { ...req.data.breakWaiver, status: decision, note,
        decidedBy: (auth.currentUser && auth.currentUser.email) || '', decidedAt: firebase.firestore.FieldValue.serverTimestamp() };
    db.collection('leave_requests').doc(docId).update({ breakWaiver: bw }).then(() => {
        req.data.breakWaiver = { ...bw, decidedAt: firebase.firestore.Timestamp.now() };
        applyLeaveFilters();
        viewLeaveDetail(docId);
    }).catch(err => alert('저장하지 못했어요: ' + err.message));
}

// ✏️ 휴가 종류 바꾸기: 년차·월차는 연차에서 차감, 여름휴가·경조사·기타(민방위·예비군 등)는 차감 안 함 (표시는 함)
function renderLeaveTypeEdit(docId, d) {
    const box = document.getElementById('leave-detail-type');
    if (!box) return;
    const cur = d.leaveType || 'annual';
    box.innerHTML = `
        <b>✏️ 종류 · 반차 바꾸기</b>
        <select id="lv-type-sel" onchange="document.getElementById('lv-type-etc').style.display = this.value === 'etc' ? '' : 'none'">
            ${Object.entries(LEAVE_TYPES).map(([k, t]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${t.label}${t.deduct ? ' (연차 차감)' : ' (차감 안 함)'}</option>`).join('')}
        </select>
        <input id="lv-type-etc" placeholder="예) 민방위, 예비군, 공가" value="${(d.leaveTypeEtc || '').replace(/"/g, '&quot;')}" style="${cur === 'etc' ? '' : 'display: none;'}">
        <select id="lv-half-sel" title="여러 날이면 오후반차 = 첫날, 오전반차 = 마지막 날이 0.5일">
            ${['full', 'am', 'pm'].map(k => `<option value="${k}" ${(d.halfDay === 'half' ? 'am' : (d.halfDay || 'full')) === k ? 'selected' : ''}>${HALF_LABELS[k]}</option>`).join('')}
        </select>
        <button type="button" onclick="saveLeaveType('${docId}')">변경</button>
        <small>지금: <b>${leaveTypeLabel(d)}${halfDayNote(d)}</b> · ${formatDays(d.totalDays || 0)}일 · ${isDeductible(d) ? '연차에서 차감' : '연차 차감 안 함'}</small>`;
}
function saveLeaveType(docId) {
    const req = leaveAdminRequests.find(r => r.id === docId);
    if (!req) return;
    const type = document.getElementById('lv-type-sel').value;
    const etc = type === 'etc' ? document.getElementById('lv-type-etc').value.trim() : '';
    if (type === 'etc' && !etc) { alert('기타 내용을 적어 주세요. (예: 민방위)'); return; }
    const label = type === 'etc' ? `기타(${etc})` : LEAVE_TYPES[type].label;
    // 반차: 날짜는 그대로, 하루면 그날 0.5일 / 여러 날이면 오후반차=첫날 · 오전반차=마지막 날만 0.5일 (신청 화면과 같은 규칙)
    const half = document.getElementById('lv-half-sel').value;
    const logs = (req.data.detailLogs || []).map(l => ({ ...l, type: 'full', days: 1 })).sort((x, y) => x.date.localeCompare(y.date));
    if (logs.length && half !== 'full') { const t = half === 'pm' ? logs[0] : logs[logs.length - 1]; t.type = half; t.days = 0.5; }
    const total = logs.reduce((s, l) => s + l.days, 0);
    const before = `${leaveTypeLabel(req.data)}${halfDayNote(req.data)} ${formatDays(req.data.totalDays || 0)}일`;
    const after = `${label}${halfDayNote({ ...req.data, halfDay: half })} ${formatDays(total)}일`;
    if (before === after) { alert('바뀐 내용이 없어요.'); return; }
    if (!confirm(`${req.data.employeeName} · ${periodSummary(req.data)}\n\n${before}  →  ${after}\n\n이렇게 바꿀까요? ${LEAVE_TYPES[type].deduct ? '연차에서 차감됩니다.' : '연차에서 차감되지 않고, 월별 현황에는 표시만 됩니다.'}`)) return;
    const upd = { leaveType: type, leaveTypeEtc: etc, deductible: LEAVE_TYPES[type].deduct, halfDay: half, detailLogs: logs, totalDays: total,
        typeChange: { from: before, to: after, at: firebase.firestore.FieldValue.serverTimestamp() } };
    // ☕ 휴게 미사용 요청: 전일로 바꾸면 없앰 (4시간 근무가 아니게 됨), 반차 날이 바뀌면 날짜만 맞춤
    const bwOld = req.data.breakWaiver;
    const halfLog = logs.find(l => l.type !== 'full');
    if (bwOld) upd.breakWaiver = halfLog ? { ...bwOld, date: halfLog.date, half: halfLog.type } : firebase.firestore.FieldValue.delete();
    db.collection('leave_requests').doc(docId).update(upd).then(() => {
        Object.assign(req.data, upd, { typeChange: { ...upd.typeChange, at: null } });
        if (bwOld && !halfLog) delete req.data.breakWaiver;
        applyLeaveFilters();
        viewLeaveDetail(docId);
    }).catch(err => alert('바꾸지 못했어요: ' + err.message));
}

function closeLeaveDetail() {
    document.getElementById('leave-detail-modal').style.display = 'none';
}

// 관리자 승인(대결): 결재자(전무 등) 부재 시 관리자가 사유를 적고 대신 승인 - 본인이 본인 신청서에 서명하지 않도록
// 결재칸의 빈 칸에는 '관리자 승인'으로 표시, 사유·시각·관리자 계정 기록, 보낸 서명 링크는 무효화
function adminApproveLeave(docId) {
    const req = leaveAdminRequests.find(r => r.id === docId);
    if (!req) return;
    const d = req.data;
    const reason = prompt(`${d.employeeName} 님 ${leaveTypeLabel(d)} ${formatDays(d.totalDays || 0)}일 (${periodSummary(d)})\n관리자가 대신 승인합니다. 사유를 입력하세요:`, "결재자 부재로 관리자 승인");
    if (reason === null) return;
    db.collection("leave_requests").doc(docId).update({
        status: "승인",
        adminApproval: {
            reason: reason.trim() || "관리자 대결",
            by: (auth.currentUser && auth.currentUser.email) || "",
            at: firebase.firestore.FieldValue.serverTimestamp()
        },
        approvedAt: d.approvedAt || firebase.firestore.FieldValue.serverTimestamp(),
        signLink: firebase.firestore.FieldValue.delete()
    }).then(() => {
        // ☕ 휴게 미사용 요청이 아직 대기면 같이 물어봄 (따로 결정 가능 - 취소하면 대기로 남음)
        const bw = d.breakWaiver;
        if (bw && (!bw.status || bw.status === '요청') &&
            confirm(`관리자 승인되었습니다.

☕ ${bw.date} 휴게시간 미사용 요청도 있어요.
같이 승인할까요? (취소 = 나중에 상세보기에서 결정)`)) {
            return db.collection("leave_requests").doc(docId).update({ breakWaiver: { ...bw, status: '승인', note: '',
                decidedBy: (auth.currentUser && auth.currentUser.email) || '', decidedAt: firebase.firestore.FieldValue.serverTimestamp() } })
                .then(() => { alert("휴게 미사용도 승인되었습니다."); loadLeaveAdmin(); });
        }
        if (!bw || bw.status === '승인' || bw.status === '거절') alert("관리자 승인되었습니다.");
        loadLeaveAdmin();
    })
      .catch(err => { console.error("관리자 승인 실패:", err); alert("승인 중 오류가 발생했습니다."); });
}

// 반려: 서명 전(대기·재전송) 신청만 가능 → 사원이 재작성 가능
function rejectLeaveRequest(docId) {
    const reason = prompt("반려 사유를 입력하세요:");
    if (reason === null) return;
    db.collection("leave_requests").doc(docId).update({
        status: "반려",
        rejectReason: reason.trim() || "사유 미입력",
        signLink: firebase.firestore.FieldValue.delete() // 보낸 서명 링크도 무효화
    }).then(() => { alert("반려되었습니다."); loadLeaveAdmin(); })
      .catch(err => { console.error("반려 실패:", err); alert("반려 중 오류가 발생했습니다."); });
}

// 승인취소: 잘못 승인된 경우에만 관리자가 사용 (서명 기록은 그대로 남고, 사유·시각 기록)
function cancelLeaveApproval(docId) {
    const reason = prompt("승인취소 사유를 입력하세요 (필수):\n※ 서명 기록은 그대로 남고, 이 신청은 연차 사용에서 제외됩니다.");
    if (reason === null) return;
    if (!reason.trim()) { alert("승인취소 사유를 입력해야 합니다."); return; }
    db.collection("leave_requests").doc(docId).update({
        status: "승인취소",
        cancelReason: reason.trim(),
        canceledAt: firebase.firestore.FieldValue.serverTimestamp(),
        signLink: firebase.firestore.FieldValue.delete()
    }).then(() => { alert("승인취소 되었습니다."); loadLeaveAdmin(); })
      .catch(err => { console.error("승인취소 실패:", err); alert("승인취소 중 오류가 발생했습니다."); });
}
