// ==========================================
// 🏛 협회 관리 - 공통: 협회·교육 칸 정의 · 날짜/글자 도우미(asYmd·asText·birthFromRrn… 인사·자격도 같이 씀) · 교육 기록 계산 (assoc-core.js)
// 기술자 협회 가입·교육 현황 - 사람은 직원정보 명단(hr_staff), 교육 기록·메모만 hr_edu 에 저장 (2026-11-24 구조 변경)
// 저장: hr_edu (교육 기록·메모, 문서 ID = 직원정보 ID · 관리자만 - firestore.rules 의 hr_ 규칙) · 예전 association_members 는 보관만
// 처음 데이터: 직원명단.xlsx 의 '교육이수현황'·'교육신청현황' 두 시트에 있는 사람 전원
//   + '1기본정보'(직위·부서·입사일·전화·이메일·생년월일) + '2경력,학력'(분야·등급·회사등록·자격증)
//   ⚠️ 주민번호 전체·주소·비밀번호 칸은 읽지 않음 (생년월일만 주민번호 앞 6자리로)
// ==========================================

const ASSOCS = [
    { k: 'elec',  label: '전기기술인협회',   short: '전기',     re: /전기기술인|^전기$|\(전기[+,]|전기,|전기\+/ },
    { k: 'ict',   label: '정보통신공사협회', short: '정보통신', re: /정보통신|통신/ },
    { k: 'sig',   label: '철도신호협회',     short: '철도신호', re: /철도신호/ },
    { k: 'eng',   label: '엔지니어링협회',   short: '엔지니어링', re: /엔지니어링/ },
    { k: 'erail', label: '전기철도협회',     short: '전기철도', re: /전기철도/ },
    { k: 'drive', label: '철도운전협회',     short: '철도운전', re: /철도운전/ },
];
// 교육 칸 6개: 설계(1)(2) · 감리(1)(2) · 기타(전기철도/철도신호) · 철도운전
const EDU_SLOTS = [
    { k: 'd1', group: '설계', label: '설계 (1)' }, { k: 'd2', group: '설계', label: '설계 (2)' },
    { k: 's1', group: '감리', label: '감리 (1)' }, { k: 's2', group: '감리', label: '감리 (2)' },
    { k: 'etc', group: '기타', label: '기타 교육' }, { k: 'drive', group: '기타', label: '철도운전' },
];
const EDU_STATUSES = ['이수', '신청완료', '신청대기', '신청필요'];
const ASSOC_SOON_DAYS = 90;   // 다음 교육 기한이 이 안이면 '임박'
const EDU_VALID_YEARS = 3;    // 교육은 종료일부터 3년 - 1일까지 유효 (예: 23.11.14 종료 → 26.11.13까지, 11.14부터 무효)
const EDU_KEEP_YEARS = 10;    // 교육 기록은 종료일부터 10년 보관, 지나면 저장할 때 지움

const AS = { members: [], filter: { assoc: '', due: '', q: '' }, sort: { key: 'name', dir: 1 }, editingId: null, loaded: false };

// ------------------------------------------
// 날짜·값 도우미
// ------------------------------------------
function asYmd(v) {
    if (typeof v === 'number' && v > 20000 && v < 80000) {   // 엑셀 날짜 일련번호
        const t = new Date(Math.round((v - 25569) * 86400000));
        return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
    }
    const m = String(v || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    return m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : '';
}
function asStatus(v) { const s = String(v || '').trim(); return EDU_STATUSES.includes(s) ? s : ''; }
function asText(v) { return String(v ?? '').replace(/\s+/g, ' ').trim(); }
function asShort(ymd) { return ymd ? ymd.slice(2).replace(/-/g, '.') : ''; }
function asToday() { return toYmd(new Date()); }
function asDaysTo(ymd) { return Math.round((parseYmd(ymd) - parseYmd(asToday())) / 86400000); }

// 주민번호 앞 6자리 + 성별자리 → 생년월일 (주민번호 자체는 저장 안 함)
function birthFromRrn(rrn) {
    const m = String(rrn || '').match(/^(\d{2})(\d{2})(\d{2})-?(\d)/);
    if (!m) return '';
    const century = ['1', '2', '5', '6'].includes(m[4]) ? '19' : ['3', '4', '7', '8'].includes(m[4]) ? '20' : '';
    return century ? `${century}${m[1]}-${m[2]}-${m[3]}` : '';
}

// '(전기+전기철도)' · '한국정보통신공사협회' · '전기,통신,철도신호' → 협회 키 목록
function assocKeysFrom(text) {
    const t = asText(text);
    if (!t) return [];
    const keys = new Set();
    t.split(/[+,/()]/).map(s => s.trim()).filter(Boolean).forEach(part => {
        if (/전기철도/.test(part)) keys.add('erail');
        else if (/철도신호/.test(part)) keys.add('sig');
        else if (/철도운전/.test(part)) keys.add('drive');
        else if (/엔지니어링/.test(part)) keys.add('eng');
        else if (/통신/.test(part)) keys.add('ict');
        else if (/전기/.test(part)) keys.add('elec');
    });
    return [...keys];
}

// ------------------------------------------
// 교육 기록: 칸마다 여러 건(이력) 보관 - edu[칸] = { records: [{ assoc, status, from, to, next }] }
// (예전 저장 모양 edu[칸] = { assoc, status, from, to, next } 한 건도 그대로 읽음)
// ------------------------------------------
const validYmd = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : '';
const recEnd = (r) => r.to || r.from || '';
function addYearsYmd(ymd, years, days = 0) {
    const d = parseYmd(ymd);
    d.setFullYear(d.getFullYear() + years);
    d.setDate(d.getDate() + days);
    return toYmd(d);
}
const eduKeepFrom = () => addYearsYmd(asToday(), -EDU_KEEP_YEARS);
const recEmpty = (r) => !r.from && !r.to && !r.next && !['신청완료', '신청대기', '신청필요'].includes(r.status);
// 칸의 기록 목록 (최신순, 종료일 10년 지난 기록 제외)
function eduRecs(m, k) {
    const e = (m && m.edu && m.edu[k]) || null;
    if (!e) return [];
    const list = Array.isArray(e.records) ? e.records : [e];
    return list
        // 날짜 칸은 'YYYY-MM-DD' 글자만 인정 (엑셀의 0·1006 같은 값이 들어와도 화면이 멈추지 않게)
        .map(r => ({ assoc: asText(r.assoc), status: asStatus(r.status), from: validYmd(r.from), to: validYmd(r.to), next: validYmd(r.next) }))
        .filter(r => !recEmpty(r) && (!recEnd(r) || recEnd(r) >= eduKeepFrom()))
        .sort((a, b) => (recEnd(b) || b.next || '9999').localeCompare(recEnd(a) || a.next || '9999'));
}
const isDone = (r) => (r.status === '이수' || !r.status) && !!recEnd(r);
// 기록 한 건의 유효 기한: 종료일 + 3년 - 1일 (기타·철도운전은 유효기간을 직접 적었으면 그 날짜)
function recExpiry(r, k) {
    if (['etc', 'drive'].includes(k) && r.next) return r.next;
    return recEnd(r) ? addYearsYmd(recEnd(r), EDU_VALID_YEARS, -1) : (r.next || '');
}
// 칸의 현재 유효 기한 = 가장 최근 이수 기록의 유효 기한 (이수 기록이 없으면 예전 '다음 기한' 값)
function slotExpiry(m, k) {
    const recs = eduRecs(m, k);
    const done = recs.find(isDone);
    if (done) return recExpiry(done, k);
    const legacy = recs.find(r => r.next);
    return legacy ? legacy.next : '';
}
// 가장 가까운 교육 기한 (모든 칸 중)
function nextDueOf(m) {
    const dates = EDU_SLOTS.map(s => slotExpiry(m, s.k)).filter(Boolean).sort();
    return dates[0] || '';
}
function dueLevel(ymd) {
    if (!ymd) return '';
    const d = asDaysTo(ymd);
    return d < 0 ? 'over' : d <= ASSOC_SOON_DAYS ? 'soon' : 'ok';
}
