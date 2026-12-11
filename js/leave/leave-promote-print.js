// 📢 연차 사용촉진 - 인쇄 · 직원 수신함으로 보내기 · 한꺼번에 보내기/인쇄 (leave-promote-print.js)

// -----------------------------------------------------------------
// 인쇄 (A4 한 장씩 · 촉구서 아래에 직원이 쓰는 사용 계획서 붙임)
// -----------------------------------------------------------------
function lvpSheetHtml(step, row, year, f, opt = {}) {
    const online = !!opt.online;   // 직원 수신함용: 수령 서명란·종이 계획서 대신 화면의 [확인했습니다]·[사용 계획서 작성하기]
    const emp = row.emp, sch = row.sch, monthly = row.kind === 'monthly';
    const isNotice = step === 'n1' || step === 'e1';
    const issue = (f[step] && f[step].date) || lvpToday();
    const days = isNotice ? Number(f[step].days ?? 0) : null;
    const law = monthly ? '근로기준법 제61조 제2항' : '근로기준법 제61조 제1항';
    const periodText = `${lvpKDate(sch.from)} ~ ${lvpKDate(sch.to)}`;
    const title = isNotice ? '연차 유급휴가 사용 촉구서' : '연차 유급휴가 사용 시기 지정 통보서';
    const info = `
        <table class="lv-info">
            <tr><th>소 속</th><td>${lvpEsc(emp.department || '')}</td><th>직 위</th><td>${lvpEsc(emp.position || '')}</td></tr>
            <tr><th>성 명</th><td>${lvpEsc(emp.name)}</td><th>입사일</th><td>${emp.hireDate}</td></tr>
        </table>`;
    let body;
    if (isNotice) {
        const planDue = lvpAddDays(issue, 10);
        const recList = step === 'n1' && f.n1.rec !== false ? lvpParseDates(f.n1.recDates, Number(sch.to.slice(0, 4))) : [];
        body = `
            <table class="lv-num">
                <tr><th>대상 기간</th><th>${monthly ? '발생 월차' : '발생 연차'}</th><th>사용 일수</th><th>미사용 일수</th></tr>
                <tr><td>${periodText}</td><td>${formatDays(step === 'e1' ? days : row.granted)}일</td><td>${step === 'e1' ? '-' : formatDays(row.used) + '일'}</td><td><b>${formatDays(days)}일</b></td></tr>
            </table>
            <p class="lv-text">
                ${step === 'e1' ? '1차 촉구 이후 새로 발생한 연차 유급휴가' : `귀하의 ${monthly ? '입사 후 1년 미만 기간에 발생한 연차 유급휴가(월차)' : `${year}년도 연차 유급휴가`}`} 중 사용하지 않은 일수는 위와 같습니다.
                ${law}에 따라 미사용 휴가의 사용 시기를 정하여 <b>${lvpKDate(planDue)}까지</b>(이 촉구서를 받은 날부터 10일 이내) ${online ? '아래 [사용 계획서 작성하기]에서' : '아래 사용 계획서를 작성해'} 회사에 제출해 주시기 바랍니다.
            </p>
            <p class="lv-text">기한까지 제출하지 않거나 일부만 제출한 경우 회사가 남은 휴가의 사용 시기를 정하여 서면으로 통보하며, 그럼에도 사용하지 않은 휴가는 <b>${lvpKDate(lvpAddDays(sch.to, 1))}에 소멸되고 금전으로 보상하지 않습니다.</b>${online && recList.length ? ' 사용 계획서에는 회사 추천일이 미리 들어가 있으며, 원하는 날짜로 자유롭게 바꿔 제출할 수 있습니다.' : ''}</p>
            ${lvpBottom(issue, emp, online ? '' : '위 촉구서를 받았습니다.')}
            ${online ? '' : `<div class="lv-cut">✂ 절 취 선</div>
            <div class="lv-sub">연차 유급휴가 사용 계획서 <small>(직원 작성 · ${lvpKDate(planDue)}까지 제출)</small></div>
            ${recList.length ? `<div class="lv-rec-pick">아래 날짜는 회사 추천일로 미리 적어 두었습니다. 원하는 날짜로 자유롭게 고쳐 제출하세요.</div>` : ''}
            ${lvpListTable(recList, Math.min(16, Math.max(6, Math.ceil(days) + (Math.ceil(days) % 2))), '사용 예정일')}
            <div class="lv-sign2">제출일　　　　년　　월　　일　　　　제출자　<b>${lvpEsc(emp.name)}</b>　　　　　(서명)</div>`}`;
    } else {
        const list = lvpParseDates(f[step].dates, Number(sch.to.slice(0, 4)));
        const planList = step === 'n2' ? lvpParseDates(f.plan && f.plan.dates, Number(sch.to.slice(0, 4))) : [];
        const notified = Number((step === 'n2' ? f.n1 : f.e1)?.days ?? 0);
        const noticeDate = (step === 'n2' ? f.n1 : f.e1)?.date;
        body = `
            <table class="lv-num">
                <tr><th>대상 기간</th><th>촉구한 미사용 일수</th><th>직원 계획 일수</th><th>회사 지정 일수</th></tr>
                <tr><td>${periodText}</td><td>${formatDays(notified)}일</td><td>${formatDays(lvpDatesDays(planList))}일</td><td><b>${formatDays(lvpDatesDays(list))}일</b></td></tr>
            </table>
            <p class="lv-text">
                회사는 ${noticeDate ? lvpKDate(noticeDate) : '　　　　'}에 귀하에게 미사용 연차 유급휴가의 사용 시기를 정하여 통보하도록 촉구하였으나, 기한까지 ${planList.length ? '일부 휴가에 대해서만' : ''} 사용 시기를 통보받지 못하였습니다.
                이에 ${law}에 따라 남은 휴가의 사용 시기를 아래와 같이 지정하여 통보합니다.
            </p>
            ${lvpListTable(list, 6, '지정 사용일')}
            <p class="lv-text">지정된 날에 휴가를 사용하지 않고 출근하더라도, 사용하지 않은 휴가는 ${lvpKDate(lvpAddDays(sch.to, 1))}에 소멸되며 금전으로 보상하지 않습니다.</p>
            ${lvpBottom(issue, emp, online ? '' : '위 통보서를 받았습니다.')}`;
    }
    return `<div class="lv-page">
        <div class="lv-top"><img src="${new URL(COMPANY_LOGO, location.href).href}" alt="${COMPANY_NAME}" onerror="this.replaceWith(document.createTextNode('${COMPANY_NAME}'))"><span>${law}</span></div>
        <h1>${title}</h1>
        ${info}
        ${body}
    </div>`;
}

