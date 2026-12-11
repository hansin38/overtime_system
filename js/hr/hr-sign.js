// ==========================================
// ✍️ 인사 · 자격 - 직원싸인 관리 (hr-sign.js · 관리자만)
// - 사인이 필요한 사람만 명단에 있음 (직원명단.xlsx 「3싸인」 시트의 사람 · 전 직원이 아님)
//   명단에 있는데 사인이 없으면 빈칸 → [사인 올리기]로 그림 파일을 넣으면 됨
// - 저장: hr_sign 컬렉션 (문서 하나 = 한 사람) { name, no, image(PNG data URL), srcHash, source: 'excel'|'upload', updatedAt }
//   hr_ 로 시작하므로 firestore.rules 의 hr_ 규칙(관리자만)이 그대로 적용 → 규칙 다시 게시할 필요 없음
// - 부서·직급은 직원정보(hr_staff) 값을 보여줌 (없으면 엑셀 싸인 시트 값)
// - 엑셀에서 가져오기: js/hr-sign-parse.js 로 그림을 꺼내 → 자르기(crop) 반영 · 최대 600×240 으로 줄여 PNG 로 저장
//   바뀐 것만 골라서 반영 (원본 그림 지문 srcHash 비교) · 사이트에서 직접 올린 사인은 기본으로 덮어쓰지 않음
// ==========================================

const SIGN = { list: [], loaded: false, q: '', filter: '', plan: null, uploadId: null };
const SIGN_MAX_W = 600, SIGN_MAX_H = 240;

function openSignTab() {
    const box = document.getElementById('sign-grid');
    const go = () => {
        if (SIGN.loaded) { renderSign(); return; }
        box.innerHTML = '<div class="sub" style="padding: 30px;">불러오는 중...</div>';
        db.collection('hr_sign').get().then(snap => {
            SIGN.list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            SIGN.loaded = true;
            renderSign();
        }).catch(err => {
            console.error('직원싸인 불러오기 실패:', err);
            box.innerHTML = `<div style="padding: 30px; color: var(--danger-color);">직원싸인을 불러오지 못했어요.${err && err.code === 'permission-denied' ? '<br><small>Firebase 콘솔 > Firestore > 규칙에 hr_ 규칙(관리자만)을 게시했는지 확인해 주세요.</small>' : ''}</div>`;
        });
    };
    // 부서·직급은 직원정보에서 → 직원정보도 같이 불러옴
    if (HR.loaded) go();
    else db.collection('hr_staff').get().then(snap => { HR.people = snap.docs.map(d => ({ id: d.id, ...d.data() })); HR.loaded = true; go(); }).catch(() => go());
}

const signStaffOf = (s) => HR.people.find(p => p.name === s.name) || null;
const signMeta = (s) => {
    const p = signStaffOf(s), i = (p && p.info) || {};
    return { department: i.department || s.department || '', position: i.position || s.position || '', resigned: !!(p && p.resigned) };
};

function setSignSearch(v) { SIGN.q = v; renderSign(); }
function setSignFilter(v) { SIGN.filter = SIGN.filter === v ? '' : v; renderSign(); }

function renderSign() {
    const box = document.getElementById('sign-grid');
    if (!box) return;
    const all = SIGN.list.slice().sort((a, b) => (a.no || 999) - (b.no || 999) || a.name.localeCompare(b.name, 'ko'));
    const nHave = all.filter(s => s.image).length;
    const q = SIGN.q.trim();
    const list = all.filter(s => (!q || [s.name, signMeta(s).department].some(x => String(x || '').includes(q)))
        && (!SIGN.filter || (SIGN.filter === 'none' ? !s.image : !!s.image)));
    const chip = (label, n, on, onclick) => `<button type="button" class="as-fc${on ? ' on' : ''}" onclick="${onclick}">${label}<b>${n}</b></button>`;
    document.getElementById('sign-chips').innerHTML = all.length ? `<div class="as-fchips">${chip('전체', all.length, !SIGN.filter, "SIGN.filter=''; renderSign()")}${chip('사인 있음', nHave, SIGN.filter === 'have', "setSignFilter('have')")}${chip('사인 없음', all.length - nHave, SIGN.filter === 'none', "setSignFilter('none')")}</div>` : '';
    document.getElementById('sign-count').innerText = `${list.length}명`;
    if (!all.length) { box.innerHTML = '<div class="sign-empty-all">아직 명단이 없어요.<br>[📤 엑셀에서 사인 가져오기]로 직원명단.xlsx 의 「3싸인」 시트를 올려 주세요.</div>'; return; }
    if (!list.length) { box.innerHTML = '<div class="sub" style="padding: 30px;">조건에 맞는 사람이 없어요</div>'; return; }
    box.innerHTML = list.map(s => {
        const m = signMeta(s);
        return `<div class="sign-card${s.image ? '' : ' none'}${m.resigned ? ' resigned' : ''}">
            <div class="sign-who"><b>${esc(s.name)}</b><small>${esc([m.department, m.position].filter(Boolean).join(' · ') || '-')}${m.resigned ? ' · 퇴사' : ''}</small></div>
            <div class="sign-img" onclick="pickSignFile('${s.id}')" title="${s.image ? '눌러서 다른 그림으로 바꾸기' : '눌러서 사인 올리기'}">${s.image ? `<img src="${s.image}" alt="${esc(s.name)} 사인">` : '<span>＋ 사인 올리기</span>'}</div>
            <div class="sign-foot"><span class="sub">${s.image ? (s.source === 'upload' ? '직접 올림' : '엑셀') : '사인 없음'}</span>
                ${s.image ? `<button type="button" class="pay-btn ghost" onclick="downloadSign('${s.id}')" title="PNG 로 받기">⬇</button><button type="button" class="pay-btn ghost" onclick="clearSign('${s.id}')" title="사인 그림만 지우기">지우기</button>` : ''}
                <button type="button" class="pay-btn ghost" onclick="removeSignPerson('${s.id}')" title="사인이 필요 없는 사람이면 명단에서 빼기">빼기</button></div>
        </div>`;
    }).join('');
}

