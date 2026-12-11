// 📝 연장근로 신청 (직원 화면 employee.html) - 시작 · 고정OT 한도 · 날짜 칸 · 로그인 문지기 (ot-emp-core.js)

// ==========================================
// 1. 초기화 및 환경 설정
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
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// 고정OT(FIX_OT_LIMITS)·공휴일(holidays)·splitWorkLog는 js/shared/ot-rules.js에서 공통 관리
let myFixOtLimits = { ...FIX_OT_LIMITS }; // 내 근로계약서 고정OT (로그인 후 사원정보에서 불러옴)

function loadMyFixOtLimits() {
    db.collection("employees")
        .where("name", "==", currentUser.name)
        .where("phoneLast4", "==", currentUser.phone)
        .get()
        .then(snapshot => {
            if (snapshot.empty) return;
            // 로그인해 둔 채로 퇴사 처리된 경우: 로그아웃시키고 첫 화면으로
            const me = snapshot.docs[0].data();
            if (me.resignDate && me.resignDate < new Date().toLocaleDateString('sv-SE')) {
                alert("퇴사 처리된 계정이라 이용할 수 없습니다.");
                sessionStorage.removeItem('currentUser');
                location.href = 'index.html';
                return;
            }
            myFixOtLimits = getFixOtLimits(me);
            calculateTotalHours();
        })
        .catch(err => console.error("고정OT 정보 로드 실패:", err));
}

// 중복 선언을 방지하기 위한 안전한 window 객체 바인딩 패턴 적용
if (typeof window.currentUser === 'undefined') {
    window.currentUser = { name: "", phone: "" };
}
if (typeof window.originDocIdForRewrite === 'undefined') {
    window.originDocIdForRewrite = null; // 재작성 추적을 위한 전역 변수
}
if (typeof window.currentTempDocId === 'undefined') {
    window.currentTempDocId = null; // 현재 불러와서 수정 중인 임시저장 문서 ID를 추적
}

// 다른 코드에서 참조하기 쉽도록 단축 변수(Alias) 지정 (단, 재할당 가능한 var 사용)
var currentUser = window.currentUser;
var originDocIdForRewrite = window.originDocIdForRewrite;
var currentTempDocId = window.currentTempDocId;

const SYSTEM_START_DATE = "2026-05-25"; // 이 날짜 이전은 입력 불가
const OT_DRAFT_DAYS = 5;                 // 매월 1~5일에 열면 지난달을 작성 월로 선택

