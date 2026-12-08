// ==========================================
// index.js (로그인 전용)
// ==========================================

// Firebase 초기화 (로그인 화면에서도 DB 조회가 필요하므로 필수!)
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

// -----------------------------------------------------------------
// 화면 흐름: 로그인 → 메뉴(연장근무일지 / 연차신청) 선택
// 이미 로그인한 상태(같은 탭)면 바로 메뉴 화면을 보여줌
// -----------------------------------------------------------------
window.addEventListener('DOMContentLoaded', () => {
    let savedUser = null;
    try { savedUser = JSON.parse(sessionStorage.getItem('currentUser')); } catch (e) {}
    if (savedUser && savedUser.name && savedUser.phone) {
        showPortalMenu(savedUser.name);
    } else {
        document.getElementById('login-container').style.display = 'block';
    }
});

function showPortalMenu(name) {
    document.getElementById('login-container').style.display = 'none';
    document.getElementById('portal-user-name').innerText = name;
    document.getElementById('portal-main-screen').style.display = 'block';
    checkInbox();
}

// 🔔 알림 (수신함 문서): 종 숫자 = 확인 전이거나 계획서를 아직 안 보낸 문서 · 누르면 최근 문서 목록
let portalNotices = [];
function checkInbox() {
    let u = null;
    try { u = JSON.parse(sessionStorage.getItem('currentUser')); } catch (e) {}
    const badge = document.getElementById('portal-bell-badge');
    badge.textContent = ''; portalNotices = [];
    document.getElementById('portal-bell-drop').classList.remove('open');
    if (!u || !u.name) return;
    db.collection('leave_notices').where('name', '==', u.name).where('phone', '==', u.phone).get().then(snap => {
        portalNotices = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));
        const todo = portalNotices.filter(portalNoticeTodo).length;
        badge.textContent = todo || '';
    }).catch(err => console.error('알림 확인 실패:', err));
}
const portalIsNotice = d => d.step === 'n1' || d.step === 'e1';
const portalNoticeTodo = d => !d.confirmedAt || (portalIsNotice(d) && !d.plan);
const portalMD = ymd => ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}` : '';

function togglePortalBell(e) {
    e.stopPropagation();
    const drop = document.getElementById('portal-bell-drop');
    if (drop.classList.toggle('open')) {
        const items = portalNotices.slice(0, 6).map(d => {
            const state = !d.readAt ? '새 문서' : !d.confirmedAt ? '확인 전'
                : portalIsNotice(d) ? (d.plan ? '계획서 보냄' : `계획서 작성 필요 · 기한 ${portalMD(d.planDue)}`) : (d.applied ? '연차 신청함' : '확인함');
            const go = portalIsNotice(d) && d.confirmedAt && !d.plan ? `?box=out&compose=${encodeURIComponent(d.id)}` : `?view=${encodeURIComponent(d.id)}`;
            return `<div class="it ${portalNoticeTodo(d) ? 'todo' : ''}" onclick="location.href='leave/leave-inbox.html${go}'">
                <i>${portalIsNotice(d) ? '📢' : '📅'}</i>
                <div><b>${d.title || '알림'}</b><small>${portalMD(d.issueDate)} · ${state}</small></div>
                ${portalNoticeTodo(d) ? '<span class="dot"></span>' : ''}
            </div>`;
        }).join('');
        drop.innerHTML = `<div class="h">알림 <span onclick="location.href='leave/leave-inbox.html'">모두 보기</span></div>${items || '<div class="empty">받은 알림이 없어요</div>'}`;
    }
}
document.addEventListener('click', () => document.getElementById('portal-bell-drop')?.classList.remove('open'));

function selectSystem(mode) {
    location.href = (mode === 'leave') ? 'leave/leave-apply.html' : 'employee.html';
}

function logoutUser() {
    sessionStorage.removeItem('currentUser');
    document.getElementById('login-name').value = '';
    document.getElementById('login-phone').value = '';
    document.getElementById('portal-main-screen').style.display = 'none';
    document.getElementById('login-container').style.display = 'block';
}
// -----------------------------------------------------------------


// 관리자 로그인은 메인 화면에 노출하지 않고 admin.html에서 별도 진행


// 퇴사일이 오늘보다 앞이면 퇴사자 (퇴사일 당일까지는 근무일이라 로그인 가능)
function isResignedEmployee(e) {
    if (!e || !e.resignDate) return false;
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return e.resignDate < today;
}

// 사원 로그인 (기존 오리지널 DB 조회 로직 토씨 하나 안 틀리고 그대로!)
function handleLogin() {
    const nameInput = document.getElementById('login-name').value.trim();
    let phoneInput = document.getElementById('login-phone').value.trim();    

    if(!nameInput || !phoneInput) { 
        alert("이름과 휴대폰 번호를 모두 입력해주세요."); 
        return; 
    }

    // 숫자만 추출한 뒤 무조건 마지막 4자리만 가져와서 비교
    phoneInput = phoneInput.replace(/[^0-9]/g, ''); 
    if (phoneInput.length >= 4) {
        phoneInput = phoneInput.slice(-4); 
    } else {
        alert("비밀번호는 휴대폰 뒷자리 4자리를 정확히 입력해주세요.");
        return;
    }

    // 'employees' 컬렉션 조회 진행
    db.collection("employees")
        .where("name", "==", nameInput)
        .where("phoneLast4", "==", phoneInput)
        .get()
        .then((snapshot) => {
            if (snapshot.empty) {
                alert("등록되지 않은 사원이거나 정보가 일치하지 않습니다. 관리자에게 사원 등록 여부를 문의해 주세요.");
                return;
            }
            // 퇴사 처리된 사원(퇴사일 다음 날부터)은 로그인 막음 - 정보·기록은 관리자 화면에 그대로 보관
            if (isResignedEmployee(snapshot.docs[0].data())) {
                alert("퇴사 처리된 계정이라 로그인할 수 없습니다. 문의는 관리자에게 해 주세요.");
                return;
            }
            
            // 💡 [원복 완료] 기존 employee.js가 읽어갈 수 있도록 오리지널 키와 JSON 포맷으로 저장합니다!
            const currentUser = { name: nameInput, phone: phoneInput };
            sessionStorage.setItem('currentUser', JSON.stringify(currentUser));
            // 로그인 후 메뉴 화면에서 연장근무일지 / 연차신청 선택
            showPortalMenu(nameInput);
        })
        .catch(err => {
            console.error("로그인 조회 실패 원인 상세:", err);
            alert("로그인 중 오류가 발생했습니다.");
        });
}