// 그림 → (자르기 · 돌리기) → 최대 600×240 PNG data URL
function signToDataUrl(blob, crop, rot = 0) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob), img = new Image();
        img.onload = () => {
            const c = crop || { l: 0, t: 0, r: 0, b: 0 };
            const sx = img.naturalWidth * Math.max(0, c.l), sy = img.naturalHeight * Math.max(0, c.t);
            const sw = Math.max(1, img.naturalWidth * (1 - Math.max(0, c.l) - Math.max(0, c.r))), sh = Math.max(1, img.naturalHeight * (1 - Math.max(0, c.t) - Math.max(0, c.b)));
            const side = rot === 90 || rot === 270;   // 옆으로 돌리면 가로·세로가 바뀜
            const ow = side ? sh : sw, oh = side ? sw : sh;
            const k = Math.min(1, SIGN_MAX_W / ow, SIGN_MAX_H / oh);
            const cv = document.createElement('canvas');
            cv.width = Math.max(1, Math.round(ow * k)); cv.height = Math.max(1, Math.round(oh * k));
            const g = cv.getContext('2d');
            g.translate(cv.width / 2, cv.height / 2);
            g.rotate(rot * Math.PI / 180);
            g.drawImage(img, sx, sy, sw, sh, -sw * k / 2, -sh * k / 2, sw * k, sh * k);
            URL.revokeObjectURL(url);
            resolve(cv.toDataURL('image/png'));
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('그림을 읽지 못했어요.')); };
        img.src = url;
    });
}
// 원본 그림 지문 (FNV-1a) - 엑셀을 다시 올렸을 때 바뀐 사인만 찾기
function signHash(bytes, crop) {
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); }
    return `${(h >>> 0).toString(16)}-${bytes.length}-${JSON.stringify(crop || {})}`;
}
const signDocId = (name) => name.replace(/[\/.#$\[\]]/g, '_');

// ------------------------------------------
// 한 사람씩: 그림 파일 올리기 · 지우기 · 명단에서 빼기 · 받기
// ------------------------------------------
function pickSignFile(id) {
    SIGN.uploadId = id;
    const input = document.getElementById('sign-file');
    input.value = '';
    input.click();
}
function onSignFile(input) {
    const file = input.files && input.files[0], s = SIGN.list.find(x => x.id === SIGN.uploadId);
    if (!file || !s) return;
    if (!/^image\//.test(file.type)) { alert('그림 파일(PNG · JPG)을 골라 주세요.'); return; }
    if (s.image && !confirm(`${s.name} 님 사인을 이 그림으로 바꿀까요?`)) return;
    signToDataUrl(file).then(image => {
        const data = { image, source: 'upload', srcHash: null, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
        return db.collection('hr_sign').doc(s.id).set(data, { merge: true }).then(() => { Object.assign(s, data, { updatedAt: null }); renderSign(); });
    }).catch(err => { console.error(err); alert(err.message || '저장 중 오류가 발생했어요.'); });
}
function clearSign(id) {
    const s = SIGN.list.find(x => x.id === id);
    if (!s || !confirm(`${s.name} 님 사인 그림을 지울까요? (명단에는 남아요)`)) return;
    const data = { image: null, srcHash: null, source: null, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
    db.collection('hr_sign').doc(id).set(data, { merge: true }).then(() => { Object.assign(s, data); renderSign(); })
        .catch(err => { console.error(err); alert('저장 중 오류가 발생했어요.'); });
}
function removeSignPerson(id) {
    const s = SIGN.list.find(x => x.id === id);
    if (!s || !confirm(`${s.name} 님을 직원싸인 명단에서 뺄까요?${s.image ? '\n사인 그림도 같이 지워져요.' : ''}`)) return;
    db.collection('hr_sign').doc(id).delete().then(() => { SIGN.list = SIGN.list.filter(x => x.id !== id); renderSign(); })
        .catch(err => { console.error(err); alert('삭제 중 오류가 발생했어요.'); });
}
function downloadSign(id) {
    const s = SIGN.list.find(x => x.id === id);
    if (!s || !s.image) return;
    const a = document.createElement('a');
    a.href = s.image; a.download = `사인_${s.name}.png`;
    document.body.appendChild(a); a.click(); a.remove();
}
// ＋ 사람 추가: 직원정보에 있는데 명단에 없는 사람 중에서
function addSignPerson() {
    const inList = new Set(SIGN.list.map(s => s.name));
    const cand = HR.people.filter(p => !p.resigned && !inList.has(p.name)).map(p => p.name).sort((a, b) => a.localeCompare(b, 'ko'));
    const name = (prompt(`사인이 필요한 사람 이름을 입력해 주세요${cand.length ? `\n(명단에 없는 직원: ${cand.join(', ')})` : ''}`) || '').trim();
    if (!name) return;
    if (inList.has(name)) { alert('이미 명단에 있어요.'); return; }
    let id = signDocId(name), base = id, n = 1;
    while (SIGN.list.some(s => s.id === id)) id = `${base}_${++n}`;
    const data = { name, no: Math.max(0, ...SIGN.list.map(s => s.no || 0)) + 1, image: null, srcHash: null, source: null, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
    db.collection('hr_sign').doc(id).set(data).then(() => { SIGN.list.push({ id, ...data }); renderSign(); })
        .catch(err => { console.error(err); alert('저장 중 오류가 발생했어요.'); });
}

// ------------------------------------------
// 📤 엑셀에서 사인 가져오기 (「3싸인」 시트) → 바뀐 것만 골라서
// ------------------------------------------
function openSignImport() {
    SIGN.plan = null;
    document.getElementById('sign-imp-file').value = '';
    document.getElementById('sign-imp-result').innerHTML = '';
    const btn = document.getElementById('sign-imp-save');
    btn.disabled = true; btn.innerText = '저장';
    document.getElementById('sign-imp-modal').style.display = 'flex';
}
function closeSignImport() { document.getElementById('sign-imp-modal').style.display = 'none'; }

function onSignImportFile(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const out = document.getElementById('sign-imp-result');
    out.innerHTML = '<div class="sub" style="padding: 12px;">사인 그림을 꺼내는 중...</div>';
    file.arrayBuffer().then(async (buf) => {
        const rows = parseHrSignWorkbook(new Uint8Array(buf), XLSX);
        if (!rows) throw new Error("'3싸인' 시트를 찾지 못했어요. 직원명단 파일이 맞는지 확인해 주세요.");
        const items = [];
        for (const r of rows) {
            const cur = SIGN.list.find(s => s.name === r.name) || null;
            let image = null, srcHash = null;
            if (r.img) {
                const mime = r.img.ext === 'jpg' || r.img.ext === 'jpeg' ? 'image/jpeg' : `image/${r.img.ext}`;
                srcHash = signHash(r.img.bytes, { ...r.img.crop, rot: r.img.rot });
                try { image = await signToDataUrl(new Blob([r.img.bytes], { type: mime }), r.img.crop, r.img.rot); }
                catch (e) { console.warn(r.name, e); }
            }
            // 상태: new(명단에 새로) · img(사인 새로/바뀜) · same · keep(엑셀엔 사인 없음, 사이트엔 있음 → 그대로)
            let status;
            if (!cur) status = 'new';
            else if (image && cur.srcHash !== srcHash) status = cur.image ? 'changed' : 'added';
            else status = 'same';
            items.push({ r, cur, image, srcHash, status });
        }
        const inXl = new Set(rows.map(r => r.name));
        SIGN.plan = { items, notInXl: SIGN.list.filter(s => !inXl.has(s.name)) };
        renderSignImportPlan();
    }).catch(err => { console.error(err); out.innerHTML = ''; alert(err.message || '엑셀을 읽지 못했어요.'); });
}

function renderSignImportPlan() {
    const { items, notInXl } = SIGN.plan;
    const todo = items.filter(x => x.status !== 'same');
    const nNew = items.filter(x => x.status === 'new').length;
    const nImg = items.filter(x => ['changed', 'added'].includes(x.status) || (x.status === 'new' && x.image)).length;
    const thumb = (src) => src ? `<img src="${src}" alt="">` : '<span class="sub">없음</span>';
    const label = { new: '명단에 새로', added: '사인 새로', changed: '사인 바뀜' };
    document.getElementById('sign-imp-result').innerHTML = `
        <div class="lvimp-sum"><span>「3싸인」 명단 <b>${items.length}</b>명</span><span class="ok">사인 그림 <b>${items.filter(x => x.image).length}</b>개</span><span class="warn">반영할 것 <b>${todo.length}</b>명</span><span>그대로 <b>${items.length - todo.length}</b>명</span></div>
        ${todo.length ? `<div class="hrimp-list">${todo.map(x => {
            const i = items.indexOf(x), upload = x.cur && x.cur.source === 'upload';
            return `<label class="hrimp-row sign-imp-row"><input type="checkbox" class="sign-pick" data-i="${i}" ${upload ? '' : 'checked'} onchange="updateSignImportBtn()">
                <span class="hrimp-who"><b>${esc(x.r.name)}</b><small class="${x.status === 'new' ? 'hrimp-new' : ''}">${label[x.status]}${x.status === 'new' && !x.image ? ' · 사인 빈칸' : ''}</small>${upload ? '<span class="hrimp-edited">사이트에서 직접 올린 사인이 있어요</span>' : ''}</span>
                <span class="sign-imp-pair">${x.cur ? `<span class="sign-th">${thumb(x.cur.image)}</span><span class="sub">→</span>` : ''}<span class="sign-th">${thumb(x.image)}</span></span></label>`;
        }).join('')}</div>` : '<div class="hr-note">사이트와 엑셀의 사인이 모두 같아요. 바꿀 게 없어요.</div>'}
        <div class="pay-note" style="margin-top: 12px;">✅ 체크한 사람만 반영해요. 엑셀에 사인 그림이 없는 사람은 <b>빈칸으로 명단에만</b> 들어가요 (나중에 [사인 올리기]로 채우면 돼요).<br>
        ${notInXl.length ? `ℹ️ 사이트 명단에만 있는 ${notInXl.length}명(${notInXl.map(s => esc(s.name)).join(', ')})은 그대로 둬요.<br>` : ''}
        🔒 그림은 관리자만 볼 수 있게 저장돼요. 그림 하나는 최대 600×240 크기로 줄여서 저장해요.</div>`;
    updateSignImportBtn();
}
function updateSignImportBtn() {
    const n = document.querySelectorAll('#sign-imp-result .sign-pick:checked').length;
    const btn = document.getElementById('sign-imp-save');
    btn.disabled = !n;
    btn.innerText = n ? `${n}명 반영` : '저장';
}

async function saveSignImport() {
    const plan = SIGN.plan;
    if (!plan) return;
    const picks = Array.from(document.querySelectorAll('#sign-imp-result .sign-pick:checked')).map(el => plan.items[Number(el.dataset.i)]);
    if (!picks.length || !confirm(`체크한 ${picks.length}명을 반영할까요?`)) return;
    const btn = document.getElementById('sign-imp-save');
    btn.disabled = true; btn.innerText = '저장 중...';
    const stamp = firebase.firestore.FieldValue.serverTimestamp();
    const used = new Set(SIGN.list.map(s => s.id));
    const writes = picks.map(x => {
        const base = { name: x.r.name, no: x.r.row - 3, position: x.r.position, department: x.r.department, updatedAt: stamp };
        if (x.cur) return { id: x.cur.id, data: x.image ? { ...base, image: x.image, srcHash: x.srcHash, source: 'excel' } : base };
        let id = signDocId(x.r.name), b = id, n = 1;
        while (used.has(id)) id = `${b}_${++n}`;
        used.add(id);
        return { id, data: { ...base, image: x.image || null, srcHash: x.image ? x.srcHash : null, source: x.image ? 'excel' : null } };
    });
    try {
        // 그림이 들어 있어 한 번에 너무 크지 않게 10명씩 나눠 저장
        for (let i = 0; i < writes.length; i += 10) {
            const batch = db.batch();
            writes.slice(i, i + 10).forEach(w => batch.set(db.collection('hr_sign').doc(w.id), w.data, { merge: true }));
            await batch.commit();
        }
        alert(`${writes.length}명 반영했어요.`);
        closeSignImport();
        SIGN.loaded = false;
        openSignTab();
    } catch (err) {
        console.error('직원싸인 저장 실패:', err);
        alert(err && err.code === 'permission-denied' ? '권한이 없어 저장하지 못했어요.\nFirebase 콘솔 > Firestore > 규칙에 hr_ 규칙을 게시해 주세요.' : '저장 중 오류가 발생했어요.');
        updateSignImportBtn();
    }
}
