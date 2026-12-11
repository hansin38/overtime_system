// ==========================================
// leave-common.js (연차 공통 규칙·휴가신청서 양식)
// 사원 연차신청 / 결재자 서명 / 관리자 연차관리 화면이 함께 사용
// ⚠️ 공휴일 목록(holidays)은 js/shared/ot-rules.js에서 공통 관리 (이 파일보다 먼저 로드)
// ==========================================

const COMPANY_NAME = "(주)한신콘설탄트";           // 로고 이미지를 못 불러올 때 대신 표시
const COMPANY_LOGO = "/images/hanshin-logo.png";   // 휴가신청서 왼쪽 상단 로고 (사이트 최상위 기준 경로)

// 휴가 종류 - deduct: 잔여 연차에서 차감 여부 (년차·월차만 차감)
const LEAVE_TYPES = {
    annual:  { label: '년차',     deduct: true },
    monthly: { label: '월차',     deduct: true },
    summer:  { label: '여름휴가', deduct: false },
    family:  { label: '경조사',   deduct: false },
    etc:     { label: '기타',     deduct: false }
};
// half: 오전/오후 구분 없는 반차 (관리자가 엑셀로 올린 이전 자료에서 반차 'Y')
const HALF_LABELS = { full: '전일', am: '오전반차', pm: '오후반차', half: '반차' };
const ACTIVE_STATUSES = ["대기", "승인", "재전송"]; // 사용량·중복 체크에 포함되는 상태
const WEEKDAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

// ✍️ 결재칸 (둘 중 1명만 서명해도 승인) / 서명 요청 링크 유효시간
// 서명 링크는 신청서당 1개 - 받은 사람이 비어 있는 칸을 골라 서명
const SIGN_SLOTS = { director: '전 무', manager: '과 장' };
const SIGN_LINK_HOURS = 3;

// 👥 연차신청서 대상 (주요 멤버): 사원 정보의 '연차신청서 대상' 체크(leaveTarget)가 기준
//    체크한 적이 없는 사원은 임원 직위면 대상 아님, 그 외는 대상으로 봄 (2026-11-23 사용자 결정)
const LEAVE_EXEC_POSITIONS = ['회장', '대표', '사장', '부사장', '전무', '상무', '이사', '감사', '고문'];
function isLeaveTarget(e) {
    if (!e) return false;
    if (typeof e.leaveTarget === 'boolean') return e.leaveTarget;
    return !LEAVE_EXEC_POSITIONS.some(p => String(e.position || '').includes(p));
}

// ✅ 최종 승인: 제일 높은 결재자(전무)가 서명했거나, 관리자가 대신 승인했거나, 엑셀로 올린 이전 자료
//    과장만 서명한 건은 '결재중' (2026-11-23 사용자 결정 - 예전에 과장 서명만으로 '승인'된 건도 결재중으로 봄)
function leaveIsFinal(d) {
    return !!(d.imported || d.adminApproval || (d.signatures && d.signatures.director));
}
// 화면 표시용 상태: 대기·재전송·승인 중 최종 승인 전이면서 과장 서명이 있으면(또는 예전 '승인') '결재중'
function leaveDisplayStatus(d) {
    if (["대기", "재전송", "승인"].includes(d.status) && !leaveIsFinal(d)
        && (d.status === "승인" || (d.signatures && d.signatures.manager))) return "결재중";
    return d.status;
}

