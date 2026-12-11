// 📝 연장근로 결재 (관리자) - 검색 · 목록 · 승인/반려 · 상세 · 인쇄 · 수당 계산 (admin-ot.js)

function bindSearchAndActionEvents() {
    const selectEl = document.getElementById('search-employee-name');
    if (selectEl) {
        selectEl.addEventListener('change', () => {
            applyFilters();
        });
    }
    // 부서를 바꾸면 직원명 목록을 그 부서 사람으로 줄이고 바로 조회
    const deptEl = document.getElementById('search-dept');
    if (deptEl) {
        deptEl.addEventListener('change', () => {
            fillOtNameOptions();
            applyFilters();
        });
    }
    const statusEl = document.getElementById('search-status');
    if (statusEl) {
        statusEl.addEventListener('change', () => {
            applyFilters();
        });
    }
}

// 2. 🔍 검색용 드롭다운 메뉴에 DB의 사원 리스트 뿌리기
// 부서 목록도 같이 (👥 직원 관리의 부서) - 부서를 고르면 직원명은 그 부서 사람만
let otSearchEmployees = [];
function loadSearchEmployeeList() {
    const selectEl = document.getElementById('search-employee-name');
    if (!selectEl) return;

    db.collection("employees").orderBy("name", "asc").get()
        .then((snapshot) => {
            otSearchEmployees = snapshot.docs.map(doc => doc.data()).filter(e => e.name);
            fillDeptOptions(document.getElementById('search-dept'), otSearchEmployees, '전체');
            fillOtNameOptions();
        })
        .catch((error) => {
            console.error("검색용 사원 목록 로드 중 오류:", error);
        });
}

