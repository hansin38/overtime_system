// 🎓 인사 · 자격 - 직원 수정 창 · 퇴사 처리 (hr-modal.js)

// ------------------------------------------
// ✏️ 수정 창 (1안): 줄을 누르면 그 사람 창 · [👤 기본정보] [📚 경력·자격] · 바꾼 칸은 노랗게 → [저장]
//   처음 한 번만 엑셀로 올리고, 그다음부터는 이 화면이 원본 · 고칠 때마다 변경 기록(history)을 남김(최근 50건)
//   퇴사는 지우지 않고 [퇴사 처리] → 기본 목록에서 숨김 (위쪽 [퇴사자] 버튼으로 보기)
// ------------------------------------------
const HR_DEGREES = ['고졸', '전문대졸', '학사', '석사', '박사'];
// 구분(협회) 글자 → 협회 이름 목록 (협회 관리와 같은 6개 · 저장은 '전기기술인협회, 전기철도협회' 처럼)
// 📝 협회별 등록 분야 (전기기술인협회 · 정보통신공사협회만): career.assocReg = { elec: ['설계','감리'], ict: ['설계'] } (2026-12-02)
//   협회 관리의 필수 교육(자동): 설계 → 설계 (1)·(2), 감리 → 감리 (1)·(2) · 저장한 적 없으면 분야 칸 글자로 추측
const HR_REG_ASSOCS = ['elec', 'ict'];
const HR_REG_KINDS = ['설계', '감리'];
function hrRegOf(career, k) {
    const c = career || {}, r = c.assocReg && c.assocReg[k];
    if (Array.isArray(r)) return HR_REG_KINDS.filter(x => r.includes(x));
    return HR_REG_KINDS.filter(x => String(c.field || '').includes(x));
}
// 변경 기록용 글자: '전기기술인협회 설계/감리 · 정보통신공사협회 설계'
const hrRegText = (reg, keys) => HR_REG_ASSOCS.filter(k => keys.includes(k)).map(k => `${ASSOCS.find(a => a.k === k).label} ${(reg[k] || []).join('/') || '(없음)'}`).join(' · ');
function hrPickedReg(box) {
    const reg = {};
    HR_REG_ASSOCS.forEach(k => { reg[k] = Array.from(box.querySelectorAll(`.hr-reg[data-assoc="${k}"] input:checked`)).map(i => i.value); });
    return reg;
}
const hrAssocLabels = (text) => assocKeysFrom(text).map(k => ASSOCS.find(a => a.k === k).label).join(', ');
const HR_FIELDS = {
    info: [
        { k: 'name', label: '이름', root: true }, { k: 'position', label: '직급', pick: 'pos' }, { k: 'department', label: '부서', pick: 'dept' },
        { k: 'birth', label: '생년월일', type: 'date' }, { k: 'hireDate', label: '입사일', type: 'date' }, { k: 'phone', label: '전화번호', ph: '010-0000-0000' },
        { k: 'email', label: '이메일', span: 3 }, { k: 'address', label: '주소', span: 3 },
    ],
    career: [
        { k: 'field', label: '분야', options: ['', '설계', '감리', '설계/감리'] }, { k: 'grade', label: '자격등급', options: ['', ...HR_GRADES] }, { k: 'companyReg', label: '회사등록', options: ['', 'Y', 'N'] },
        { k: 'licenseDate', label: '합격일', type: 'date' },
        { k: 'group', label: '구분(협회)', hint: '여러 개 고를 수 있어요 · 협회 관리의 가입 협회에도 그대로 반영돼요', assoc: true, span: 3 },
        { k: 'license', label: '자격증', span: 2 }, { k: 'licenseNo', label: '자격증 발급번호' },
        { k: 'school', label: '최종학력(학교)' }, { k: 'degree', label: '학위', options: ['', ...HR_DEGREES] }, { k: 'major', label: '학과(전공)' },
        { k: 'gradYear', label: '졸업(YYYY.MM)', ph: '2020.08' },
    ],
};
HR.showResigned = false;
HR.edit = null;   // { id, tab, orig }

