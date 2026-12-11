// 🔐 관리자 화면 뼈대 - Firebase 시작 · 로그인 · 왼쪽 메뉴 탭 전환(switchAdminTab) · ESC 로 창 닫기 (admin-core.js)
// 새 탭을 만들면: admin.html 메뉴 버튼 + 섹션 → 여기 switchAdminTab · 기억할 탭 목록 · ADMIN_MODAL_CLOSERS

const firebaseConfig = {
    apiKey: "AIzaSyCpMIytCpZ5F5JRoKABJE7kkgv_RZReFRc",
    authDomain: "hansin-df749.firebaseapp.com",
    projectId: "hansin-df749",
    storageBucket: "hansin-df749.firebasestorage.app",
    messagingSenderId: "908820835514",
    appId: "1:908820835514:web:0e02c604c7cf775d5f2683"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

let currentTabStatus = "대기";
let empMapCache = {};    // 이름 → { employee, profile } (결재 내역 로드 시 갱신, 초과수당 시급 계산용)
let limitMapCache = {};  // 사원별 고정OT 시간

// 1. 페이지 로드 시 처리
// 🔐 관리자 로그인은 Firebase 이메일 로그인 (계정은 Firebase 콘솔 > Authentication에서 관리)
// 급여 정보는 이 로그인을 한 경우에만 읽고 쓸 수 있음 (firestore.rules 참고)
let adminStarted = false;
auth.onAuthStateChanged(user => {
    if (user) {
        if (!adminStarted) { adminStarted = true; startAdminSystem(); }
    } else {
        document.getElementById('admin-system').style.display = 'none';
        document.getElementById('admin-login').style.display = 'block';
    }
});

function startAdminSystem() {
    document.getElementById('admin-login').style.display = 'none';
    document.getElementById('admin-system').style.display = 'block';

    // 날짜 기본 필터 설정 (기본은 전체 조회로 날짜 비워둠)
    setDateRange('all');

    const userInfo = document.getElementById('admin-user-email');
    if (userInfo && auth.currentUser) userInfo.innerText = auth.currentUser.email;

    migrateLegacyWages().finally(() => loadAdminData());
    loadSearchEmployeeList();
    bindSearchAndActionEvents();

    // 새로고침 전에 보던 탭으로 (기본은 연장근로 결재)
    const lastTab = recallAdminView('adminTab');
    if (['leave', 'pay', 'staff', 'assoc', 'hrinfo', 'hrcareer', 'hrsign', 'structure'].includes(lastTab)) switchAdminTab(lastTab);
}

// 🔐 관리자 로그인 (브라우저 탭을 닫으면 로그아웃되도록 SESSION 유지)
function handleAdminLogin() {
    const email = document.getElementById('admin-email').value.trim();
    const pw = document.getElementById('admin-pw').value;
    if (!email || !pw) { alert("이메일과 비밀번호를 입력해 주세요."); return; }

    auth.setPersistence(firebase.auth.Auth.Persistence.SESSION)
        .then(() => auth.signInWithEmailAndPassword(email, pw))
        .catch(err => {
            console.error("관리자 로그인 실패:", err);
            alert("관리자 정보가 일치하지 않습니다.");
        });
}

// 🔁 예전 사원정보(employees)에 들어 있던 통상시급을 관리자 전용 급여정보로 옮기고 원래 칸은 삭제
// (사원 로그인 화면이 employees를 누구나 읽을 수 있어서, 금액 정보는 그곳에 두지 않음)
function migrateLegacyWages() {
    return db.collection("employees").get().then(snapshot => {
        const jobs = snapshot.docs
            .filter(doc => doc.data().hourlyWage !== undefined)
            .map(doc => db.collection("payroll_profiles").doc(doc.id)
                .set({ legacyHourlyWage: Number(doc.data().hourlyWage) || null }, { merge: true })
                .then(() => doc.ref.update({ hourlyWage: firebase.firestore.FieldValue.delete() })));
        return Promise.all(jobs);
    }).catch(err => console.error("통상시급 이전 실패:", err));
}

// 드롭다운 변경 시 필터 즉시 적용 바인딩

// 마지막에 본 탭 기억 → 새로고침해도 그 탭으로 (브라우저 탭을 닫으면 처음부터 · 관리자 로그인과 같은 범위)
function rememberAdminView(key, value) { try { sessionStorage.setItem(key, value); } catch (e) {} }
function recallAdminView(key) { try { return sessionStorage.getItem(key); } catch (e) { return null; } }

// 🗺 시스템 구조: 처음 열 때만 docs/structure.html 을 불러오고, 내용 높이에 맞춰 창 높이를 늘림 (스크롤 한 번으로 보기)
function openStructureTab() {
    const f = document.getElementById('structure-frame');
    if (f.dataset.loaded) return;
    f.dataset.loaded = '1';
    f.onload = () => { try { const fit = () => { f.style.height = f.contentDocument.documentElement.scrollHeight + 'px'; }; fit(); setTimeout(fit, 800); } catch (e) {} };
    f.src = 'docs/structure.html';
}

function switchAdminTab(tab) {
    const isLeave = tab === 'leave';
    rememberAdminView('adminTab', tab);
    document.getElementById('ot-admin-section').style.display = tab === 'ot' ? 'block' : 'none';
    document.getElementById('leave-admin-section').style.display = isLeave ? 'block' : 'none';
    document.getElementById('pay-admin-section').style.display = tab === 'pay' ? 'block' : 'none';
    document.getElementById('staff-admin-section').style.display = tab === 'staff' ? 'block' : 'none';
    document.getElementById('assoc-admin-section').style.display = tab === 'assoc' ? 'block' : 'none';
    document.getElementById('hrinfo-admin-section').style.display = tab === 'hrinfo' ? 'block' : 'none';
    document.getElementById('hrcareer-admin-section').style.display = tab === 'hrcareer' ? 'block' : 'none';
    document.getElementById('hrsign-admin-section').style.display = tab === 'hrsign' ? 'block' : 'none';
    document.getElementById('structure-admin-section').style.display = tab === 'structure' ? 'block' : 'none';
    document.getElementById('tab-ot-admin').classList.toggle('active', tab === 'ot');
    document.getElementById('tab-leave-admin').classList.toggle('active', isLeave);
    document.getElementById('tab-pay-admin').classList.toggle('active', tab === 'pay');
    document.getElementById('tab-staff-admin').classList.toggle('active', tab === 'staff');
    document.getElementById('tab-assoc-admin').classList.toggle('active', tab === 'assoc');
    document.getElementById('tab-hrinfo-admin').classList.toggle('active', tab === 'hrinfo');
    document.getElementById('tab-hrcareer-admin').classList.toggle('active', tab === 'hrcareer');
    document.getElementById('tab-hrsign-admin').classList.toggle('active', tab === 'hrsign');
    document.getElementById('tab-structure-admin').classList.toggle('active', tab === 'structure');
    if (tab === 'pay') openPayrollTab(); // js/payroll/payroll-month.js
    if (tab === 'staff') openStaffTab(); // js/admin/staff-admin.js
    if (tab === 'assoc') openAssocTab(); // js/assoc/assoc-list.js
    if (tab === 'hrinfo') openHrTab('info'); // js/hr/hr-table.js
    if (tab === 'hrcareer') openHrTab('career');
    if (tab === 'hrsign') openSignTab(); // js/hr/hr-sign.js
    if (tab === 'structure') openStructureTab();
    if (isLeave && !leaveAdminLoaded) {
        initLeaveYearSelect();
        loadLeaveAdmin();
        leaveAdminLoaded = true;
        if (['summary', 'promote'].includes(recallAdminView('leaveSubTab'))) switchLeaveSubTab(recallAdminView('leaveSubTab'));   // 연차 관리 안의 작은 탭도 기억
    }
}


// ⌨️ ESC로 창 닫기 (직원 화면과 같은 동작) - 관리자 화면의 모든 탭 창 공통
// 열린 창이 여러 개면 맨 위(나중에 열린, HTML에서 아래쪽) 창 하나만 닫음 → 한 번 더 누르면 그 아래 창
// 새 창을 추가하면 여기에 [창 id, 닫는 함수 이름]만 한 줄 넣으면 됨
const ADMIN_MODAL_CLOSERS = [
    ['assoc-modal', 'closeAssocModal'],
    ['assoc-imp-modal', 'closeAssocImport'],
    ['hr-modal', 'closeHrModal'],
    ['hr-imp-modal', 'closeHrImport'],
    ['sign-imp-modal', 'closeSignImport'],
    ['leave-detail-modal', 'closeLeaveDetail'],
    ['pay-emp-modal', 'closePayEmpModal'],
    ['pay-empxl-dl-modal', 'closeEmpXlDownload'],
    ['staff-resign-modal', 'closeResignDialog'],
    ['staff-deleted-modal', 'closeDeletedStaff'],
    ['lvimp-modal', 'closeLeaveImport'],
    ['pay-empxl-up-modal', 'closeEmpXlUpload'],
    ['pay-import-modal', 'closePayImport'],
    ['pay-company-modal', 'closePayCompanyModal'],
    ['pay-doc-modal', 'closePayDoc'],
    ['pay-bulk-modal', 'closeBulkSend'],      // 보내는 중에는 closeBulkSend()가 스스로 안 닫음
    ['pay-log-modal', 'closePaySendLog'],
    ['detail-modal', 'closeModal']
];
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.isComposing) return;
    const open = ADMIN_MODAL_CLOSERS
        .map(([id, fn]) => ({ el: document.getElementById(id), fn }))
        .filter(m => m.el && getComputedStyle(m.el).display !== 'none');
    if (!open.length) return;
    // 급여대장 검수 화면(.audit)은 바깥 클릭처럼 ESC로도 안 닫음 (처리 중인 선택이 사라지지 않게)
    const top = open.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING) ? 1 : -1)[0];
    if (top.el.id === 'pay-import-modal' && top.el.querySelector('.audit')) return;
    if (typeof window[top.fn] === 'function') {
        e.preventDefault();
        window[top.fn]();
    }
});
