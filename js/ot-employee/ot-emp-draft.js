// 📝 연장근로 신청 - 임시저장 · 작성 중 자동 저장 (ot-emp-draft.js)

// ==========================================
// 4. 임시저장 데이터 제어 로직
// ==========================================
function viewTempRequests() {
    const modal = document.getElementById('history-modal');
    const tbody = document.getElementById('history-tbody');
    const paginationContainer = document.getElementById('pagination-container');
    const detailArea = document.getElementById('detail-view-area');     
    // 👇 [여기가 핵심 추가!] 진짜 확인증이 들어있는 컨테이너를 찾습니다
    const detailContainer = document.getElementById('detail-view-container');     
    const actionBtnContainer = document.getElementById('modal-action-buttons');
    
    if (!modal) return;
    
    // 👇 [확인증 침범 방지] 상세보기 영역을 완전히 비우고 숨김
    if (detailArea) {
        detailArea.innerHTML = ""; 
        detailArea.style.cssText = "display: none !important;";
    }
    if (detailContainer) {
        detailContainer.style.display = "none"; // 👈 진짜 확인증 숨김 처리!
    }
    if (actionBtnContainer) actionBtnContainer.innerHTML = "";
    
    // 모달 노출 및 나머지 로직 진행
    modal.style.display = 'block';

    const modalTitle = modal.querySelector('h3');
    if (modalTitle) modalTitle.innerText = "나의 임시저장 내역";

    // 테이블 헤더를 임시저장용으로 강제 고정
    const thead = modal.querySelector('#history-table thead') || modal.querySelector('thead');
    if (thead) {
        thead.innerHTML = `
            <tr style="background:#f1f3f5;">
                <th style="width: 8%; padding: 10px; text-align: center;">
                    <input type="checkbox" id="modal-master-check" style="cursor:pointer;">
                </th>
                <th style="width: 54%; padding: 10px; text-align: center;">제목</th>
                <th style="width: 20%; padding: 10px; text-align: center;">신청일/작성일</th>
                <th style="width: 18%; padding: 10px; text-align: center;">총 시간</th>
            </tr>
        `;
    }

    if (tbody) tbody.innerHTML = `<tr><td colspan="4" style="padding:15px; text-align:center; color:#888;">불러오는 중...</td></tr>`;
    
    const modalMaster = document.getElementById('modal-master-check');
    if (modalMaster) modalMaster.checked = false;

    if (!currentUser || !currentUser.name) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="4" style="padding:15px; text-align:center; color:#888;">사용자 정보를 찾을 수 없습니다.</td></tr>`;
        return;
    }

    // [최적화] 전체 데이터가 아닌 본인 이름 기준 데이터만 쿼리
    db.collection("temp_requests")
        .where("employeeName", "==", currentUser.name)
        .get()
        .then((snapshot) => {
            const myTempDocs = [];
            snapshot.forEach(doc => {
                myTempDocs.push({ id: doc.id, data: doc.data() });
            });

            myTempDocs.sort((a, b) => {
                const timeA = a.data.savedAt && typeof a.data.savedAt.toDate === 'function' ? a.data.savedAt.toDate().getTime() : 0;
                const timeB = b.data.savedAt && typeof b.data.savedAt.toDate === 'function' ? b.data.savedAt.toDate().getTime() : 0;
                return timeB - timeA;
            });

            if (tbody) tbody.innerHTML = "";

            if (myTempDocs.length === 0) {
                if (tbody) tbody.innerHTML = `<tr><td colspan="4" style="padding:15px; text-align:center; color:#888;">임시저장된 내역이 없습니다.</td></tr>`;
                
                // 데이터가 없을 때도 버튼 렌더링 영역 정리
                if (paginationContainer) paginationContainer.innerHTML = "";
                return;
            }

            myTempDocs.forEach((item) => {
                const data = item.data;
                const savedDate = data.savedAt && typeof data.savedAt.toDate === 'function' ? data.savedAt.toDate().toLocaleDateString() : "-";
                const tr = document.createElement('tr');              
                
                tr.innerHTML = `
                    <td style="padding: 10px; text-align: center; vertical-align: middle;">
                        <input type="checkbox" class="temp-row-check" data-doc-id="${item.id}" style="margin: 0; width: auto; cursor: pointer;">
                    </td>
                    <td style="padding: 10px; font-weight: bold; color: #222; text-align: center; vertical-align: middle;">${data.title || '임시 저장된 연장근로일지'}</td>
                    <td style="padding: 10px; text-align: center; vertical-align: middle;">${savedDate}</td>
                    <td style="padding: 10px; text-align: center; vertical-align: middle;">${data.totalHours || 0} 시간</td>
                `;              

                tr.style.cursor = 'pointer'; 
                tr.onclick = (e) => { 
                    if(e.target.type !== 'checkbox') { 
                        const ck = tr.querySelector('.temp-row-check'); 
                        if(ck) ck.click(); 
                    } 
                };
                if (tbody) tbody.appendChild(tr);
            });

            if (modalMaster) {
                modalMaster.onchange = function() {
                    const checkboxes = tbody.querySelectorAll('.temp-row-check');
                    checkboxes.forEach(cb => {
                        cb.checked = modalMaster.checked;
                    });
                };
            }
            
            // 👇 [버튼 정렬 수정] 페이징 영역은 비우고 숨김
            if (paginationContainer) {
                paginationContainer.innerHTML = "";
                paginationContainer.style.display = "none";
            }

            // 👇 [버튼 정렬 수정] 전용 액션 버튼 영역을 사용하여 완벽한 중앙 정렬
            if (actionBtnContainer) {
                actionBtnContainer.style.cssText = "display: flex !important; flex-direction: row !important; justify-content: center !important; align-items: center !important; gap: 10px !important; width: 100% !important; margin: 20px 0 10px 0 !important;";

                const tempBtnStyle = "width: auto !important; min-width: 70px; height: 36px; padding: 0 16px; border: none; border-radius: 4px; font-size: 13px; font-weight: bold; cursor: pointer; display: inline-flex !important; align-items: center; justify-content: center; white-space: nowrap !important;";

                actionBtnContainer.innerHTML = `
                    <button type="button" onclick="loadCheckedTempRequest()" style="${tempBtnStyle} background-color: var(--primary-color, #007bff); color: #fff;">불러오기</button>
                    <button type="button" onclick="deleteCheckedTempRequests()" style="${tempBtnStyle} background-color: var(--danger-color, #dc3545); color: #fff;">선택 삭제</button>
                `;
            }
        })
        .catch(err => {
            console.error("임시저장 내역 조회 실패:", err);
            if (tbody) tbody.innerHTML = `<tr><td colspan="4" style="padding:15px; text-align:center; color:#d9534f;">조회 중 오류가 발생했습니다.</td></tr>`;
        });

        // ESC 키를 누르면 임시저장 모달이 닫히도록 이벤트 추가
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                const modal = document.getElementById('history-modal');
                if (modal) modal.style.display = 'none';
            }
        });
}

function loadCheckedTempRequest() {
    const checkedBox = document.querySelector('#history-tbody .temp-row-check:checked');
    if (!checkedBox) {
        alert("불러올 임시저장 내역을 선택해주세요.");
        return;
    }
    
    const docId = checkedBox.dataset.docId;
    const modal = document.getElementById('history-modal');
    
    db.collection("temp_requests").doc(docId).get()
        .then((doc) => {
            if (doc.exists) {
                currentTempDocId = doc.id; 
                loadTempRequest(doc.data());
                modal.style.display = 'none'; 
            } else {
                alert("해당 데이터를 찾을 수 없습니다.");
            }
        })
        .catch(err => {
            console.error("데이터 불러오기 실패:", err);
            alert("불러오기 중 오류가 발생했습니다.");
        });
}

function deleteCheckedTempRequests() {
    const checkedBoxes = document.querySelectorAll('#history-tbody .temp-row-check:checked');
    if (checkedBoxes.length === 0) {
        alert("삭제할 내역을 선택해주세요.");
        return;
    }
    if (!confirm("삭제하시겠습니까?")) return;    
    
    let deletePromises = [];
    checkedBoxes.forEach(cb => {
        const docId = cb.dataset.docId;
        const promise = db.collection("temp_requests").doc(docId).delete();
        deletePromises.push(promise);
        
        if (currentTempDocId === docId) {
            currentTempDocId = null;
        }
    });
    
    Promise.all(deletePromises)
        .then(() => {            
            viewTempRequests(); 
        })
        .catch(err => {
            console.error("오류 발생:", err);
            alert("삭제 중 오류가 발생했습니다.");
        });
}

function loadTempRequest(tempData) {
    if(document.getElementById('ot-title') && tempData.title) {
        document.getElementById('ot-title').value = tempData.title;
    }
    // 불러온 내역의 가장 늦은 날짜 기준으로 작성 월 맞춤 (앞선 날짜는 지난달 예외 줄로 표시됨)
    const lastDate = (tempData.detailLogs || []).map(log => log.date).filter(Boolean).sort().pop();
    if (lastDate) setOtMonth(lastDate.slice(0, 7));

    const tbody = document.getElementById('ot-tbody');
    tbody.innerHTML = "";
    
    tempData.detailLogs.forEach(log => {
        const tr = document.createElement('tr');
        tr.dataset.workType = log.type || 'weekday';
        
        tr.innerHTML = `
            <td><input type="checkbox" class="row-check" style="margin:0; width:auto;"></td>
            <td>${dateCellHtml(log.date)}</td>
            <td><span class="type-text ${log.type === 'weekend' ? 'type-weekend' : 'type-weekday'}">${log.type === 'weekday' ? '평일 야근' : '주말/공휴일'}</span></td>
            <td><div class="start-time-container" data-value="${log.start}"></div></td>
            <td><div class="end-time-container" data-value="${log.end}"></div></td>
            <td><input type="text" class="work-reason" placeholder="업무 입력" value="${log.reason}" style="width:95%;"></td>
            <td><span class="row-calculated-hours">${log.hours}</span><span class="unit-text">시간</span></td>
        `;        
        tbody.appendChild(tr);
        makeSmartSelect(tr, 'start', tr.dataset.workType, log.start);
        makeSmartSelect(tr, 'end', tr.dataset.workType, log.end);
    });
    const currentRows = tbody.querySelectorAll('tr').length;
    if(currentRows < 10) {
        for(let i=0; i < (10 - currentRows); i++) { addRow(); }
    }    
    calculateTotalHours();
}

function saveTemporary(event) {
    if (event) event.preventDefault();

    const rows = document.querySelectorAll('#ot-tbody tr');
    let logs = [];
    let hasAnyData = false;

    rows.forEach(row => {
        const dateInput = row.querySelector('.work-date');
        const reasonInput = row.querySelector('.work-reason');
        
        if (!dateInput || !reasonInput) return;

        const date = dateInput.value;
        const startVal = row.querySelector('.start-time-container').dataset.value || "";
        const endVal = row.querySelector('.end-time-container').dataset.value || "";
        const reason = reasonInput.value.trim();

        if (date || startVal || endVal || reason) {
            hasAnyData = true;
            logs.push({
                date: date || "",
                type: row.dataset.workType || "weekday",
                start: startVal,
                end: endVal,
                hours: parseFloat(row.querySelector('.row-calculated-hours').innerText) || 0,
                reason: reason
            });
        }
    });

    const titleInput = document.getElementById('ot-title');
    const titleVal = titleInput ? titleInput.value.trim() : "";

    // 자동으로 채워진 제목만 있는 경우도 빈 내용으로 봄
    if (!hasAnyData && (!titleVal || /^\d{1,2}월 연장근로일지 제출$/.test(titleVal))) {
        alert("내용이 없습니다. 내용을 입력해 주세요.");
        return;
    }

    const now = new Date();
    const timestampStr = now.getFullYear() + 
                         String(now.getMonth() + 1).padStart(2, '0') + 
                         String(now.getDate()).padStart(2, '0') + "_" + 
                         String(now.getHours()).padStart(2, '0') + 
                         String(now.getMinutes()).padStart(2, '0') + 
                         String(now.getSeconds()).padStart(2, '0');
    
    const docId = `${currentUser.name}_${currentUser.phone}_temp_${timestampStr}`;

    db.collection("temp_requests").doc(docId).set({
        title: titleVal || "임시 저장된 연장근로일지",
        employeeName: currentUser.name,
        employeePhone: currentUser.phone,
        savedAt: firebase.firestore.FieldValue.serverTimestamp(),
        totalHours: calculateTotalHours(),
        detailLogs: logs
    })
    .then(() => {
        alert("임시저장 되었습니다.");
        resetFormRows();
    })
    .catch((error) => {
        console.error("임시저장 실패:", error);
        alert("임시저장 중 오류가 발생했습니다.");
    });
}

// ==========================================
// 4-1. 작성 중 내역 자동 저장 (뒤로가기·새로고침·창 닫힘 대비, 이 브라우저에만 보관)
// ==========================================
let draftReady = false; // 복원 여부를 묻기 전에는 저장하지 않음 (초기 빈 화면이 기존 내역을 덮어쓰지 않도록)

function getDraftKey() {
    return `ot-draft:${currentUser.name}_${currentUser.phone}`;
}

function saveDraft() {
    if (!draftReady || !currentUser || !currentUser.name) return;
    const logs = [];
    document.querySelectorAll('#ot-tbody tr').forEach(row => {
        const dateInput = row.querySelector('.work-date');
        const reasonInput = row.querySelector('.work-reason');
        if (!dateInput || !reasonInput) return;
        const start = row.querySelector('.start-time-container').dataset.value || "";
        const end = row.querySelector('.end-time-container').dataset.value || "";
        if (!dateInput.value && !start && !end && !reasonInput.value.trim()) return;
        logs.push({
            date: dateInput.value,
            type: row.dataset.workType || "weekday",
            start: start,
            end: end,
            hours: parseFloat(row.querySelector('.row-calculated-hours').innerText) || 0,
            reason: reasonInput.value
        });
    });

    try {
        if (logs.length === 0) {
            localStorage.removeItem(getDraftKey());
            return;
        }
        const titleInput = document.getElementById('ot-title');
        localStorage.setItem(getDraftKey(), JSON.stringify({
            title: titleInput ? titleInput.value : "",
            detailLogs: logs,
            originDocIdForRewrite: originDocIdForRewrite,
            currentTempDocId: currentTempDocId,
            savedAt: Date.now()
        }));
    } catch (e) {
        console.warn("자동 저장 실패:", e);
    }
}

function restoreDraft() {
    let draft = null;
    try {
        draft = JSON.parse(localStorage.getItem(getDraftKey()));
    } catch (e) {
        draft = null;
    }

    if (draft && Array.isArray(draft.detailLogs) && draft.detailLogs.length > 0) {
        const savedTime = new Date(draft.savedAt).toLocaleString();
        if (confirm(`작성 중이던 내역이 있습니다. (${savedTime} 자동 저장)\n불러오시겠습니까?`)) {
            loadTempRequest(draft);
            originDocIdForRewrite = draft.originDocIdForRewrite || null;
            currentTempDocId = draft.currentTempDocId || null;
        } else {
            try { localStorage.removeItem(getDraftKey()); } catch (e) {}
        }
    }
    draftReady = true;

    // 업무 내용·제목 입력도 즉시 저장 (날짜·시간 변경은 calculateTotalHours에서 저장)
    const form = document.getElementById('main-system') || document;
    form.addEventListener('input', (e) => {
        if (e.target.closest('#ot-tbody') || e.target.id === 'ot-title') saveDraft();
    });
}