function hrFieldValue(p, tab, f) {
    if (f.root) return p ? p[f.k] || '' : '';
    const d = p && p[tab];
    if (!d) return tab === 'career' && ['department', 'position'].includes(f.k) ? ((p && p.info) || {})[f.k] || '' : '';   // 경력 미입력이면 부서·직급은 직원정보 값으로 채워 둠
    if (f.k === 'companyReg') return d.companyReg === true ? 'Y' : d.companyReg === false ? 'N' : '';
    return d[f.k] ?? '';
}
function openHrModal(id = null, tab = 'info') {
    const p = id ? HR.people.find(x => x.id === id) : null;
    if (id && !p) return;
    HR.edit = { id, tab, orig: p };
    const depts = [...new Set(HR.people.map(x => (x.info || {}).department || (x.career || {}).department).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
    const field = (t, f) => {
        const v = String(hrFieldValue(p, t, f));
        const id2 = `hrf-${t}-${f.k}`;
        // 직급·부서: 누르면 전체 목록 + 맨 아래 '＋ 직접 입력' (목록에 없는 기존 값도 보여줌)
        const pickList = f.pick === 'pos' ? HR_POS_PICK : f.pick === 'dept' ? depts : null;
        const input = pickList
            ? `<select id="${id2}" data-orig="${esc(v)}" onchange="onHrPick(this, '${f.label}')"><option value="">-</option>${pickList.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}${v && !pickList.includes(v) ? `<option selected>${esc(v)}</option>` : ''}<option value="__new__">＋ 직접 입력</option></select>`
            : f.assoc
            ? `<div id="${id2}" class="hr-assoc-picks" data-orig="${esc(hrAssocLabels(v))}" data-orig-reg="${esc(hrRegText(Object.fromEntries(HR_REG_ASSOCS.map(k => [k, hrRegOf(p && p.career, k)])), HR_REG_ASSOCS))}">${ASSOCS.map(a => {
                const pill = `<label class="lvimp-emp"><input type="checkbox" value="${a.k}" ${assocKeysFrom(v).includes(a.k) ? 'checked' : ''} onchange="markHrAssoc('${id2}')"> ${a.label}</label>`;
                if (!HR_REG_ASSOCS.includes(a.k)) return pill;
                const reg = hrRegOf(p && p.career, a.k);
                return `<span class="hr-assoc-grp">${pill}<span class="hr-reg" data-assoc="${a.k}" title="이 협회에 등록된 분야 - 협회 관리의 필수 교육으로 쓰여요">${HR_REG_KINDS.map(x => `<label><input type="checkbox" value="${x}" ${reg.includes(x) ? 'checked' : ''} onchange="markHrAssoc('${id2}')"> ${x}</label>`).join('')}</span></span>`;
            }).join('')}</div>`
            : f.options
            ? `<select id="${id2}" data-orig="${esc(v)}" onchange="markHrChange(this)">${f.options.map(o => `<option value="${o}" ${o === v ? 'selected' : ''}>${o || '-'}</option>`).join('')}${v && !f.options.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select>`
            : `<input id="${id2}" ${f.type ? `type="${f.type}"` : ''} ${f.list ? `list="${f.list}"` : ''} value="${esc(v)}" data-orig="${esc(v)}" placeholder="${esc(f.ph || '')}" oninput="markHrChange(this)">`;
        return `<div ${f.span ? `style="grid-column: span ${f.span};"` : ''}><label>${f.label}${f.hint ? ` <small class="sub">· ${f.hint}</small>` : ''}</label>${input}</div>`;
    };
    const last = p && Array.isArray(p.history) && p.history.length ? p.history[p.history.length - 1] : null;
    const hist = p && Array.isArray(p.history) ? p.history.slice().reverse() : [];
    document.getElementById('hr-modal-title').innerText = p ? `직원 정보 · ${p.name}${p.resigned ? ' (퇴사)' : ''}` : '직원 추가';
    document.getElementById('hr-modal-body').innerHTML = `
        <div class="lv-subtabs" style="margin-bottom: 12px;">
            <button type="button" id="hrm-tab-info" onclick="switchHrModalTab('info')">👤 기본정보</button>
            <button type="button" id="hrm-tab-career" onclick="switchHrModalTab('career')">📚 경력 · 자격${p && !p.career ? ' <small>(없음)</small>' : ''}</button>
        </div>
        <div id="hrm-pane-info" class="pay-fg c3">${HR_FIELDS.info.map(f => field('info', f)).join('')}</div>
        <div id="hrm-pane-career" class="pay-fg c3"><div class="hr-note" style="grid-column: span 3;">부서 · 직급: <b>${esc([(p && p.info || {}).department, (p && p.info || {}).position].filter(Boolean).join(' · ') || '-')}</b> <span class="sub">(기본정보에서 바꿔요)</span></div>${p && !p.career ? '<div class="hr-note" style="grid-column: span 3;">경력 관리를 하지 않는 직원이에요. 칸을 채우고 저장하면 직원경력 관리에 나와요.</div>' : ''}${HR_FIELDS.career.map(f => field('career', f)).join('')}</div>
        ${p && p.resigned ? `<div class="hr-note warn">🚪 ${esc(p.resigned.date || '')} 퇴사 처리된 직원이에요.</div>` : ''}
        ${hist.length ? `<details class="hr-hist"><summary>🕘 변경 기록 ${hist.length}건</summary>${hist.map(h => `<div><b>${esc(h.at || '')}</b>${h.by ? ` <span class="sub">(${esc(h.by)})</span>` : ''} ${h.changes.map(c => `${esc(c.label)} <span class="sub">${esc(c.from || '(빈칸)')}</span> → ${esc(c.to || '(빈칸)')}`).join(' · ')}</div>`).join('')}</details>` : ''}`;
    document.getElementById('hr-modal-last').innerText = last ? `마지막 수정: ${last.at} · ${last.changes.slice(0, 2).map(c => `${c.label} ${c.from || '(빈칸)'} → ${c.to || '(빈칸)'}`).join(' · ')}${last.changes.length > 2 ? ` 외 ${last.changes.length - 2}칸` : ''}` : (p ? '' : '새 직원은 이름만 있어도 저장돼요');
    const rb = document.getElementById('hr-modal-resign');
    rb.style.display = p ? '' : 'none';
    rb.innerText = p && p.resigned ? '퇴사 취소' : '퇴사 처리';
    switchHrModalTab(tab);
    document.getElementById('hr-modal').style.display = 'flex';
}
function switchHrModalTab(tab) {
    if (HR.edit) HR.edit.tab = tab;
    ['info', 'career'].forEach(t => {
        document.getElementById(`hrm-pane-${t}`).style.display = t === tab ? '' : 'none';
        document.getElementById(`hrm-tab-${t}`).classList.toggle('on', t === tab);
    });
}
function markHrAssoc(id) {
    const box = document.getElementById(id);
    box.classList.toggle('chg', hrPickedAssoc(box) !== (box.dataset.orig || '') || hrRegText(hrPickedReg(box), HR_REG_ASSOCS) !== (box.dataset.origReg || ''));
}
const hrPickedAssoc = (box) => Array.from(box.querySelectorAll('label.lvimp-emp > input:checked'))   // 협회 칩만 (옆의 설계·감리 체크는 빼고)
        .map(i => ASSOCS.find(a => a.k === i.value).label).join(', ');
function onHrPick(sel, label) {
    if (sel.value === '__new__') {
        const v = (prompt(`새 ${label}을(를) 입력해 주세요`) || '').trim();
        if (v) { const opt = document.createElement('option'); opt.textContent = v; sel.insertBefore(opt, sel.lastElementChild); sel.value = v; }
        else sel.value = sel.dataset.orig || '';
    }
    markHrChange(sel);
}
function markHrChange(el) { el.classList.toggle('chg', el.value.trim() !== (el.dataset.orig || '')); }
function closeHrModal() { document.getElementById('hr-modal').style.display = 'none'; HR.edit = null; }
// 협회 관리 수정 창에서 [직원정보에서 고치기]로 왔다가 취소해도 협회 관리 창으로 돌아가지 않음 (저장했을 때만 새로 그림)
const hrNow = () => { const d = new Date(); return `${toYmd(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };

function saveHrModal() {
    const e = HR.edit;
    if (!e) return;
    const p = e.orig;
    const val = (t, k) => { const el = document.getElementById(`hrf-${t}-${k}`); if (!el) return ''; return el.classList.contains('hr-assoc-picks') ? hrPickedAssoc(el) : (el.value || '').trim(); };
    const name = val('info', 'name');
    if (!name) { alert('이름을 입력해 주세요.'); switchHrModalTab('info'); return; }
    const changes = [];
    const pick = (t) => {
        const out = { ...((p && p[t]) || {}) };
        HR_FIELDS[t].filter(f => !f.root).forEach(f => {
            const raw = String(hrFieldValue(p, t, f)), after = val(t, f.k);
            if (f.assoc && hrAssocLabels(raw) === after) { out[f.k] = raw; return; }   // 고른 협회가 같으면 원래 글자 그대로 (바뀐 것 아님)
            const before = raw;
            if (before !== after) changes.push({ label: `${t === 'career' ? '[경력] ' : ''}${f.label}`, from: before, to: after });
            out[f.k] = f.k === 'companyReg' ? (after === 'Y' ? true : after === 'N' ? false : null) : (f.k === 'gradYear' ? hrYm(after) : after);
        });
        return out;
    };
    if (p && p.name !== name) changes.push({ label: '이름', from: p.name, to: name });
    const info = pick('info');
    const careerOut = { ...pick('career'), department: info.department, position: info.position };   // 부서·직급은 기본정보와 같게
    // 전기기술인 · 정보통신 협회의 설계/감리 등록 (고른 협회만 저장)
    const regBox = document.getElementById('hrf-career-group');
    if (regBox) {
        const keys = assocKeysFrom(careerOut.group), now = hrPickedReg(regBox);
        const before = Object.fromEntries(HR_REG_ASSOCS.map(k => [k, hrRegOf(p && p.career, k)]));
        const tBefore = hrRegText(before, keys), tAfter = hrRegText(now, keys);
        const assocReg = {};
        HR_REG_ASSOCS.filter(k => keys.includes(k)).forEach(k => { assocReg[k] = now[k]; });
        if (tBefore !== tAfter) changes.push({ label: '[경력] 협회 등록 분야', from: tBefore, to: tAfter });
        if (tBefore !== tAfter || (p && p.career && p.career.assocReg) || Object.keys(assocReg).length) careerOut.assocReg = assocReg;
    }
    const careerHasValue = HR_FIELDS.career.some(f => { const v = careerOut[f.k]; return v !== '' && v !== null && v !== undefined && !['position', 'department'].includes(f.k); });
    const career = (p && p.career) || careerHasValue ? careerOut : null;
    if (p && !changes.length) { closeHrModal(); return; }
    const history = ((p && p.history) || []).concat(p ? [{ at: hrNow(), changes }] : [{ at: hrNow(), changes: [{ label: '직원 추가', from: '', to: name }] }]).slice(-50);
    const doc = { ...(p || {}), name, info, career, history, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
    delete doc.id;
    const ref = p ? db.collection('hr_staff').doc(p.id) : db.collection('hr_staff').doc();
    ref.set(doc).then(() => {
        const saved = { ...doc, id: ref.id, updatedAt: null };
        HR.people = p ? HR.people.map(x => x.id === p.id ? saved : x) : HR.people.concat([saved]);
        closeHrModal();
        renderHr('info'); renderHr('career');
        if (HR.afterSave) { const f = HR.afterSave; HR.afterSave = null; f(); }   // 협회 관리에서 열었으면 협회 관리도 새로
    }).catch(err => {
        console.error('직원정보 저장 실패:', err);
        alert(err && err.code === 'permission-denied' ? '권한이 없어 저장하지 못했어요.\nFirebase 콘솔 > Firestore > 규칙에 hr_ 규칙을 게시해 주세요.' : '저장 중 오류가 발생했어요.');
    });
}

function toggleHrResign() {
    const p = HR.edit && HR.edit.orig;
    if (!p) return;
    let resigned = null, change;
    if (p.resigned) {
        if (!confirm(`${p.name} 님의 퇴사 처리를 취소할까요?`)) return;
        change = { label: '퇴사 취소', from: p.resigned.date || '', to: '' };
    } else {
        const date = prompt(`${p.name} 님 퇴사일을 입력해 주세요 (YYYY-MM-DD)`, asToday());
        if (date === null) return;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) { alert('날짜를 2026-11-24 처럼 입력해 주세요.'); return; }
        resigned = { date: date.trim() };
        change = { label: '퇴사 처리', from: '', to: resigned.date };
    }
    const history = (p.history || []).concat([{ at: hrNow(), changes: [change] }]).slice(-50);
    db.collection('hr_staff').doc(p.id).update({ resigned, history, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }).then(() => {
        HR.people = HR.people.map(x => x.id === p.id ? { ...x, resigned, history } : x);
        closeHrModal();
        renderHr('info'); renderHr('career');
    }).catch(err => { console.error(err); alert('저장 중 오류가 발생했어요.'); });
}
function toggleHrMenu(ev, kind) {
    ev.stopPropagation();
    const m = document.getElementById(`hr-more-${kind}`);
    m.style.display = m.style.display === 'block' ? 'none' : 'block';
}
document.addEventListener('click', () => ['info', 'career'].forEach(k => { const m = document.getElementById(`hr-more-${k}`); if (m) m.style.display = 'none'; }));
function toggleHrShowResigned() { HR.showResigned = !HR.showResigned; renderHr('info'); renderHr('career'); }