// items: [{date, half}] (+ 모자라면 빈 칸을 blank 개까지 채움) → 두 묶음씩 한 줄
function lvpListTable(items, blank, head) {
    const cells = items.map((x, i) => `<td>${i + 1}</td><td>${lvpDateLabel(x)}</td><td>${x.half ? '0.5' : '1'}일</td>`);
    for (let i = cells.length; i < blank; i++) cells.push(`<td>${i + 1}</td><td>　　월　　일 (　)</td><td>　일</td>`);
    if (cells.length % 2) cells.push('<td></td><td></td><td></td>');
    const rows = [];
    for (let i = 0; i < cells.length; i += 2) rows.push(`<tr>${cells[i]}${cells[i + 1]}</tr>`);
    const th = `<th style="width: 7%;">번호</th><th>${head}</th><th style="width: 9%;">일수</th>`;
    return `<table class="lv-plan"><tr>${th}${th}</tr>${rows.join('')}</table>`;
}

function lvpBottom(issue, emp, receiptText) {
    return `
        <div class="lv-issuer">
            <div>${lvpKDate(issue)}</div>
            <div class="lv-co">${COMPANY_NAME} 대표이사　　　　　(인)</div>
        </div>
        ${receiptText ? `<div class="lv-receipt">
            <div>${receiptText}</div>
            <div>년　　　월　　　일</div>
            <div>성명　<b>${lvpEsc(emp.name)}</b>　　　　(서명)</div>
        </div>` : ''}`;
}

