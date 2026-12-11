// 📝 연장근로 신청 - 시간 고르기 · 표 줄 추가/삭제 · 시간 계산 · 제출 (ot-emp-form.js)

// ==========================================
// 5. 셀렉트 박스 및 동적 시간 계산 로직
// ==========================================

// 1. 중복 날짜 체크 함수 (함수 밖으로 빼내기)
function checkDuplicateDate(currentInput) {
    const currentDate = currentInput.value;
    if (!currentDate) return false;

    const allDateInputs = document.querySelectorAll('#ot-tbody .work-date');
    let duplicateCount = 0;

    allDateInputs.forEach(input => {
        if (input.value === currentDate) {
            duplicateCount++;
        }
    });

    if (duplicateCount > 1) {
        currentInput.value = ""; // 중복된 경우 값 초기화
        handleDateChange(currentInput); // 초기화에 따른 상태 동기화
        return true;
    }
    return false;
}

function buildCustomOptions(type, mode, weekdayStartVal) {
    let baseTime = (type === 'weekend') ? "09:00" : "18:00";
    if (type === 'weekday' && mode === 'start') return ["18:30", "19:00", "19:30"];
    if (type === 'weekday' && mode === 'end') {
        if (weekdayStartVal === "18:30") baseTime = "19:00";
        else if (weekdayStartVal === "19:00") baseTime = "19:30";
        else if (weekdayStartVal === "19:30") baseTime = "20:00";
        else baseTime = "19:00";
    }
    let [baseH, baseM] = baseTime.split(':').map(Number);
    let baseTotalMin = baseH * 60 + baseM;
    let arr = [baseTime];
    for (let i = 1; i < 48; i++) {
        let currentTotalMin = (baseTotalMin + i * 30) % (24 * 60);
        let h = Math.floor(currentTotalMin / 60);
        let m = currentTotalMin % 60;
        let t = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        arr.push(t);
        if (type === 'weekday' && mode === 'end' && t === '08:30') break;
    }
    return arr;
}

function makeSmartSelect(row, mode, type, startVal) {
    const container = row.querySelector(`.${mode}-time-container`);
    if (type === 'weekday' && mode === 'end' && !startVal) startVal = row.querySelector('.start-time-container').dataset.value || "08:30";
    
    const timeList = buildCustomOptions(type, mode, startVal);
    
    let currentVal = container.dataset.value || "";
    let initialText = currentVal && timeList.includes(currentVal) ? currentVal : "선택";

    let html = `<div class="custom-select-wrapper"><div class="selected-value" onclick="toggleDropdown(this)">${initialText}</div><div class="select-options-box"><div onclick="selectCustomValue(this, '')">선택</div>`;
    timeList.forEach(t => { html += `<div onclick="selectCustomValue(this, '${t}')">${t}</div>`; });
    html += `</div></div>`;
    container.innerHTML = html;
}

function selectCustomValue(el, val) {
    const wrapper = el.closest('.custom-select-wrapper');
    const displayDiv = wrapper.querySelector('.selected-value');
    const container = wrapper.parentElement;
    displayDiv.innerText = val ? val : "선택";
    container.dataset.value = val;
    wrapper.querySelector('.select-options-box').style.display = 'none';
    const row = container.closest('tr');
    if (row && row.dataset.workType === 'weekday' && container.classList.contains('start-time-container')) {
        makeSmartSelect(row, 'end', 'weekday', val);
    }
    calculateRowHours(container);
}

function toggleDropdown(el) {
    document.querySelectorAll('.select-options-box').forEach(box => { if(box !== el.nextElementSibling) box.style.display = 'none'; });
    const target = el.nextElementSibling;
    target.style.display = (target.style.display === 'block') ? 'none' : 'block';
}

function handleDateChange(dateInput) {
    syncDayPicker(dateInput);

    // 🛑 [핵심 수정] 함수가 시작하자마자 중복 날짜부터 체크합니다!
    if (checkDuplicateDate(dateInput)) {
        return;
    }

    const row = dateInput.closest('tr');
    const typeTextSpan = row.querySelector('.type-text');
    
    const startContainer = row.querySelector('.start-time-container');
    const endContainer = row.querySelector('.end-time-container');

    // 1. 날짜를 지웠을 때: 완전 초기화 (빈칸)
    if(!dateInput.value) { 
        typeTextSpan.innerText = "-"; 
        typeTextSpan.className = "type-text";
        row.dataset.workType = "";
        if (startContainer) startContainer.dataset.value = "";
        if (endContainer) endContainer.dataset.value = "";
        makeSmartSelect(row, 'start', 'weekday');
        makeSmartSelect(row, 'end', 'weekday');
        calculateRowHours(dateInput);
        return; 
    }
    
    const selectedDateStr = dateInput.value; 
    const dayOfWeek = new Date(selectedDateStr).getDay(); 
    
    // 2. 날짜를 선택했을 때 평일/주말 판별 및 시작 시간 자동 지정!
    if (dayOfWeek === 0 || dayOfWeek === 6 || holidays.includes(selectedDateStr)) {
        typeTextSpan.innerText = "주말/공휴일"; 
        typeTextSpan.className = "type-text type-weekend"; 
        row.dataset.workType = 'weekend';
        if (startContainer) startContainer.dataset.value = "09:00"; // 주말은 09:00
    } else {
        typeTextSpan.innerText = "평일 야근"; 
        typeTextSpan.className = "type-text type-weekday"; 
        row.dataset.workType = 'weekday';
        if (startContainer) startContainer.dataset.value = "18:30"; // 평일은 18:30
    }
    
    if (endContainer) endContainer.dataset.value = "";

    makeSmartSelect(row, 'start', row.dataset.workType);
    makeSmartSelect(row, 'end', row.dataset.workType);
    calculateRowHours(dateInput);
}