function ymdOf(dt) {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getDefaultOtMonth() {
    const today = new Date();
    const base = today.getDate() <= OT_DRAFT_DAYS
        ? new Date(today.getFullYear(), today.getMonth() - 1, 1)
        : today;
    return ymdOf(base).slice(0, 7);
}

function prevMonthOf(ym) {
    const [y, m] = ym.split('-').map(Number);
    return ymdOf(new Date(y, m - 2, 1)).slice(0, 7);
}

// 그 달에서 입력 가능한 날짜 범위 (시스템 시작일 이전·오늘 이후 불가)
function monthRange(ym) {
    const [y, m] = ym.split('-').map(Number);
    const first = `${ym}-01`;
    const last = ymdOf(new Date(y, m, 0));
    const today = ymdOf(new Date());
    return {
        min: first > SYSTEM_START_DATE ? first : SYSTEM_START_DATE,
        max: last < today ? last : today
    };
}

// 줄마다 고를 수 있는 달: 작성 월 + 예외로 지난달
function getRowMonths() {
    const ym = getOtMonth();
    const prev = prevMonthOf(ym);
    return prev >= SYSTEM_START_DATE.slice(0, 7) ? [ym, prev] : [ym];
}

// 작성 월 선택칸: 이번 달 포함 최근 3개월 (시스템 시작 월 이전 제외)
function initDatePickerLimits() {
    const sel = document.getElementById('ot-month');
    if (!sel) return;
    const today = new Date();
    sel.innerHTML = "";
    for (let i = 0; i < 3; i++) {
        const ym = ymdOf(new Date(today.getFullYear(), today.getMonth() - i, 1)).slice(0, 7);
        if (ym < SYSTEM_START_DATE.slice(0, 7)) break;
        sel.innerHTML += `<option value="${ym}">${Number(ym.slice(5))}월분</option>`;
    }
    setOtMonth(getDefaultOtMonth());
}

// 작성 월을 바꾸면 각 줄의 달·제목을 같이 맞춤
function setOtMonth(ym) {
    const sel = document.getElementById('ot-month');
    if (!sel) return;
    if (![...sel.options].some(o => o.value === ym)) {
        // 예전 달 내역을 불러온 경우 선택칸에 그 달을 추가
        sel.innerHTML += `<option value="${ym}">${Number(ym.slice(5))}월분</option>`;
    }
    sel.value = ym;
    sel.dataset.prev = ym;

    // 날짜가 없는 줄은 작성 월로 되돌림 (지난달 날짜가 들어간 줄은 유지)
    document.querySelectorAll('#ot-tbody .date-cell').forEach(cell => {
        const dateInput = cell.querySelector('.work-date');
        if (!dateInput.value) cell.dataset.month = ym;
        syncDayPicker(dateInput);
    });

    // 제목이 비었거나 자동 제목 형식일 때만 바꿈 (직접 쓴 제목은 유지)
    const titleInput = document.getElementById('ot-title');
    if (titleInput && (!titleInput.value.trim() || /^\d{1,2}월 연장근로일지 제출$/.test(titleInput.value.trim()))) {
        titleInput.value = `${Number(ym.slice(5))}월 연장근로일지 제출`;
    }
}

// ------------------------------------------
// 날짜 칸: [연.월 ▾] [일 선택] [📅]
// 연.월은 작성 월이 기본이고, 눌러서 그 줄만 지난달로 바꿀 수 있음 (주황색 표시)
// ------------------------------------------
const OT_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function getOtMonth() {
    const sel = document.getElementById('ot-month');
    return (sel && sel.value) || getDefaultOtMonth();
}

function dayOptionsHtml(ym, selectedYmd) {
    const [y, m] = ym.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const range = monthRange(ym);
    let html = `<option value="">일 선택</option>`;
    for (let d = 1; d <= lastDay; d++) {
        const ymd = `${ym}-${String(d).padStart(2, '0')}`;
        const dow = new Date(y, m - 1, d).getDay();
        const isOff = dow === 0 || dow === 6 || holidays.includes(ymd);
        const disabled = ymd < range.min || ymd > range.max;
        html += `<option value="${ymd}" ${ymd === selectedYmd ? 'selected' : ''} ${disabled ? 'disabled' : ''}`
              + ` style="color:${disabled ? '#bbb' : isOff ? '#dc3545' : '#333'};">${d}일(${OT_WEEKDAYS[dow]})</option>`;
    }
    return html;
}

function dateCellHtml(value) {
    const ym = value ? value.slice(0, 7) : getOtMonth();
    const range = monthRange(ym);
    return `
        <div class="date-cell" data-month="${ym}">
            <button type="button" class="date-prefix" onclick="toggleRowMonthMenu(event, this)"></button>
            <select class="work-day" onchange="handleDaySelect(this)">${dayOptionsHtml(ym, value)}</select>
            <button type="button" class="date-cal-btn" onclick="openDatePicker(this)" title="달력에서 선택">📅</button>
            <input type="date" class="work-date" min="${range.min}" max="${range.max}" value="${value}" onchange="handleDateChange(this)" tabindex="-1">
            <div class="row-month-menu"></div>
        </div>`;
}

// 숨긴 달력 입력칸 값 → 연.월 글자·일 목록·달력 범위에 반영
function syncDayPicker(dateInput) {
    const cell = dateInput.closest('.date-cell');
    if (!cell) return;
    if (dateInput.value) cell.dataset.month = dateInput.value.slice(0, 7);
    const ym = cell.dataset.month || getOtMonth();
    const range = monthRange(ym);
    dateInput.min = range.min;
    dateInput.max = range.max;

    const prefix = cell.querySelector('.date-prefix');
    const canSwitch = getRowMonths().length > 1;
    prefix.textContent = `${ym.replace('-', '.')}.${canSwitch ? ' ▾' : ''}`;
    prefix.classList.toggle('other-month', ym !== getOtMonth());
    prefix.disabled = !canSwitch;
    cell.querySelector('.work-day').innerHTML = dayOptionsHtml(ym, dateInput.value);
}

function toggleRowMonthMenu(e, btn) {
    e.stopPropagation();
    const menu = btn.closest('.date-cell').querySelector('.row-month-menu');
    const isOpen = menu.style.display === 'block';
    closeRowMonthMenus();
    if (isOpen) return;
    const [ym, prev] = getRowMonths();
    menu.innerHTML = `
        <div onclick="setRowMonth(this, '${ym}')">${Number(ym.slice(5))}월 (작성 월)</div>
        <div onclick="setRowMonth(this, '${prev}')">${Number(prev.slice(5))}월 (지난달)</div>`;
    menu.style.display = 'block';
}

function closeRowMonthMenus() {
    document.querySelectorAll('.row-month-menu').forEach(menu => { menu.style.display = 'none'; });
}
document.addEventListener('click', closeRowMonthMenus);

// 그 줄의 달을 바꿈 (이미 고른 날짜는 지움)
function setRowMonth(item, ym) {
    const cell = item.closest('.date-cell');
    const dateInput = cell.querySelector('.work-date');
    closeRowMonthMenus();
    if (cell.dataset.month === ym) return;
    cell.dataset.month = ym;
    if (dateInput.value) {
        dateInput.value = "";
        handleDateChange(dateInput);
    } else {
        syncDayPicker(dateInput);
    }
}

function handleDaySelect(sel) {
    const dateInput = sel.closest('.date-cell').querySelector('.work-date');
    dateInput.value = sel.value;
    handleDateChange(dateInput);
}

function openDatePicker(btn) {
    const dateInput = btn.closest('.date-cell').querySelector('.work-date');
    try {
        dateInput.showPicker();
    } catch (e) {
        // 달력 열기를 지원하지 않는 브라우저: 잠깐 보이게 해서 직접 누르도록
        dateInput.style.cssText = 'position:static; width:auto; height:auto; opacity:1; pointer-events:auto;';
        dateInput.focus();
    }
}

function handleOtMonthChange(sel) {
    const ym = sel.value;
    const allowed = [ym, prevMonthOf(ym)];
    const outside = [...document.querySelectorAll('#ot-tbody .work-date')]
        .filter(input => input.value && !allowed.includes(input.value.slice(0, 7)));
    if (outside.length > 0) {
        if (!confirm(`${Number(ym.slice(5))}월분에 넣을 수 없는 날짜가 ${outside.length}개 있습니다.\n해당 행의 날짜를 지우고 작성 월을 바꿀까요?`)) {
            sel.value = sel.dataset.prev;
            return;
        }
        outside.forEach(input => { input.value = ""; handleDateChange(input); });
    }
    setOtMonth(ym);
    saveDraft();
}

// ==========================================
// 2. 인증 및 로그인/로그아웃 섹션
// ==========================================

// 사원용 로그아웃 함수
function logoutUser() {
    const nameEl = document.getElementById('login-name');
    const phoneEl = document.getElementById('login-phone');
    if(nameEl) nameEl.value = "";
    if(phoneEl) phoneEl.value = "";

    currentUser = { name: "", phone: "" };
    sessionStorage.removeItem('currentUser'); 
    
    location.href = 'index.html';
}

// ==========================================
// 3. 페이지 로드 및 새로고침 검증 문지기
// ==========================================
window.addEventListener('DOMContentLoaded', () => {
    const savedUser = sessionStorage.getItem('currentUser');
    if (savedUser) {
        currentUser = JSON.parse(savedUser);
    }
        
    // 1. 사원 페이지(employee.html) 권한 유효성 체크
    // (Vercel 주소에서 .html이 생략되므로 주소 대신 입력표 존재 여부로 판단)
    if (document.getElementById('ot-tbody')) {
        if (currentUser && currentUser.name && currentUser.phone) {
            // 권한 통과 시 로그인 가림막 치우고 메인 시스템 활성화
            const mainSystem = document.getElementById('main-system');
            const loginContainer = document.getElementById('login-container');
            if (mainSystem) mainSystem.style.display = 'block';
            if (loginContainer) loginContainer.style.display = 'none';

            // 👤 작성자 정보 즉시 갱신
            const userDisplay = document.getElementById('user-display');
            if (userDisplay) {
                userDisplay.innerText = `${currentUser.name}(${currentUser.phone})`;
            }
            
            // 📅 제출일자 즉시 갱신
            const dateSpan = document.getElementById('top-today-date');
            if (dateSpan) {
                const today = new Date();
                const yyyy = today.getFullYear();
                const mm = String(today.getMonth() + 1).padStart(2, '0');
                const dd = String(today.getDate()).padStart(2, '0');
                dateSpan.textContent = `${yyyy}. ${mm}. ${dd}.`;
            }
            
            initDatePickerLimits();
            if (typeof resetFormRows === 'function') {
                resetFormRows();
            }
            restoreDraft();
            loadMyFixOtLimits();
        } else {
            alert("로그인 권한이 없습니다. 로그인 페이지로 이동합니다.");
            location.href = 'index.html';
        }
    }
});

// ==========================================
// 9. DOM 로드 완료 시 초기 화면 바인딩 (수정본)
// ==========================================
window.addEventListener('DOMContentLoaded', () => {
    const mainSystem = document.getElementById('main-system');
    if (mainSystem) {
        mainSystem.style.display = 'block'; 
    }
    
    // 안전장치: initDatePickerLimits 함수가 존재할 때만 실행해 흐름이 막히는 것을 방지
    if (typeof initDatePickerLimits === 'function') {
        try {
            initDatePickerLimits();
        } catch (e) {
            console.error("initDatePickerLimits 실행 오류:", e);
        }
    } else {
        console.warn("initDatePickerLimits 함수가 정의되어 있지 않습니다.");
    }
});