function lvpPrint(pagesHtml) {
    const old = document.getElementById('lvp-print-frame');
    if (old) old.remove();
    const frame = document.createElement('iframe');
    frame.id = 'lvp-print-frame';
    frame.style.cssText = 'position: fixed; right: 0; bottom: 0; width: 0; height: 0; border: 0;';
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>연차 사용촉진</title><style>${LVP_PRINT_CSS}</style></head><body>${pagesHtml}</body></html>`);
    doc.close();
    Promise.all(Array.from(doc.images).map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = img.onerror = r; })))
        .then(() => printFrameAndReturnFocus(frame));
}


// -----------------------------------------------------------------
// 단계 준비: 전달한 날이 비어 있으면 오늘, 1차 추천일이 켜져 있고 비어 있으면 자동으로 채움
// -----------------------------------------------------------------
// 기록 창(한 사람): 칸을 채우고 바뀐 게 있으면 저장 → 채운 뒤의 폼 내용
function lvpPrepFormStep(step) {
    const { kind, row, year } = lvpCurrent;
    const dateEl = document.getElementById(`lvp-${step}-date`);
    let changed = false;
    if (dateEl && !dateEl.value) { dateEl.value = lvpToday(); changed = true; }
    const recBox = document.getElementById('lvp-n1-recdates');
    if (step === 'n1' && document.getElementById('lvp-n1-rec')?.checked && recBox && !recBox.value.trim()) {
        const picked = lvpRecommendFor(row, 'n1', dateEl.value, Number(document.getElementById('lvp-n1-days').value || 0));
        if (picked.length) { recBox.value = lvpRecText(picked); changed = true; }
    }
    const f = lvpReadForm();
    return { f, save: changed ? lvpSaveRecord(kind, row, year, f) : Promise.resolve() };
}

// 한꺼번에(여러 사람): 사람마다 1차 내용 준비 → [{ r, f, save }]
function lvpPrepBulkN1(kind, year, rows) {
    const today = lvpToday();
    return rows.map(r => {
        const rec = lvpRecords[lvpDocId(year, kind, r.emp)] || {};
        const n1 = { signed: false, ...(rec.n1 || {}) };
        let changed = false;
        if (!n1.date) { n1.date = today; changed = true; }
        if (n1.days == null) { n1.days = kind === 'monthly' ? r.n1Days : r.remain; changed = true; }
        if (n1.rec !== false && !n1.recDates) {
            const p = lvpRecommendFor(r, 'n1', n1.date, n1.days);
            if (p.length) { n1.rec = true; n1.recDates = lvpRecText(p); changed = true; }
        }
        const { updatedAt, ...rest } = rec;
        return { r, f: { n1 }, save: changed ? lvpSaveRecord(kind, r, year, { ...rest, n1 }) : Promise.resolve() };
    });
}

// 🖨 인쇄 (인쇄하면 전달한 날 오늘로 저장)
function printLeavePromoteOne(step) {
    if (!lvpCurrent) return;
    const f0 = lvpReadForm();
    if ((step === 'n2' || step === 'e2') && !f0[step].dates) {
        if (!confirm('회사가 정한 사용일이 비어 있어요. 날짜 칸을 비운 채로 인쇄할까요?')) return;
    }
    const { f, save } = lvpPrepFormStep(step);
    save.then(() => renderLeavePromote()).catch(lvpSaveFail);
    lvpPrint(lvpSheetHtml(step, lvpCurrent.row, lvpCurrent.year, f));
}

// -----------------------------------------------------------------
// 📨 직원 수신함으로 보내기 (leave_notices · 직원 화면이 로그인 없이 읽으므로 공개 규칙)
//    보낸 순간의 문서(html)를 그대로 남김 · 직원이 연 시각(readAt)·[확인했습니다] 시각(confirmedAt)이 수령 기록
//    1차는 직원이 수신함에서 사용 계획서를 내면 그 날짜로 연차 신청(대기)이 자동으로 만들어짐 (plan)
// -----------------------------------------------------------------
const LVN_COL = 'leave_notices';
let lvpNotices = {};   // id → 보낸 문서
const lvnId = (year, kind, step, emp) => `${year}_${kind}_${step}_${emp.name}_${emp.phoneLast4 || ''}`;
const lvpTsYmd = t => t && t.toDate ? toYmd(t.toDate()) : (typeof t === 'string' ? t : '');
const LVP_STEP_NAME = { n1: '1차 촉구서', n2: '2차 지정 통보서', e1: '추가분 촉구서', e2: '추가분 지정 통보서' };

function lvpNoticeData(step, row, year, f) {
    const sch = row.sch, y = Number(sch.to.slice(0, 4));
    const isNotice = step === 'n1' || step === 'e1';
    const issue = f[step].date || lvpToday();
    return {
        name: row.emp.name, phone: row.emp.phoneLast4 || '', department: row.emp.department || '', position: row.emp.position || '',
        year, kind: row.kind, step,
        title: `연차 유급휴가 ${isNotice ? '사용 촉구서' : '사용 시기 지정 통보서'}${step[0] === 'e' ? ' (추가분)' : ''}`,
        html: lvpSheetHtml(step, row, year, f, { online: true }),
        issueDate: issue, planDue: isNotice ? lvpAddDays(issue, 10) : '',
        periodFrom: sch.from, periodTo: sch.to,
        days: isNotice ? Number(f[step].days ?? 0) : lvpDatesDays(lvpParseDates(f[step].dates, y)),
        recDates: step === 'n1' && f.n1.rec !== false ? lvpParseDates(f.n1.recDates, y) : [],
        dates: isNotice ? [] : lvpParseDates(f[step].dates, y),
        sentAt: firebase.firestore.FieldValue.serverTimestamp(), readAt: null, confirmedAt: null, plan: null
    };
}

function lvpSendNotices(list) {
    return Promise.all(list.map(({ step, row, year, f }) => {
        const id = lvnId(year, row.kind, step, row.emp);
        const data = lvpNoticeData(step, row, year, f);
        return db.collection(LVN_COL).doc(id).set(data).then(() => { lvpNotices[id] = { ...data, sentAt: lvpToday() }; });
    }));
}

function sendLeavePromoteOne(step) {
    if (!lvpCurrent) return;
    const { kind, row, year, idx } = lvpCurrent;
    const f0 = lvpReadForm();
    if ((step === 'n2' || step === 'e2') && !f0[step].dates) { alert('회사가 정한 사용일을 먼저 적어 주세요. (✨ 자동 추천)'); return; }
    const old = lvpNotices[lvnId(year, kind, step, row.emp)];
    if (old && old.plan) { alert('직원이 이미 사용 계획서를 제출해서 다시 보낼 수 없어요.'); return; }
    if (!confirm(old ? `이미 보낸 ${LVP_STEP_NAME[step]}예요. 지금 내용으로 다시 보낼까요?\n(열람·확인 기록은 처음부터 다시 남아요)`
        : `${row.emp.name}님에게 ${LVP_STEP_NAME[step]}를 보낼까요?\n직원이 로그인하면 알림이 뜨고 📬 수신함에서 볼 수 있어요.`)) return;
    const { f, save } = lvpPrepFormStep(step);
    save.then(() => lvpSendNotices([{ step, row, year, f }])).then(() => {
        lvpFlash(`${row.emp.name}님에게 ${LVP_STEP_NAME[step]}를 보냈어요`);
        renderLeavePromote();
        openLeavePromote(kind, idx);
    }).catch(lvpSaveFail);
}

// 기록 창 아래쪽에 잠깐 뜨는 안내
function lvpFlash(msg) {
    let el = document.getElementById('lvp-flash');
    if (!el) { el = document.createElement('div'); el.id = 'lvp-flash'; el.className = 'lvp-flash'; document.body.appendChild(el); }
    el.textContent = '✅ ' + msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 3000);
}

// 보낸 문서 기록 한 줄: 📨 보냄 · 👀 열람 · ✅ 확인 · 📝 계획 제출
function lvpOnlineLine(n) {
    if (!n) return '';
    const parts = [`📨 ${lvpMD(n.issueDate)} 보냄`];
    parts.push(n.readAt ? `👀 ${lvpMD(lvpTsYmd(n.readAt))} 열람` : '<span class="wait">👀 아직 안 읽음</span>');
    if (n.readAt) parts.push(n.confirmedAt ? `✅ ${lvpMD(lvpTsYmd(n.confirmedAt))} 확인` : '<span class="wait">✅ 확인 전</span>');
    if (n.plan) parts.push(`📝 ${lvpMD(lvpTsYmd(n.plan.submittedAt))} 계획 제출 · 연차 신청 ${(n.plan.requestIds || []).length}건 자동 생성`);
    if (n.applied) parts.push(`📝 지정일로 연차 신청 ${(n.applied.requestIds || []).length}건 생성`);
    return `<div class="lvp-online">${parts.join('　·　')}</div>`;
}

// -----------------------------------------------------------------
// 1차 촉구서 한꺼번에: 명단에서 골라 📨 보내기 또는 🖨 인쇄
// -----------------------------------------------------------------
function printLeavePromoteBulk(kind, step) {
    const year = Number(document.getElementById('leave-year-select').value);
    const rows = lvpRows[kind].filter(r => r.remain > 0);
    if (!rows.length) { alert('남은 일수가 있는 직원이 없어요.'); return; }
    let modal = document.getElementById('lvp-bulk-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'lvp-bulk-modal';
        modal.className = 'pay-modal-bg';
        modal.onclick = e => { if (e.target === modal) modal.style.display = 'none'; };
        document.body.appendChild(modal);
    }
    modal.innerHTML = `<div class="pay-modal">
        <div class="mh"><b>📄 1차 촉구서 한꺼번에</b><button class="pay-btn ghost" onclick="document.getElementById('lvp-bulk-modal').style.display='none'">✕</button></div>
        <div class="pay-note">직원을 고르세요. <b>아직 보내지 않은 사람</b>이 미리 선택돼 있어요.<br>
            <b>📨 보내기</b>: 직원이 로그인하면 알림이 뜨고 수신함에서 촉구서를 보고, 사용 계획서를 바로 제출해요 (회사 추천일이 미리 들어감).<br>
            보내거나 인쇄하면 전달한 날이 오늘로 저장됩니다.</div>
        <label class="lvp-bulk-all"><input type="checkbox" id="lvp-bulk-all" onchange="document.querySelectorAll('.lvp-bulk-chk').forEach(c => c.checked = this.checked); lvpBulkCount()"> 전체 선택</label>
        <div class="lvp-bulk-list">${rows.map((r, i) => {
            const n1 = (lvpRecords[lvpDocId(year, kind, r.emp)] || {}).n1 || {};
            const sent = lvpNotices[lvnId(year, kind, 'n1', r.emp)];
            const st = sent ? (sent.plan ? '📝 계획 제출함' : sent.confirmedAt ? '✅ 확인함' : sent.readAt ? '👀 열람함' : '📨 보냄') : n1.date ? `🖨 ${lvpMD(n1.date)} 인쇄 전달 (수신함엔 없음)` : '아직 안 보냄';
            return `<label class="lvp-bulk-item ${sent || n1.date ? 'sent' : ''}">
                <input type="checkbox" class="lvp-bulk-chk" value="${i}" ${sent || n1.date ? '' : 'checked'} onchange="lvpBulkCount()">
                <span class="nm"><b>${lvpEsc(r.emp.name)}</b> <small>${lvpEsc([r.emp.department, r.emp.position].filter(Boolean).join(' · '))}</small></span>
                <span class="rm">남은 ${formatDays(r.remain)}일</span>
                <span class="st">${st}</span>
            </label>`;
        }).join('')}</div>
        <div class="pay-modal-foot">
            <span id="lvp-bulk-cnt" class="sub" style="margin-right: auto; align-self: center;"></span>
            <button class="pay-btn" onclick="document.getElementById('lvp-bulk-modal').style.display='none'">닫기</button>
            <button id="lvp-bulk-print" class="pay-btn" onclick="lvpBulkGo('${kind}', 'print')">🖨 인쇄</button>
            <button id="lvp-bulk-go" class="pay-btn blue" onclick="lvpBulkGo('${kind}', 'send')">📨 보내기</button>
        </div>
    </div>`;
    modal._rows = rows;
    modal.style.display = 'flex';
    lvpBulkCount();
}

function lvpBulkCount() {
    const all = document.querySelectorAll('.lvp-bulk-chk'), on = document.querySelectorAll('.lvp-bulk-chk:checked');
    document.getElementById('lvp-bulk-cnt').textContent = on.length ? `${on.length}명 선택` : '직원을 고르세요';
    document.getElementById('lvp-bulk-go').disabled = !on.length;
    document.getElementById('lvp-bulk-print').disabled = !on.length;
    document.getElementById('lvp-bulk-all').checked = all.length > 0 && on.length === all.length;
}

function lvpBulkGo(kind, mode) {
    const modal = document.getElementById('lvp-bulk-modal');
    const year = Number(document.getElementById('leave-year-select').value);
    let picked = Array.from(document.querySelectorAll('.lvp-bulk-chk:checked')).map(c => modal._rows[Number(c.value)]);
    if (!picked.length) return;
    if (mode === 'send') {
        const locked = picked.filter(r => lvpNotices[lvnId(year, kind, 'n1', r.emp)]?.plan);
        if (locked.length) alert(`이미 계획서를 낸 사람은 빼고 보내요: ${locked.map(r => r.emp.name).join(', ')}`);
        picked = picked.filter(r => !locked.includes(r));
        if (!picked.length) return;
        const again = picked.filter(r => lvpNotices[lvnId(year, kind, 'n1', r.emp)]).length;
        if (!confirm(`${picked.length}명에게 1차 촉구서를 보낼까요?${again ? `\n(그중 ${again}명은 이미 보낸 적이 있어 다시 보내요)` : ''}`)) return;
    }
    const list = lvpPrepBulkN1(kind, year, picked);
    modal.style.display = 'none';
    if (mode === 'print') {
        lvpPrint(list.map(({ r, f }) => lvpSheetHtml('n1', r, year, f)).join(''));
        Promise.all(list.map(x => x.save)).then(() => renderLeavePromote()).catch(lvpSaveFail);
        return;
    }
    Promise.all(list.map(x => x.save))
        .then(() => lvpSendNotices(list.map(({ r, f }) => ({ step: 'n1', row: r, year, f }))))
        .then(() => { lvpFlash(`${list.length}명에게 1차 촉구서를 보냈어요`); renderLeavePromote(); })
        .catch(lvpSaveFail);
}