// ==========================================
// 6. 테이블 행 제어 및 계산 로직
// ==========================================
function resetFormRows() {
    document.getElementById('ot-tbody').innerHTML = "";
    for(let i=0; i<10; i++) { addRow(); }
    const masterCheck = document.getElementById('master-check');
    if (masterCheck) masterCheck.checked = false;    
    currentTempDocId = null;
    setOtMonth(getDefaultOtMonth());
    calculateTotalHours();
}

function clearFormWithConfirm() {
    if (confirm("작성 중인 내역이 초기화됩니다. 계속하시겠습니까?")) {
        const titleInput = document.getElementById('ot-title');
        if (titleInput) {
            titleInput.value = "";
        }
        resetFormRows();
    }
}

function addRow() {
    const tr = document.createElement('tr');
    tr.dataset.workType = 'weekday';     
    tr.innerHTML = `
        <td><input type="checkbox" class="row-check" style="margin:0; width:auto;"></td>
        <td>${dateCellHtml('')}</td>
        <td><span class="type-text">-</span></td>
        <td><div class="start-time-container" data-value=""></div></td>
        <td><div class="end-time-container" data-value=""></div></td>
        <td><input type="text" class="work-reason" placeholder="업무 입력" style="width:95%;"></td>
        <td><span class="row-calculated-hours">0</span><span class="unit-text">시간</span></td>
    `;    
    makeSmartSelect(tr, 'start', 'weekday');
    makeSmartSelect(tr, 'end', 'weekday');
    document.getElementById('ot-tbody').appendChild(tr);
}

function toggleAllCheckboxes(master) {
    const checkboxes = document.querySelectorAll('#ot-tbody .row-check');
    checkboxes.forEach(cb => { cb.checked = master.checked; });
}

function deleteCheckedRows() {
    const checkedBoxes = document.querySelectorAll('#ot-tbody .row-check:checked');
    if (checkedBoxes.length === 0) {
        alert("삭제할 행을 선택해주세요.");
        return;
    }    
    const isConfirmed = (checkedBoxes.length >= 2) 
        ? confirm(`선택한 ${checkedBoxes.length}개의 행을 삭제하시겠습니까?`) 
        : true;        
    if (isConfirmed) {
        checkedBoxes.forEach(cb => { cb.closest('tr').remove(); });
        const masterCheck = document.getElementById('master-check');
        if (masterCheck) masterCheck.checked = false;
        calculateTotalHours();
    }
}

function calculateRowHours(el) {
    const row = el.closest('tr');
    const type = row.dataset.workType; 
    const startVal = row.querySelector('.start-time-container').dataset.value || "";
    const endVal = row.querySelector('.end-time-container').dataset.value || "";
    const resSpan = row.querySelector('.row-calculated-hours');
    if (!startVal || !endVal) { resSpan.innerText = "0"; calculateTotalHours(); return; }
    let [sh, sm] = startVal.split(':').map(Number);
    let [eh, em] = endVal.split(':').map(Number);
    let sMin = sh * 60 + sm;
    let eMin = eh * 60 + em;
    if (eMin < sMin) eMin += 24 * 60; 
    let diff = eMin - sMin;
    if (type === 'weekend') {
        if (sMin <= 720 && eMin >= 780) diff -= 60;
        if (sMin < 1080 && eMin > 1080) diff -= 30;
    }
    resSpan.innerText = Math.max(0, diff / 60).toFixed(1);
    calculateTotalHours();
}