// 휴가 종류가 없는 예전 신청서는 년차로 간주
function isDeductible(data) {
    const t = LEAVE_TYPES[data.leaveType];
    return t ? t.deduct : true;
}
function leaveTypeLabel(data) {
    if (!data.leaveType) return '년차';
    if (data.leaveType === 'etc') return data.leaveTypeEtc ? `기타(${data.leaveTypeEtc})` : '기타';
    return LEAVE_TYPES[data.leaveType]?.label || data.leaveType;
}
function formatDays(n) {
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

// 날짜 도우미 (YYYY-MM-DD 문자열을 시간대 영향 없이 다룸)
const pad2 = (n) => String(n).padStart(2, '0');
function parseYmd(ymd) { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d); }
function toYmd(dt) { return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`; }
function isOffDay(ymd) {
    const day = parseYmd(ymd).getDay();
    return day === 0 || day === 6 || holidays.includes(ymd);
}
function formatKoreanDate(ymd) {
    const dt = parseYmd(ymd);
    return `${dt.getFullYear()}년 ${dt.getMonth() + 1}월 ${dt.getDate()}일 (${WEEKDAY_NAMES[dt.getDay()]}요일)`;
}
// 반차 표시: 하루면 "오전반차", 여러 날이면 "(첫날 오후반차)" / "(마지막 날 오전반차)"
function halfDayNote(d) {
    if (!d.halfDay || d.halfDay === 'full') return '';
    if (d.startDate === d.endDate) return ` ${HALF_LABELS[d.halfDay]}`;
    return d.halfDay === 'pm' ? ' (첫날 오후반차)' : d.halfDay === 'half' ? ' (마지막 날 반차)' : ' (마지막 날 오전반차)';
}
// ☕ 휴게시간 미사용 요청 - 근로기준법 제54조 제1항 단서 (2026.12.10 시행)
//  반차로 그날 근로시간이 4시간이면, 근로자가 명시적으로 요청할 때 30분 휴게 없이 퇴근 가능 → 요청 문구·시각을 신청서에 서면으로 남김
//  회사는 업무·안전상 이유로 거절할 수 있어 연차 결재와 따로 승인/거절 (status: '요청' → '승인' | '거절')
const BREAK_WAIVER_TEXT = '본인은 반차 사용으로 근로시간이 4시간인 날, 근로기준법 제54조 제1항 단서에 따라 휴게시간(30분)을 이용하지 않을 것을 명시적으로 요청합니다. 당일 실제 근무가 4시간을 넘게 되면 이 요청은 적용되지 않습니다.';
const BREAK_WAIVER_COLORS = { '요청': '#f08c00', '승인': '#2b8a3e', '거절': '#c92a2a' };
// 반차가 걸린 날짜 (하루면 그날, 여러 날이면 오후반차=첫날 · 오전반차=마지막 날)
function breakWaiverDate(d) {
    const log = (d.detailLogs || []).find(l => l.type === 'am' || l.type === 'pm' || l.type === 'half');
    return log ? log.date : '';
}
function breakWaiverStatusText(bw) {
    if (!bw) return '';
    if (bw.status === '승인') return '회사 승인';
    if (bw.status === '거절') return `회사 거절${bw.note ? ` (${bw.note})` : ''}`;
    return '회사 승인 대기';
}
// 목록용 작은 표시
function breakWaiverBadge(d) {
    const bw = d.breakWaiver;
    if (!bw) return '';
    const st = !bw.status || bw.status === '요청' ? '대기' : bw.status;
    return `<span class="bw-badge" style="color: ${BREAK_WAIVER_COLORS[bw.status] || '#888'};" title="${BREAK_WAIVER_TEXT}">휴게 미사용 · ${st}</span>`;
}

function periodSummary(d) {
    if (!d.startDate) return '-';
    if (d.startDate === d.endDate) return `${d.startDate}${halfDayNote(d)}`;
    return `${d.startDate} ~ ${d.endDate}${halfDayNote(d)}`;
}

/**
 * 📘 연차 발생 계산 - 근로기준법 제60조 + 취업규칙 제33조(회계연도 기준 운영, 이월 없음)
 *  ① 1년 미만: 1개월 개근마다 1일 (월차) - 입사일과 같은 날짜에 생김 (10/13 입사 → 11/13, 12/13 …), 최대 11일
 *  ② 입사 다음 해 1/1: 15일 × (입사한 해 근무일수 ÷ 그해 일수) 비례 부여, 소수점은 근로자에게 유리하게 올림
 *     + 1년이 될 때까지 남은 월차는 계속 매달 생김
 *     + 입사한 해에 못 쓴 월차는 다음 해로 넘어감 (1년 미만 월차는 입사 1년까지 사용 가능 - 제60조 제7항)
 *  ③ 입사 후 2번째 1/1부터: 15일, 3번째 1/1부터 2년마다 1일 가산, 최대 25일
 *  - '발생(granted)'은 오늘까지 실제로 생긴 일수 (지난 연도는 연말 기준, 앞으로의 연도는 1/1 기준)
 *  - 1년 미만 월차와 1년 후 15일은 따로 셈 (2020년 법 개정: 월차 사용분을 15일에서 빼지 않음)
 */
function leaveMonthlyDates(hireDateStr) {
    // 1~11개월째 개근하는 날의 다음 날 = 입사일과 같은 날짜 (그 날짜가 없는 달은 다음 달 1일)
    const h = parseYmd(hireDateStr);
    const out = [];
    for (let k = 1; k <= 11; k++) {
        let dt = new Date(h.getFullYear(), h.getMonth() + k, h.getDate());
        if (dt.getMonth() !== (h.getMonth() + k) % 12) dt = new Date(h.getFullYear(), h.getMonth() + k + 1, 1);
        out.push(toYmd(dt));
    }
    return out;
}

// requests: 한 사원의 [{ data }] → 그해 년차·월차 사용 일수 (대기·재전송·승인)
function leaveUsedInYear(requests, year) {
    return (requests || []).reduce((s, { data }) =>
        s + (data.fiscalYear === year && ACTIVE_STATUSES.includes(data.status) && isDeductible(data) ? (data.totalDays || 0) : 0), 0);
}

// 반환: { granted 오늘까지 발생, yearTotal 연말까지 발생 예정, parts 내역, next 다음 발생일 }
function calcLeaveDetail(hireDateStr, year, requests, today = toYmd(new Date())) {
    const empty = { granted: 0, yearTotal: 0, parts: [], next: '' };
    if (!hireDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(hireDateStr)) return empty;
    const hireYear = Number(hireDateStr.slice(0, 4));
    if (year < hireYear) return empty;
    const yStart = `${year}-01-01`, yEnd = `${year}-12-31`;
    const asOf = today < yStart ? yStart : today > yEnd ? yEnd : today;
    const parts = [];   // { label, days, date }

    const monthly = leaveMonthlyDates(hireDateStr).filter(d => d.startsWith(String(year)));
    monthly.forEach(d => parts.push({ label: '월차', days: 1, date: d }));
    if (year === hireYear + 1) {
        const yearDays = (hireYear % 4 === 0 && hireYear % 100 !== 0) || hireYear % 400 === 0 ? 366 : 365;
        const worked = Math.round((parseYmd(`${hireYear}-12-31`) - parseYmd(hireDateStr)) / 86400000) + 1;
        parts.push({ label: `비례 연차 (15일×${worked}/${yearDays})`, days: Math.ceil(15 * worked / yearDays), date: yStart });
        // 입사한 해에 생긴 월차 중 못 쓴 것 → 1년이 될 때까지 쓸 수 있게 넘김
        const prevGranted = leaveMonthlyDates(hireDateStr).filter(d => d.startsWith(String(hireYear))).length;
        let carry = Math.max(0, prevGranted - leaveUsedInYear(requests, hireYear));
        // 입사 1년이 지나면 넘어온 월차는 소멸 → 1년 되기 전까지 실제로 쓴 만큼만 남김
        const ann = `${year}${hireDateStr.slice(4)}`;
        if (asOf >= ann) {
            const usedBefore = (requests || []).reduce((s, { data }) => s + (data.fiscalYear === year && ACTIVE_STATUSES.includes(data.status) && isDeductible(data)
                ? (data.detailLogs || []).filter(l => l.date < ann).reduce((a, l) => a + (l.days || 0), 0) : 0), 0);
            carry = Math.min(carry, usedBefore);
        }
        if (carry > 0) parts.push({ label: `${hireYear}년 월차 남은 것 (${ann.slice(5)}까지)`, days: carry, date: yStart });
    } else if (year >= hireYear + 2) {
        const n = year - hireYear;   // 입사 후 n번째 1월 1일
        parts.push({ label: '연차', days: Math.min(25, 15 + Math.floor((n - 1) / 2)), date: yStart });
    }
    const granted = parts.filter(p => p.date <= asOf).reduce((s, p) => s + p.days, 0);
    const yearTotal = parts.reduce((s, p) => s + p.days, 0);
    const next = (parts.find(p => p.date > asOf) || {}).date || '';
    return { granted, yearTotal, parts, next };
}

// 예전 호출용: 오늘까지 발생한 일수
function calcAnnualLeaveEntitlement(hireDateStr, fiscalYear, requests) {
    return calcLeaveDetail(hireDateStr, fiscalYear, requests).granted;
}

// -----------------------------------------------------------------
// 월별 사용 현황 (년차·월차 누적) - requests: 한 사원의 [{ id, data }]
// -----------------------------------------------------------------
function computeMonthlyUsage(year, requests) {
    const items = [];
    requests.forEach(({ id, data }) => {
        if (data.fiscalYear !== year || !ACTIVE_STATUSES.includes(data.status)) return;
        const nd = !isDeductible(data);   // 여름휴가·경조사·기타(민방위 등): 표시만, 연차 일수엔 안 셈
        (data.detailLogs || []).forEach(log => items.push({ ...log, reqId: id, pending: leaveDisplayStatus(data) !== "승인", nd, label: nd ? (data.leaveType === 'etc' && data.leaveTypeEtc ? data.leaveTypeEtc : leaveTypeLabel(data)) : '' }));   // 최종 승인 전(결재중 포함)은 대기 표시
    });
    items.sort((a, b) => a.date.localeCompare(b.date));

    // 신청서 단위로 묶고, 해당 월 신청일수(days)와 누적 사용일수(cumulative)를 함께 기록
    const months = Array.from({ length: 12 }, () => []);
    let cumulative = 0;
    items.forEach(item => {
        if (!item.nd) cumulative += item.days;
        const m = Number(item.date.slice(5, 7)) - 1;
        const day = Number(item.date.slice(8, 10));
        const last = months[m][months[m].length - 1];
        if (last && last.reqId === item.reqId) {
            last.lastDay = day;
            last.days += item.days;
            last.cumulative = cumulative;
        } else {
            months[m].push({ reqId: item.reqId, firstDay: day, lastDay: day, half: item.type !== 'full', days: item.days, cumulative, pending: item.pending, nd: item.nd, label: item.label });
        }
    });
    return months;
}

// showDays: true → 괄호에 신청일수 (신청 화면), false → 누적 사용일수 (휴가신청서 인쇄)
function renderMonthlyTableHtml(year, requests, tableClass, showDays = false) {
    const months = computeMonthlyUsage(year, requests);
    const head = months.map((_, i) => `<th>${i + 1}월</th>`).join('');
    const cells = months.map(entries => `<td>${entries.map(e => {
        const dayText = e.firstDay === e.lastDay ? `${e.firstDay}일` : `${e.firstDay}~${e.lastDay}일`;
        const countText = e.nd ? e.label : showDays ? `${formatDays(e.days)}일` : formatDays(e.cumulative);
        return `<div class="${[e.pending ? 'leave-pending' : '', e.nd ? 'leave-nd' : ''].join(' ').trim()}" ${e.nd ? 'title="연차에서 차감되지 않는 휴가"' : ''}>${dayText}<br>(${countText})</div>`;
    }).join('')}</td>`).join('');
    return `<table class="${tableClass}"><thead><tr>${head}</tr></thead><tbody><tr>${cells}</tr></tbody></table>`;
}

// -----------------------------------------------------------------
// 휴가신청서 양식 (종이 양식과 같은 배치)
// options.signable: 결재자 서명 화면 → 비어 있는 결재칸을 강조하고 클릭 시 openSignPad(칸) 호출
// -----------------------------------------------------------------
function signatureDateText(sign) {
    if (!sign || !sign.signedAt) return '/';
    const dt = sign.signedAt.toDate ? sign.signedAt.toDate() : new Date(sign.signedAt);
    return `${dt.getMonth() + 1}/${dt.getDate()}`;
}

// 결재란 표 (휴가신청서·작성자 화면 공용)
// 빈 서명칸 표시: 엑셀로 올린 이전 자료 → '이전 자료' / 관리자 대결 승인 → '관리자 승인'
function approvalMark(data) {
    if (!data) return '';
    if (data.imported) return '이전 자료';
    if (data.adminApproval) return '관리자<br>승인';
    return '';
}
// 관리자 대결 승인은 부재한 결재자 한 칸에만 표시 (전무 칸 우선, 이미 서명돼 있으면 빈 칸)
function adminApprovalSlot(signatures) {
    const signs = signatures || {};
    return Object.keys(SIGN_SLOTS).find(slot => !(signs[slot] && signs[slot].img)) || '';
}
// mark: approvalMark(data) 값 (예전 호출처럼 true를 넘기면 '이전 자료')
function renderApprovalTableHtml(signatures, signable, mark = '') {
    const signs = signatures || {};
    if (mark === true) mark = '이전 자료';
    const adminSlot = mark && mark.startsWith('관리자') ? adminApprovalSlot(signs) : '';
    const signCells = Object.keys(SIGN_SLOTS).map(slot => {
        const sign = signs[slot];
        if (sign && sign.img) return `<td><img src="${sign.img}" alt="서명"></td>`;
        if (mark && (!adminSlot || slot === adminSlot)) return `<td style="color: ${adminSlot ? '#2b8a3e' : '#888'}; font-size: 11px;">${mark}</td>`;
        if (adminSlot) return `<td></td>`;
        if (signable) return `<td class="lp-sign-target" onclick="openSignPad('${slot}')">👉 여기를 눌러<br>서명하세요</td>`;
        return `<td></td>`;
    }).join('');
    return `
        <table class="lp-approval">
            <tr><th rowspan="3" class="lp-approval-label">결<br><br>재</th>${Object.values(SIGN_SLOTS).map(l => `<th>${l}</th>`).join('')}</tr>
            <tr class="lp-sign-row">${signCells}</tr>
            <tr>${Object.keys(SIGN_SLOTS).map(slot => `<td>${signatureDateText(signs[slot])}</td>`).join('')}</tr>
        </table>`;
}

function renderLeaveSheetHtml(data, requests, options = {}) {
    const submitted = data.submittedAt?.toDate ? data.submittedAt.toDate() : new Date();
    const submittedText = `${submitted.getFullYear()}. ${pad2(submitted.getMonth() + 1)}. ${pad2(submitted.getDate())}.`;
    const dept = data.department || '';
    const position = data.position || '';

    const typeBoxes = Object.keys(LEAVE_TYPES).map(key => {
        const mark = (data.leaveType || 'annual') === key ? '■' : '□';
        const label = key === 'etc' ? `기 타 ( ${data.leaveType === 'etc' ? (data.leaveTypeEtc || '') : '　　'} )` : LEAVE_TYPES[key].label;
        return `<span class="lp-type">${mark} ${label}</span>`;
    }).join('');

    let periodText = '-';
    if (data.startDate) {
        periodText = data.startDate === data.endDate
            ? `${formatKoreanDate(data.startDate)}${halfDayNote(data)}`
            : `${formatKoreanDate(data.startDate)} ~ ${formatKoreanDate(data.endDate)}${halfDayNote(data)}`;
        periodText += `　　${formatDays(data.totalDays || 0)}일 간`;
    }

    return `
        <div class="lp-sheet">
            <table class="lp-header">
                <tr>
                    <td class="lp-company" rowspan="4"><img src="${COMPANY_LOGO}" alt="${COMPANY_NAME}"></td>
                    <td class="lp-title" rowspan="4">휴 가 신 청 서</td>
                    <th>문서번호</th><td></td>
                </tr>
                <tr><th>페이지번호</th><td>1/1페이지</td></tr>
                <tr><th>작 성 자</th><td>${data.employeeName || ''}</td></tr>
                <tr><th>작성일자</th><td>${submittedText}</td></tr>
            </table>

            <div class="lp-approval-row">
                <p>아래와 같은 사유로 휴가신청서를 제출합니다.</p>
                ${renderApprovalTableHtml(data.signatures, options.signable, approvalMark(data))}
            </div>

            <table class="lp-main">
                <tr><th>소　　속</th><td>${dept}</td></tr>
                <tr><th>성　　명</th><td>${data.employeeName || ''}</td></tr>
                <tr><th>직　　위</th><td>${position}</td></tr>
                <tr><th>휴가 종류</th><td><div class="lp-types">${typeBoxes}</div></td></tr>
                <tr><th>휴가 사유</th><td>${data.reason || ''}</td></tr>
                <tr><th>휴가 기간</th><td>${periodText}</td></tr>
                ${data.breakWaiver ? `<tr><th>휴게시간</th><td class="lp-break">
                    <div>30분 미사용 (반차일 바로 퇴근)　·　${breakWaiverStatusText(data.breakWaiver)}</div>
                    <div class="lp-break-text">${data.breakWaiver.text || BREAK_WAIVER_TEXT}
                        (요청 ${data.breakWaiver.checkedAt ? new Date(data.breakWaiver.checkedAt).toLocaleString('ko-KR') : '-'}${data.breakWaiver.decidedAt?.toDate ? ` · 확인 ${data.breakWaiver.decidedAt.toDate().toLocaleString('ko-KR')}` : ''})</div>
                </td></tr>` : ''}
                <tr><th>비상연락처</th><td>${data.emergencyContact || ''}</td></tr>
            </table>

            <div class="lp-monthly-cap"><span>${data.fiscalYear || new Date().getFullYear()}년 연차 사용 현황</span><span>괄호: 누적 사용일수</span></div>
            ${renderMonthlyTableHtml(data.fiscalYear || new Date().getFullYear(), requests, 'lp-monthly')}

            <!-- 하단: 연장근로 신청 확인서와 같은 배치 (문구·날짜 가운데, 오른쪽 선 아래 신청인) -->
            <p class="lp-closing">위와 같이 휴가를 신청하오니 허락하여 주시기 바랍니다.</p>
            <p class="lp-date">${submitted.getFullYear()}년 ${submitted.getMonth() + 1}월 ${submitted.getDate()}일</p>
            <div class="lp-signer">신청인<br><b>${data.employeeName || ''}</b>　(서명 생략)</div>
        </div>
    `;
}

// 📢 연차 사용촉진 촉구서·지정 통보서 양식 (관리자 인쇄 · 직원 수신함 보기 공용 · js/leave/leave-promote-print.js, leave-inbox.js)
const LVP_PRINT_CSS = `
    @page { size: A4; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; font-family: 'Malgun Gothic', sans-serif; color: #222; }
    .lv-page { width: 210mm; min-height: 296mm; box-sizing: border-box; padding: 16mm 19mm 12mm; page-break-after: always; }
    .lv-page:last-child { page-break-after: auto; }
    .lv-top { display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #888; }
    .lv-top img { height: 34px; }
    h1 { text-align: center; font-size: 24px; letter-spacing: 4px; margin: 20px 0 22px; padding-bottom: 12px; border-bottom: 2px solid #333; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border: 1px solid #999; padding: 9px 6px; text-align: center; }
    th { background: #f1f3f5; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .lv-info th { width: 14%; } .lv-info td { width: 36%; }
    .lv-num { margin-top: 14px; } .lv-num b { font-size: 15px; }
    .lv-text { font-size: 13px; line-height: 1.85; margin: 14px 2px 0; text-align: justify; word-break: keep-all; }
    .lv-plan { margin-top: 12px; } .lv-plan td { padding: 8px 4px; } .lv-plan td:nth-child(3) { border-right: 2px solid #777; }
    .lv-issuer { text-align: center; margin-top: 22px; font-size: 14px; line-height: 2.1; }
    .lv-co { font-weight: bold; font-size: 15px; letter-spacing: 1px; }
    .lv-receipt { margin-top: 18px; text-align: center; font-size: 13px; color: #444; line-height: 2; }
    .lv-cut { text-align: center; color: #aaa; font-size: 11px; letter-spacing: 6px; margin: 20px 0 12px; border-top: 1px dashed #bbb; padding-top: 6px; }
    .lv-sub { font-weight: bold; font-size: 15.5px; text-align: center; }
    .lv-rec-pick { text-align: center; font-size: 11.5px; color: #777; margin-top: 6px; }
    .lv-sub small { font-weight: normal; font-size: 11.5px; color: #777; }
    .lv-sign2 { text-align: right; font-size: 12.5px; margin-top: 14px; color: #444; }
`;