// 부서 드롭다운 채우기 (가나다순, 고른 값 유지) - 연장근로·연차·급여 공용
function fillDeptOptions(sel, employees, allLabel) {
    if (!sel) return;
    const keep = sel.value;
    const depts = [...new Set(employees.map(e => (e.department || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
    const esc = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    sel.innerHTML = `<option value="">${allLabel}</option>` + depts.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    sel.value = depts.includes(keep) ? keep : '';
}

function fillOtNameOptions() {
    const selectEl = document.getElementById('search-employee-name');
    if (!selectEl) return;
    const dept = document.getElementById('search-dept')?.value || '';
    const keep = selectEl.value;
    const names = otSearchEmployees.filter(e => !dept || (e.department || '').trim() === dept).map(e => e.name);
    selectEl.innerHTML = '<option value="">선택</option>';
    names.forEach(n => {
        const option = document.createElement('option');
        option.value = n;
        option.innerText = n;
        selectEl.appendChild(option);
    });
    selectEl.value = names.includes(keep) ? keep : '';
}

// 4. 📅 기간 퀵 버튼 설정 헬퍼 함수
function setDateRange(rangeType) {
    const startDateInput = document.getElementById('search-start-date');
    const endDateInput = document.getElementById('search-end-date');
    if (!startDateInput || !endDateInput) return;

    const today = new Date();
    today.setHours(23, 59, 59, 999); // 오늘의 끝 시간 설정
    
    let start = new Date();
    start.setHours(0, 0, 0, 0); // 오늘의 시작 시간 설정

    if (rangeType === 'all') {
        startDateInput.value = '';
        endDateInput.value = '';
        return;
    }

    switch (rangeType) {
        case 'today':
            // start는 그대로 오늘 시작일시 사용
            break;
        case '3days':
            start.setDate(today.getDate() - 2);
            break;
        case 'week':
            start.setDate(today.getDate() - 6);
            break;
        case 'month':
            start.setMonth(today.getMonth() - 1);
            break;
        case '6months':
            start.setMonth(today.getMonth() - 6);
            break;
        case 'year':
            start.setFullYear(today.getFullYear() - 1);
            break;
    }

    // YYYY-MM-DD 포맷 변환 후 투입
    startDateInput.value = start.toISOString().split('T')[0];
    endDateInput.value = today.toISOString().split('T')[0];
}

// 필터 통합 실행 호출
function applyFilters() {
    const searchName = document.getElementById('search-employee-name')?.value || "";
    const searchStatus = document.getElementById('search-status')?.value || "전체";
    const startDateVal = document.getElementById('search-start-date')?.value || "";
    const endDateVal = document.getElementById('search-end-date')?.value || "";

    const searchDept = document.getElementById('search-dept')?.value || "";

    currentTabStatus = searchStatus;
    loadAdminData(searchName, searchStatus, startDateVal, endDateVal, searchDept);
}

function logoutAdmin() {
    auth.signOut().then(() => location.reload()); // 새로고침하면 관리자 로그인 화면으로 돌아감
}

// 초과수당 시급은 급여 관리와 같은 계산을 씀 → js/payroll-core.js 의 expenseWageInfo() 하나만 고치면 두 화면이 같이 바뀜
// 신청서마다 그 신청의 귀속 월(requestMonth) 급여조건으로 계산 (연봉 인상 이력 반영)
function wageInfoFor(nameKey, req) {
    const who = empMapCache[nameKey];
    if (!who) return { wage: 10000, label: '사원 미등록', ordinary: false };
    return expenseWageInfo(who.profile, who.employee, requestMonth(req));
}

// 6. 결재 내역 로드 (사원별 경비 시급·고정OT 반영)
function loadAdminData(searchName = "", targetStatus = "전체", startDateVal = "", endDateVal = "", searchDept = "") {
    // 1) 전체 사원의 급여조건·고정OT 매핑 맵 생성
    Promise.all([db.collection("employees").get(), db.collection("payroll_profiles").get()]).then(([empSnapshot, profSnapshot]) => {
        const profiles = {};
        profSnapshot.forEach(doc => { profiles[doc.id] = doc.data(); });
        // 경비 시급 기준 1회 설정 (js/payroll-core.js) - 결재 화면을 먼저 열어도 같은 기준으로 보이게
        applyExpenseBasisDefaults(profiles, empSnapshot.docs.map(d => ({ id: d.id, ...d.data() })));
        const empMap = {}, limitMap = {};
        empSnapshot.forEach(doc => {
            const emp = doc.data();
            if (emp.name) {
                const cleanName = emp.name.trim();
                empMap[cleanName] = { employee: { id: doc.id, ...emp }, profile: profiles[doc.id] || {} };
                limitMap[cleanName] = getFixOtLimits(emp);
            }
        });
        empMapCache = empMap;
        limitMapCache = limitMap;

        // 2) 신청 내역 가져오기
        let query = db.collection("overtime_requests");
        
        if (targetStatus && targetStatus !== "전체") {
            query = query.where("status", "==", targetStatus);
        }
        if (searchName) {
            query = query.where("employeeName", "==", searchName);
        }
        
        query.get().then(snapshot => {
            const tbody = document.getElementById('admin-tbody');
            if (!tbody) return;

            const titleEl = document.getElementById('table-title');
            if (titleEl) {
                if (targetStatus === '전체') titleEl.innerHTML = "📜 전체 결재 내역";
                else if (targetStatus === '대기') titleEl.innerHTML = "📜 결재 대기 내역";
                else if (targetStatus === '재전송') titleEl.innerHTML = "📜 결재 재전송 내역";
                else if (targetStatus === '승인') titleEl.innerHTML = "📜 결재 승인 내역";
                else if (targetStatus === '반송') titleEl.innerHTML = "📜 결재 반송 내역";
            }
            
            if (snapshot.empty) {
                tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 20px; color: #888;">내역이 존재하지 않습니다.</td></tr>`;
                return;
            }

            let docs = snapshot.docs;

            if (startDateVal || endDateVal) {
                const startLimit = startDateVal ? new Date(startDateVal + "T00:00:00") : null;
                const endLimit = endDateVal ? new Date(endDateVal + "T23:59:59") : null;

                docs = docs.filter(doc => {
                    const data = doc.data();
                    if (!data.submittedAt) return false;
                    const subDate = data.submittedAt.toDate();
                    
                    if (startLimit && subDate < startLimit) return false;
                    if (endLimit && subDate > endLimit) return false;
                    return true;
                });
            }

            // 부서: 신청서 이름 → 직원 관리의 부서
            const deptOf = name => ((empMap[(name || '').trim()] || {}).employee || {}).department || '';
            if (searchDept) docs = docs.filter(doc => deptOf(doc.data().employeeName).trim() === searchDept);

            if (docs.length === 0) {
                tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 20px; color: #888;">${searchDept ? `${searchDept} 부서의 ` : '지정된 기간 내의 '}결재 내역이 존재하지 않습니다.</td></tr>`;
                return;
            }

            const sortedDocs = docs.sort((a, b) => {
                const dateA = a.data().submittedAt ? a.data().submittedAt.toDate() : new Date(0);
                const dateB = b.data().submittedAt ? b.data().submittedAt.toDate() : new Date(0);
                return dateB - dateA; 
            });

            tbody.innerHTML = sortedDocs.map(doc => {
                const data = doc.data();
                const formattedDate = data.submittedAt ? data.submittedAt.toDate().toLocaleDateString() : "-";
                
                // 💰 신청서의 직원명과 사원 DB 이름 매칭
                const empNameKey = data.employeeName ? data.employeeName.trim() : "";
                const empWage = wageInfoFor(empNameKey, data).wage;
                const payInfo = calculateOvertimePay(data.detailLogs, empWage, limitMap[empNameKey]);

                let statusColor = "var(--success-color)";
                if (data.status === '반송') statusColor = "var(--danger-color)";
                else if (data.status === '재전송') statusColor = "#3498db";
                else if (data.status === '대기') statusColor = "#f39c12";

                return `<tr>
                    <td>${formattedDate}</td>
                    <td>${data.employeeName}${deptOf(data.employeeName) ? `<br><small style="color: #888;">${deptOf(data.employeeName)}</small>` : ''}</td>
                    <td>${data.employeePhone ? data.employeePhone.slice(-4) : "-"}</td>
                    <td><b>${data.totalHours} 시간</b></td>
                    <td>
                        ${payInfo.overtimePay > 0
                            ? `<b style="color: var(--danger-color);">${payInfo.overtimePay.toLocaleString()}원</b>`
                            : `<small style="color: #888;">고정OT 범위 내</small>`}
                    </td>
                    <td>
                        <span class="status-badge" style="color: ${statusColor};">${data.status}</span>
                    </td>
                    <td style="text-align: center;">
                        <div style="display: inline-flex; gap: 4px; justify-content: center; align-items: center; width: 100%;">
                            <button onclick="viewDetails('${doc.id}')" class="btn-batch-delete" style="padding: 5px 8px; font-size: 12px; height: 32px; white-space: nowrap;">상세보기</button>
                            ${(data.status === '대기' || data.status === '재전송') ? `
                                <button onclick="processRequest('${doc.id}', '승인')" class="btn-submit" style="background-color: var(--success-color); padding: 5px 10px; font-size: 12px; height: 32px; white-space: nowrap;">승인</button>
                                <button onclick="processRequest('${doc.id}', '반송')" class="btn-batch-delete" style="color: var(--danger-color); border-color: var(--danger-color); padding: 5px 10px; font-size: 12px; height: 32px; white-space: nowrap;">반송</button>
                            ` : ''}
                        </div>
                    </td>
                </tr>`;
            }).join('');
        }).catch(err => console.error("결재 내역 불러오기 실패:", err));
    }).catch(err => console.error("사원 시급 로드 실패:", err));
}

// 단건 승인/반송 처리
function processRequest(docId, status) {
    let updateData = { status };
    if (status === '반송') {
        const reason = prompt("반송 사유를 입력하세요 (빈 칸으로 확인 누르면 기본 문구 입력):");
        if (reason === null) return; 
        updateData.rejectReason = reason.trim() === "" ? "관리자 일괄 반송(사유 생략)" : reason;
    }
    
    db.collection("overtime_requests").doc(docId).update(updateData).then(() => {
        // 승인되면 그 사원·그 달 경비(초과근무수당) 명세서를 자동으로 만들거나 다시 계산 (js/payroll-core.js)
        if (status === '승인') return onOvertimeApproved(docId);
    }).then(() => {
        alert("처리되었습니다.");
        applyFilters(); // 필터 유지를 반영한 새로고침
    });
}

// 7. 결재 건별 상세 내역 
function viewDetails(docId) {
    db.collection("overtime_requests").doc(docId).get().then(doc => {
        if (!doc.exists) return alert("신청 내역을 찾을 수 없습니다.");
        const data = doc.data();
        const sheet = document.getElementById('modal-sheet');
        if (!sheet) return;
        detailPrintData = data;

        const logs = Array.isArray(data.detailLogs) ? data.detailLogs : [];
        const empNameKey = data.employeeName ? data.employeeName.trim() : "";
        const wageInfo = wageInfoFor(empNameKey, data);
        const limits = limitMapCache[empNameKey] || FIX_OT_LIMITS;
        const payInfo = calculateOvertimePay(logs, wageInfo.wage, limits);
        renderPaySummary(data.employeeName || "-", wageInfo, payInfo, limits);
        detailPrintPay = { wageInfo, payInfo, limits };

        // 아래 내역: 직원 화면 제출내역조회·인쇄와 같은 확인서 양식 (사유까지 보임)
        sheet.innerHTML = renderOvertimeSheetHtml(data, { pay: detailPrintPay });   // 관리자만: 초과수당 정산 줄 포함
        document.getElementById('detail-modal').style.display = "flex";
        const box = document.querySelector('#detail-modal .modal-content');
        if (box) box.scrollTop = 0;
    });
}

function closeModal() {
    document.getElementById('detail-modal').style.display = "none";
}

// 🖨️ 상세보기 인쇄: 따로 만든 인쇄 창(iframe)에 양식만 넣어 인쇄 (관리자 화면·다른 창은 안 찍힘)
// 연장근로 → 직원 화면과 같은 '연장근로 신청 확인서' (js/shared/ot-sheet.js) · 연차 → 상세보기에 보이는 휴가신청서 그대로
let detailPrintData = null, detailPrintPay = null;
function printHtmlInFrame(html, title) {
    const old = document.getElementById('detail-print-frame');
    if (old) old.remove();
    const frame = document.createElement('iframe');
    frame.id = 'detail-print-frame';
    frame.style.cssText = 'position: fixed; right: 0; bottom: 0; width: 0; height: 0; border: 0;';
    document.body.appendChild(frame);
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
        .map(l => `<link rel="stylesheet" href="${l.href}">`).join('');
    const doc = frame.contentDocument;
    doc.open();
    doc.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><base href="${location.href}"><title>${title}</title>${links}
        <style>
            @page { size: A4; margin: 10mm; }
            html, body { margin: 0; padding: 0; background: #fff; }
            /* style.css 인쇄 규칙(#print-modal만 보이게)을 이 창에서는 풀어 줌 */
            body, body * { visibility: visible !important; }
            * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        </style></head><body>${html}</body></html>`);
    doc.close();
    const waits = Array.from(doc.querySelectorAll('link')).map(link => new Promise(resolve => { if (link.sheet) resolve(); else link.onload = link.onerror = resolve; }))
        .concat(Array.from(doc.images).map(img => img.complete ? Promise.resolve()
            : new Promise(resolve => { img.onload = img.onerror = resolve; })));
    Promise.all(waits).then(() => {
        printFrameAndReturnFocus(frame);
    });
}

function printOvertimeDetail() {
    if (!detailPrintData) return;
    printOvertimeSheetA4(detailPrintData, { pay: detailPrintPay });   // 직원 화면 인쇄와 같은 함수 (js/shared/ot-sheet.js)
}

function printLeaveDetail() {
    const sheet = document.getElementById('leave-detail-sheet').innerHTML;
    const extra = document.getElementById('leave-detail-extra').innerHTML;
    printHtmlInFrame(sheet + (extra ? `<div style="margin: 12px 15mm 0; font-size: 12px;">${extra}</div>` : ''), '휴가신청서');
}

// 💰 상세보기 상단 요약: 구분별 사용/한도(사원 화면과 동일 형식) + 가산율별 초과수당 + 총 지급액
function renderPaySummary(name, wageInfo, payInfo, limits = FIX_OT_LIMITS) {
    const wageText = wageInfo.wage.toLocaleString(undefined, { maximumFractionDigits: wageInfo.ordinary ? 2 : 0 });
    const box = document.getElementById('modal-summary');
    if (!box) return;
    const labels = { overtime: '연장', holiday: '휴일', night: '야간' };
    const overKeys = Object.keys(limits).filter(k => payInfo.used[k] > limits[k]);

    const usage = Object.keys(limits).map(k => {
        const color = overKeys.includes(k) ? 'var(--danger-color)' : '#888';
        return `<span style="color: ${color};">${labels[k]} ${payInfo.used[k].toFixed(1)}/${Math.floor(limits[k] * 2) / 2}</span>`;
    }).join(' · ');

    const badge = overKeys.length > 0
        ? `<span class="status-badge over-ot">★초과수당 지급대상 (${overKeys.map(k => labels[k]).join('·')} 초과)</span>`
        : `<span class="status-badge under-ot">고정OT 범위 내</span>`;

    const lines = payInfo.lines.map(l =>
        `<div style="display: flex; justify-content: space-between;">
            <span>${labels[l.bucket]} 초과 ${Math.round(l.hours * 100) / 100}h × ${Math.round(l.rate * 100)}%</span>
            <span>${Math.round(l.pay).toLocaleString()}원</span>
        </div>`
    ).join('');

    box.innerHTML = `
        <div style="font-weight: bold; margin-bottom: 6px;">${name} · 초과수당 시급 ${wageText}원 <small style="color: #888; font-weight: normal;">(${wageInfo.label})</small></div>
        <div style="margin-bottom: 8px;">${usage}</div>
        <div style="margin-bottom: 10px;">${badge}</div>
        ${lines ? `<div style="border-top: 1px solid #dee2e6; padding-top: 8px;">${lines}</div>` : ''}
        <div style="display: flex; justify-content: space-between; border-top: 1px solid #dee2e6; margin-top: 8px; padding-top: 8px; font-weight: bold;">
            <span>총 지급액 <small style="color: #888; font-weight: normal;">(10원 단위 반올림)</small></span>
            <span style="color: ${payInfo.overtimePay > 0 ? 'var(--danger-color)' : '#888'};">${payInfo.overtimePay.toLocaleString()}원</span>
        </div>`;
}



// 💰 초과근무 수당 계산 함수 (날짜순으로 고정시간을 채우고, 넘긴 시간은 해당 가산율로 지급)
function calculateOvertimePay(detailLogs, hourlyWage = 10000, limits = FIX_OT_LIMITS) {
    const used = { overtime: 0, holiday: 0, night: 0 };
    const over = { overtime: 0, holiday: 0, night: 0 };
    const lineMap = {}; // 구분·가산율별 초과시간/금액 (상세보기 요약용)
    let overtimePay = 0;

    const logs = Array.isArray(detailLogs) ? [...detailLogs] : [];
    logs.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    logs.forEach(log => {
        splitWorkLog(log).forEach(({ bucket, rate, hours }) => {
            if (hours <= 0) return;
            const remain = Math.max(0, limits[bucket] - used[bucket]);
            const overHours = Math.max(0, hours - remain);
            used[bucket] += hours;
            over[bucket] += overHours;
            overtimePay += overHours * hourlyWage * rate;
            if (overHours > 0) {
                const key = `${bucket}_${rate}`;
                if (!lineMap[key]) lineMap[key] = { bucket, rate, hours: 0, pay: 0 };
                lineMap[key].hours += overHours;
                lineMap[key].pay += overHours * hourlyWage * rate;
            }
        });
    });
    const order = { overtime: 0, holiday: 1, night: 2 };
    const lines = Object.values(lineMap).sort((a, b) => order[a.bucket] - order[b.bucket] || a.rate - b.rate);

    overtimePay = Math.round(overtimePay / 10) * 10; // 10원 단위 반올림 (계좌 송금 단위)
    // 야간 초과는 연장/휴일 초과와 같은 시간이므로 초과시간 합계에는 넣지 않음
    const overtimeHours = Math.round((over.overtime + over.holiday) * 100) / 100;

    if (overtimePay <= 0) {
        return { overtimeHours: 0, overtimePay: 0, used, over, lines: [], text: "초과 없음 (고정OT 범위 내)" };
    }
    const labels = { overtime: '연장', holiday: '휴일', night: '야간' };
    const detail = Object.keys(over)
        .filter(k => over[k] > 0)
        .map(k => `${labels[k]} ${Math.round(over[k] * 100) / 100}h`)
        .join(', ');
    return {
        overtimeHours: overtimeHours,
        overtimePay: overtimePay,
        used,
        over,
        lines,
        text: `${detail} 초과 (${overtimePay.toLocaleString()}원)`
    };
}