function calculateTotalHours() {
    let total = 0;
    document.querySelectorAll('.row-calculated-hours').forEach(s => total += parseFloat(s.innerText) || 0);

    // 고정OT 구분별 사용 시간 집계 (관리자 수당 계산과 같은 splitWorkLog 사용)
    const used = { overtime: 0, holiday: 0, night: 0 };
    document.querySelectorAll('#ot-tbody tr').forEach(row => {
        const dateEl = row.querySelector('.work-date');
        const startEl = row.querySelector('.start-time-container');
        const endEl = row.querySelector('.end-time-container');
        if (!dateEl || !startEl || !endEl) return;
        splitWorkLog({
            date: dateEl.value,
            type: row.dataset.workType,
            start: startEl.dataset.value,
            end: endEl.dataset.value
        }).forEach(({ bucket, hours }) => { if (hours > 0) used[bucket] += hours; });
    });
    const labels = { overtime: '연장', holiday: '휴일', night: '야간' };
    const overKeys = Object.keys(myFixOtLimits).filter(k => used[k] > myFixOtLimits[k]);

    const totalDisplay = document.getElementById('total-hours');
    const badge = document.getElementById('ot-status');
    const breakdown = document.getElementById('ot-breakdown');

    if(totalDisplay) totalDisplay.innerText = total.toFixed(1) + " 시간";

    // 구분별 사용/한도 표시 (초과한 항목은 빨간색)
    if(breakdown) {
        breakdown.innerHTML = Object.keys(myFixOtLimits).map(k => {
            const color = overKeys.includes(k) ? 'var(--danger-color)' : '#888';
            return `<span style="color: ${color};">${labels[k]} ${used[k].toFixed(1)}/${Math.floor(myFixOtLimits[k] * 2) / 2}</span>`; // 근무는 0.5시간 단위라 한도도 0.5 단위로 내림 표시
        }).join(' · ');
    }

    if(badge) {
        if (overKeys.length > 0) {
            badge.innerText = `★초과수당 지급대상 (${overKeys.map(k => labels[k]).join('·')} 초과)`;
            badge.className = "status-badge over-ot"; 
        } else { 
            badge.innerText = "고정OT 범위 내"; 
            badge.className = "status-badge under-ot";
        }
    }
    saveDraft();
    return total;
}

// ==========================================
// 7. 데이터 최종 제출 로직 (Submit)
// ==========================================
function submitForm(event) {
    event.preventDefault();

    const rows = document.querySelectorAll('#ot-tbody tr');
    let logs = [];
    let isValid = true; 
    let hasData = false;

    for (let row of rows) {
        const dateInput = row.querySelector('.work-date');
        const reasonInput = row.querySelector('.work-reason');
        
        if (!dateInput || !reasonInput) continue;

        const date = dateInput.value;
        const startVal = row.querySelector('.start-time-container').dataset.value;
        const endVal = row.querySelector('.end-time-container').dataset.value;
        const reason = reasonInput.value.trim();

        if (date || startVal || endVal) {
            hasData = true;
            // 빈 항목이 하나라도 있으면 검증 실패 처리 후 즉시 중단하고 빠져나옴 (알림은 딱 1번만!)
            if (!date || !startVal || !endVal || !reason) {
                isValid = false;
                break; 
            }
            logs.push({ 
                date, 
                type: row.dataset.workType, 
                start: startVal, 
                end: endVal, 
                hours: parseFloat(row.querySelector('.row-calculated-hours').innerText), 
                reason: reason 
            });
        }
    }

    if (!isValid) {
        alert("입력하신 행의 날짜, 시간, 업무 상세내역을 모두 기입해주세요.");
        return;
    }
    if (!hasData) { alert("제출할 데이터가 없습니다."); return; }

    const titleInput = document.getElementById('ot-title');
    if (!titleInput.value.trim()) {
        alert("신청 제목을 입력해주세요.");
        titleInput.focus();
        return;
    }

    if (!confirm("제출하시겠습니까?")) return;
    const finalStatus = originDocIdForRewrite ? "재전송" : "대기";
    const otData = {
        title: titleInput.value.trim(),
        employeeName: currentUser.name,
        employeePhone: currentUser.phone,
        submittedAt: firebase.firestore.FieldValue.serverTimestamp(),
        totalHours: calculateTotalHours(),
        status: finalStatus,
        detailLogs: logs
    };
    // 1. 신규 또는 재전송 문서 추가
    db.collection("overtime_requests").add(otData)
        .then(() => {
            let promises = [];
            
            // 2. 반송 문서를 다시 쓴 거라면 기존 결재 문서 삭제
            if (originDocIdForRewrite) {
                promises.push(db.collection("overtime_requests").doc(originDocIdForRewrite).delete());
            }
            
            // 3. 임시저장함에서 불러와서 최종 제출한 거라면 기존 임시저장 삭제!
            if (currentTempDocId) {
                promises.push(db.collection("temp_requests").doc(currentTempDocId).delete());
            }
            
            return Promise.all(promises);
        })
        .then(() => {
            alert("성공적으로 제출되었습니다.");
            titleInput.value = "";
            originDocIdForRewrite = null;
            currentTempDocId = null;            
            resetFormRows();
        })
        .catch((err) => {
            console.error("제출 중 오류 발생:", err);
            alert("제출에 실패했습니다.");
        });
}
