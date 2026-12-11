// ==========================================
// 💵 급여 관리 ③ 사원 정보 (payroll-employee.js)
// 사원 정보 화면(근로계약서 임금구성표), 사원 등록/수정/삭제, 사원정보 엑셀 받기/올리기(양식 기억·수식)
// ==========================================

// ---------- 사원 정보 (근로계약서 임금구성표 모양) ----------
// 왼쪽: 항목별 1주 / 월 시간 / 가산 / 금액 표 (초과근무는 '월 시간'을 넘은 시간부터라 그 열을 강조)
// 오른쪽: 인적사항 · 4대보험 (작게)
function renderPayInfoPane() {
    const e = emp(P.selectedId), p = profFor(P.selectedId, P.month);
    const s = calcPayStructure(p, e);
    const fixed = getFixOtLimits(e);
    const week = e.fixedOtWeek || {};
    const type = payTypeOf(p);
    const fp = p.fixedPay || {};
    const dl = (rows) => `<dl class="pay-dl">${rows.filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v || '-'}</dd>`).join('')}</dl>`;
    const m = (v) => num(v) ? won(v) : '';
    const blank = '<span class="sub">—</span>';
    const h = (v) => v === undefined || v === null || v === '' ? blank : `${v}h`;
    const row = (label, w, mo, wt, amt) => `<tr><td>${label}</td><td class="r">${w}</td><td class="r key">${mo}</td><td class="r">${wt}</td><td class="r">${amt}</td></tr>`;
    const pay = s ? s.pay : {};
    let rows = '';
    if (type === 'annual') {
        rows = row('기본급', '40h', '209h', blank, s ? won(pay.base) : '-')
            + row('연장근로수당', h(week.overtime), h(fixed.overtime), s ? h(s.weighted.overtime) : blank, s ? won(pay.overtime) : '-')
            + row('휴일근로수당', h(week.holiday), h(fixed.holiday), s ? h(s.weighted.holiday) : blank, s ? won(pay.holiday) : '-')
            + row('야간근로수당', h(week.night), h(fixed.night), s ? h(s.weighted.night) : blank, s ? won(pay.night) : '-');
    } else {
        rows = row('기본급', '40h', '209h', blank, m(fp.base) || '-')
            + row('연장근로수당', h(week.overtime), h(fixed.overtime), blank, m(fp.overtime) || '-')
            + row('휴일·야근수당', `${h(week.holiday)} / ${h(week.night)}`, `${h(fixed.holiday)} / ${h(fixed.night)}`, blank, m(fp.holidayNight) || '-');
    }
    const allow = [['식대', p.mealAllowance, '비과세'], ['차량유지비', p.vehicleAllowance, '비과세'], ['직책수당', p.positionAllowance], ['현장수당', p.siteAllowance]]
        .filter(([, v]) => num(v) > 0)
        .map(([k, v, tag]) => row(`${k}${tag ? ` <span class="pay-chip-sm">${tag}</span>` : ''}`, '', '', '', won(v))).join('');
    const total = `<tr class="tot"><td>월 합계</td><td></td><td class="key"></td><td class="r">${s && s.type === 'annual' ? h(s.totalHours) : ''}</td><td class="r">${s ? won(s.monthly) : '-'}</td></tr>`;
    const history = (p.payHistory || []).length > 1 ? p.payHistory.slice().reverse().map(x =>
        `${x.from === '0000-00' ? '처음' : x.from + '분부터'} · ${x.payType === 'fixed' ? '고정 ' + won(sumValues(x.fixedPay) + num(x.mealAllowance) + num(x.vehicleAllowance) + num(x.positionAllowance) + num(x.siteAllowance)) : '연봉 ' + won(x.annualSalary)}`).join('<br>') : '';
    const title = type === 'annual' ? `연봉 ${won(p.annualSalary)} · 월 ${s ? won(s.monthly) : '-'}` : `고정 금액 · 월 ${s ? won(s.monthly) : '-'}`;

    document.getElementById('pay-pane').innerHTML = `
        <div class="pay-info-grid contract">
            <div>
                <div class="pay-card lock"><h4>🔒 임금 구성 <small class="sub" style="font-weight: normal;">${title}</small></h4>
                    <table class="pay-wage-tbl">
                        <tr><th>항목</th><th class="r">1주</th><th class="r key">월 시간</th><th class="r">가산</th><th class="r">금액</th></tr>
                        ${rows}${allow}${total}
                    </table>
                    <div class="pay-wage-note">⏱ 초과근무는 <b>월 시간</b>(연장 ${fixed.overtime}h · 휴일 ${fixed.holiday}h · 야간 ${fixed.night}h)을 넘은 시간부터 경비로 계산해요</div>
                    ${dl([
                        ['급여 형태', type === 'annual' ? '연봉 자동 (포괄)' : '고정 금액'],
                        s && s.type === 'annual' ? ['통상시급', `${won2(s.ordinaryWage)}원 <small class="sub">자동</small>`] : null,
                        ['경비 시급', s ? (s.ordinaryBasis ? `${won2(s.expenseWage)}원 <small class="sub">통상시급 (고정OT 시급)</small>` : `${won(s.expenseWage)}원 <small class="sub">월급÷209</small>`) : (p.legacyHourlyWage ? `${won(p.legacyHourlyWage)}원 <small class="sub">예전 통상시급</small>` : '')],
                        ['명절상여', p.holidayBonus ? `설·추석 각 ${won(p.holidayBonus)} · 연 ${won(p.holidayBonus * 2)} <small class="sub">(통상시급에 월 ${won(p.holidayBonus * 2 / 12)} 포함)</small>` : ''],
                        history ? ['변경 이력', history] : null
                    ])}
                </div>
            </div>
            <div>
                <div class="pay-card"><h4>인적사항</h4>${dl([
                    ['사원번호', esc(e.empNo)], ['전화 뒷4자리', esc(e.phoneLast4)],
                    ['부서 / 직위', `${esc(e.department || '-')} / ${esc(e.position || '-')}`],
                    ['입사일', esc(e.hireDate)], ['퇴사일', esc(e.resignDate)],
                    ['급여명세서', isTarget(e.id) ? '발급 대상' : '대상 아님'],
                    ['생년월일 🔒', esc(p.birthDate)], ['이메일 🔒', esc(p.email)], ['입금 계좌 🔒', esc(p.bankAccount)]
                ])}</div>
                <div class="pay-card"><h4>4대보험 · 소득세 <small class="sub" style="font-weight: normal;">급여대장 불러오면 자동 갱신</small></h4>${dl([
                    ['국민연금 기준', p.pensionBase === 0 ? '미가입' : (p.pensionBase ? won(p.pensionBase) : '이번 달 과세급여')],
                    ['건강보험 기준', p.healthBase ? won(p.healthBase) : '이번 달 과세급여'],
                    ['고용보험', p.employmentInsured === false ? '미가입' : '가입'],
                    ['소득세 (월)', p.incomeTaxDefault !== undefined ? `${won(p.incomeTaxDefault)}원 <small class="sub">${p.incomeTaxMonth ? p.incomeTaxMonth + ' 회계사무소' : ''}</small>` : '']
                ])}</div>
            </div>
        </div>
        <!-- 급여 관리는 보기만 · 등록·수정·삭제는 👥 직원 관리 탭에서 (사용자 결정 2026-11-23) -->
        <div class="pay-view-only">
            <span>👁 보기 전용 · 사원 정보 등록·수정·삭제는 직원 관리 탭에서 해요</span>
            <a href="#" onclick="editInStaffTab('${e.id}'); return false;">👥 직원 관리에서 수정 →</a>
        </div>`;
}

// ------------------------------------------
// 사원 등록 / 수정 / 삭제 (기본정보는 employees, 🔒 급여정보는 payroll_profiles에 따로 저장)
// ------------------------------------------
const EMP_TEXT_FIELDS = ['name', 'phone', 'empNo', 'birth', 'email', 'bank', 'dept', 'position', 'hire', 'resign', 'fixOt', 'fixHol', 'fixNight'];
const EMP_MONEY_FIELDS = ['annual', 'fBase', 'fOt', 'fHn', 'posAllow', 'meal', 'vehicle', 'site', 'bonus', 'pensionBase', 'healthBase'];

function openPayEmpModal(empId = null) {
    P.editingEmpId = empId;
    const e = empId ? emp(empId) : {};
    const p = empId ? profFor(empId, P.month) : {};
    const fixed = getFixOtLimits(e);
    const fp = p.fixedPay || {};
    document.getElementById('pe-from').value = P.month;
    document.getElementById('pe-from-wrap').style.display = empId ? '' : 'none';
    const m = (v) => (v === undefined || v === null || v === '') ? '' : won(v);
    const v = {
        name: e.name, phone: e.phoneLast4, empNo: e.empNo, birth: p.birthDate, email: p.email, bank: p.bankAccount,
        dept: e.department, position: e.position, hire: e.hireDate, resign: e.resignDate,
        fixOt: fixed.overtime, fixHol: fixed.holiday, fixNight: fixed.night,
        annual: m(p.annualSalary), fBase: m(fp.base), fOt: m(fp.overtime), fHn: m(fp.holidayNight),
        posAllow: m(p.positionAllowance), meal: empId ? m(p.mealAllowance) : '200,000', vehicle: m(p.vehicleAllowance),
        site: m(p.siteAllowance), bonus: empId ? m(p.holidayBonus) : '200,000',
        pensionBase: m(p.pensionBase), healthBase: m(p.healthBase)
    };
    fillEmpPickOptions(v.dept, v.position);   // 부서·직위 목록 먼저 채우고 값 넣기
    [...EMP_TEXT_FIELDS, ...EMP_MONEY_FIELDS].forEach(k => { document.getElementById('pe-' + k).value = v[k] ?? ''; });
    document.getElementById('pe-expBasis').value = p.expenseWageBasis === 'ordinary' ? 'ordinary' : 'monthly';
    document.getElementById('pe-empIns').checked = p.employmentInsured !== false;
    document.getElementById('pe-target').checked = empId ? p.payslipTarget === true : true;
    document.getElementById('pe-leaveTarget').checked = empId ? isLeaveTarget(e) : true;   // 연차신청서 대상 (leave-common.js)
    setEmpPayType(payTypeOf(p));
    // 이름·전화번호는 연장근로·연차 신청과 연결되어 있어 수정 시 잠금
    document.getElementById('pe-name').disabled = !!empId;
    document.getElementById('pe-phone').disabled = !!empId;
    document.getElementById('pay-emp-title').innerText = empId ? `사원 정보 수정 (${e.name})` : '사원 등록';
    updateEmpCalcPreview();
    document.getElementById('pay-emp-modal').style.display = 'flex';
}

// 👔 직위 목록 (낮은 직위 → 높은 직위) · 목록에 없는 기존 값은 그 사람 창에서만 뒤에 붙음 (값이 지워지지 않게)
const EMP_POSITIONS = ['사원', '주임', '대리', '과장', '차장', '부장', '이사', '상무', '전무', '부사장', '사장', '대표이사'];
const EMP_PICK_NEW = '__new__';

// 부서: 지금 등록된 사원들의 부서(가나다순) + [＋ 새 부서 입력] / 직위: EMP_POSITIONS + 기존 값 + [＋ 직접 입력]
function fillEmpPickOptions(dept, position) {
    const used = (k) => [...new Set((P.employees || []).map(x => x[k]).filter(Boolean))];
    const depts = [...new Set(used('department').concat(dept ? [dept] : []))].sort((a, b) => a.localeCompare(b, 'ko'));
    // 목록에 없는 직위(예: 예전에 쓴 '과장/차장')는 그 값을 가진 본인 창에서만 보이게 - 다른 사람 목록엔 안 나옴
    const extraPos = position && !EMP_POSITIONS.includes(position) ? [position] : [];
    const opts = (list, label) => '<option value="">선택</option>' + list.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('') + `<option value="${EMP_PICK_NEW}">＋ ${label}</option>`;
    document.getElementById('pe-dept').innerHTML = opts(depts, '새 부서 입력');
    document.getElementById('pe-position').innerHTML = opts(EMP_POSITIONS.concat(extraPos), '직접 입력');
}
// [＋ 새 부서 입력] / [＋ 직접 입력]을 고르면 이름을 받아서 목록에 넣고 선택
function onEmpPick(sel, label) {
    if (sel.value !== EMP_PICK_NEW) return;
    const name = (prompt(`새 ${label} 이름을 입력하세요`) || '').trim();
    if (!name) { sel.value = sel.dataset.prev || ''; return; }
    if (![...sel.options].some(o => o.value === name)) {
        const o = document.createElement('option');
        o.value = name; o.textContent = name;
        sel.insertBefore(o, sel.lastElementChild);
    }
    sel.value = name;
}

function closePayEmpModal() {
    document.getElementById('pay-emp-modal').style.display = 'none';
}

function setEmpPayType(type) {
    document.getElementById('pe-type').value = type;
    document.querySelectorAll('.pay-type-opt').forEach(el => el.classList.toggle('on', el.dataset.type === type));
    document.getElementById('pe-annual-wrap').style.display = type === 'annual' ? '' : 'none';
    document.getElementById('pe-expBasis-wrap').style.display = type === 'annual' ? '' : 'none';   // 통상시급은 연봉형만 있음
    document.querySelectorAll('.pe-fixed-only').forEach(el => { el.style.display = type === 'fixed' ? '' : 'none'; });
    updateEmpCalcPreview();
}

function onEmpMoneyInput(el) {
    const raw = String(el.value).replace(/[^0-9]/g, '');
    el.value = raw ? Number(raw).toLocaleString() : '';
    updateEmpCalcPreview();
}

function readEmpForm() {
    const g = (k) => document.getElementById('pe-' + k).value.trim();
    const optMoney = (k) => g(k) === '' ? null : num(g(k));   // 빈칸 = 자동, 0 = 미가입
    const type = g('type');
    return {
        name: g('name'), phone: g('phone').replace(/\D/g, ''), empNo: g('empNo'),
        birthDate: g('birth'), email: g('email'), bankAccount: g('bank'),
        department: g('dept'), position: g('position'), hireDate: g('hire'), resignDate: g('resign'),
        fixedOt: { overtime: parseFloat(g('fixOt')) || 0, holiday: parseFloat(g('fixHol')) || 0, night: parseFloat(g('fixNight')) || 0 },
        payType: type,
        annualSalary: num(g('annual')),
        fixedPay: { base: num(g('fBase')), overtime: num(g('fOt')), holidayNight: num(g('fHn')) },
        positionAllowance: num(g('posAllow')), mealAllowance: num(g('meal')), vehicleAllowance: num(g('vehicle')),
        siteAllowance: num(g('site')), holidayBonus: num(g('bonus')),
        pensionBase: optMoney('pensionBase'), healthBase: optMoney('healthBase'),
        employmentInsured: document.getElementById('pe-empIns').checked,
        payslipTarget: document.getElementById('pe-target').checked,
        leaveTarget: document.getElementById('pe-leaveTarget').checked,
        expenseWageBasis: g('expBasis') === 'ordinary' ? 'ordinary' : 'monthly',
        from: g('from')
    };
}

function pickCond(o) {
    return Object.fromEntries(PAY_COND_FIELDS.map(k => [k, k === 'fixedPay' ? { base: num((o.fixedPay || {}).base), overtime: num((o.fixedPay || {}).overtime), holidayNight: num((o.fixedPay || {}).holidayNight) } : (k === 'payType' ? payTypeOf(o) : num(o[k]))]));
}

// 급여조건이 바뀌었으면 '적용 시작 월'부터 새 조건이 적용되도록 이력에 추가
// (이전 달 급여는 예전 조건으로 계산, 맨 위 값은 이번 달 기준 조건으로 맞춤)
function nextPayHistory(profile, form) {
    const from = /^\d{4}-\d{2}$/.test(form.from || '') ? form.from : P.month;
    const newCond = pickCond(form);
    if (JSON.stringify(pickCond(condFor(profile, from))) === JSON.stringify(newCond)) return null; // 바뀐 게 없음
    let hist = (profile.payHistory || []).slice();
    if (!hist.length) hist.push({ from: '0000-00', ...pickCond(profile) });
    hist = hist.filter(h => h.from !== from).concat([{ from, ...newCond }]).sort((a, b) => a.from.localeCompare(b.from));
    return hist;
}

function updateEmpCalcPreview() {
    const box = document.getElementById('pe-preview');
    if (!box) return;
    const f = readEmpForm();
    const s = calcPayStructure(f, { fixedOt: f.fixedOt });
    if (!s) { box.innerHTML = f.payType === 'annual' ? '연봉을 입력하면 월급 구성이 자동 계산됩니다.' : '항목별 금액을 입력하면 월 지급 합계가 나옵니다.'; return; }
    if (s.type === 'fixed') {
        box.innerHTML = `월 지급 합계 ${won(s.monthly)} · 경비 시급 ${won(s.expenseWage)}원 (월급÷209)`;
        return;
    }
    const year = new Date().getFullYear();
    const minWage = MIN_WAGE[year] || MIN_WAGE[Math.max(...Object.keys(MIN_WAGE).map(Number))];
    const ok = s.ordinaryWage >= minWage;
    box.innerHTML = `월급 ${won(s.monthly)} → 기본급 ${won(s.pay.base)} · 연장 ${won(s.pay.overtime)} · 휴일·야간 ${won(s.pay.holiday + s.pay.night)}<br>
        통상시급 ${won2(s.ordinaryWage)}원 · 경비 시급 ${s.ordinaryBasis ? `${won2(s.expenseWage)}원 (통상시급)` : `${won(s.expenseWage)}원 (월급÷209)`}
        <span style="color: ${ok ? 'var(--success-color)' : 'var(--danger-color)'};">${ok ? '✅' : '⚠️'} 최저임금 ${won(minWage)}원 ${ok ? '이상' : '미달'}</span>
        ${s.pay.base < 0 ? '<br><b style="color: var(--danger-color);">⚠️ 기본급이 마이너스입니다. 연봉·수당을 확인해 주세요.</b>' : ''}`;
}

function savePayEmployee() {
    const f = readEmpForm();
    if (!f.name || f.phone.length !== 4) { alert("이름과 휴대폰 뒷자리 4자리를 정확히 입력해 주세요."); return; }
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) { alert("이메일 형식을 확인해 주세요."); return; }
    if (f.birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(f.birthDate)) { alert("생년월일은 달력에서 선택해 주세요."); return; }
    if (f.resignDate && f.hireDate && f.resignDate < f.hireDate) { alert("퇴사일이 입사일보다 빠릅니다."); return; }

    const basic = {
        empNo: f.empNo, department: f.department, position: f.position,
        hireDate: f.hireDate, resignDate: f.resignDate, fixedOt: f.fixedOt,
        leaveTarget: f.leaveTarget   // 연차신청서 대상 - 연차 화면에서도 읽으므로 기본정보(employees)에 저장
    };
    const secret = {
        birthDate: f.birthDate, email: f.email, bankAccount: f.bankAccount,
        ...pickCond(f),
        pensionBase: f.pensionBase, healthBase: f.healthBase, employmentInsured: f.employmentInsured,
        payslipTarget: f.payslipTarget,
        expenseWageBasis: f.expenseWageBasis   // 급여조건 이력(payHistory)과 별개로 사원에 고정
    };
    if (P.editingEmpId) {
        const hist = nextPayHistory(prof(P.editingEmpId), f);
        if (hist) {
            secret.payHistory = hist;
            Object.assign(secret, pickCond(condFor({ payHistory: hist }, ymdOfDate(new Date()).slice(0, 7))));
        } else {
            // 급여조건은 그대로 → 맨 위 값도 건드리지 않음
            PAY_COND_FIELDS.forEach(k => delete secret[k]);
        }
    }
    const saveProfile = (id) => db.collection("payroll_profiles").doc(id).set(secret, { merge: true }).then(() => id);

    let job;
    if (P.editingEmpId) {
        job = db.collection("employees").doc(P.editingEmpId).update(basic).then(() => saveProfile(P.editingEmpId));
    } else {
        job = db.collection("employees").where("name", "==", f.name).where("phoneLast4", "==", f.phone).get()
            .then(snap => {
                if (!snap.empty) throw new Error('duplicate');
                return db.collection("employees").add({
                    name: f.name, phoneLast4: f.phone, ...basic,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });
            })
            .then(ref => saveProfile(ref.id));
    }
    job.then(id => {
        alert(P.editingEmpId ? "수정 완료!" : "등록 완료!");
        closePayEmpModal();
        P.selectedId = id;
        loadPayrollData();
        if (typeof loadSearchEmployeeList === 'function') loadSearchEmployeeList();
    }).catch(err => {
        if (err.message === 'duplicate') { alert("이미 등록된 사원입니다."); return; }
        console.error("사원 저장 실패:", err);
        alert("저장 중 오류가 발생했습니다.");
    });
}

// 삭제 = 보관함(deleted_employees)으로 옮김 → 직원 관리 > 🗑 삭제 내역에서 되돌리기 가능 (2026-11-23)
// 기본정보·급여정보를 한 번에(batch) 옮겨서, 보관이 안 되면 삭제도 안 됨
// 여러 명 한 번에 삭제 (직원 관리 [선택 삭제]) - 사람마다 보관함으로 옮김, 한 번에(batch) 처리해서 보관이 안 되면 아무도 안 지워짐
function deletePayEmployees(empIds) {
    const list = empIds.map(emp).filter(Boolean);
    if (!list.length) return Promise.resolve(false);
    const names = list.map(e => e.name).join(', ');
    if (!confirm(`${list.length}명을 삭제할까요?\n${names}\n\n※ 직원 로그인이 막히고 목록에서 빠져요. 연장근로·연차 기록과 저장된 월별 급여는 그대로 남아요.\n삭제한 사원은 [🗑 삭제 내역]에서 되돌릴 수 있어요.\n\n퇴사자는 삭제 대신 상태 칸에서 퇴사 처리해 주세요.`)) return Promise.resolve(false);
    const batch = db.batch();
    const by = (typeof auth !== 'undefined' && auth.currentUser && auth.currentUser.email) || '';
    list.forEach(e => {
        const { id, ...employee } = e;
        batch.set(db.collection("deleted_employees").doc(id), {
            employee, profile: P.profiles[id] || null,
            deletedAt: firebase.firestore.FieldValue.serverTimestamp(), deletedBy: by
        });
        batch.delete(db.collection("employees").doc(id));
        batch.delete(db.collection("payroll_profiles").doc(id));
    });
    return batch.commit().then(() => {
        if (list.some(e => e.id === P.selectedId)) P.selectedId = null;
        loadPayrollData();
        if (typeof loadSearchEmployeeList === 'function') loadSearchEmployeeList();
        if (typeof loadDeletedStaffCount === 'function') loadDeletedStaffCount();
        return true;
    }).catch(err => {
        console.error("사원 삭제 실패:", err);
        alert(err && err.code === 'permission-denied'
            ? "삭제 내역 보관함 권한이 없어 삭제하지 않았어요.\nFirebase 콘솔 > Firestore > 규칙에 새 규칙(deleted_employees)을 게시했는지 확인해 주세요."
            : "삭제 중 오류가 발생했습니다.");
        return false;
    });
}
function deletePayEmployee(empId) { return deletePayEmployees([empId]); }
