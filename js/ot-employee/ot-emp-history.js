// 📝 연장근로 신청 - 제출 내역 조회 · 회수/삭제/재작성 · 인쇄 (ot-emp-history.js)

// ==========================================
// 8. 결재 제출내역 조회 및 페이지네이션 (모달 연동)
// ==========================================
function viewMyRequests() {
    const modal = document.getElementById('history-modal');
    const tbody = document.getElementById('history-tbody');
    const paginationContainer = document.getElementById('pagination-container');
    const detailArea = document.getElementById('detail-view-area');
    const modalTitle = document.querySelector('#history-modal h3');
    const thead = document.getElementById('modal-thead') || (modal ? modal.querySelector('thead') : null);
    const actionBtnContainer = document.getElementById('modal-action-buttons'); // 하단 버튼 구역
    
    // 필수 엘리먼트 부재 시 안전 리턴
    if (!modal || !tbody) {
        console.warn("모달 또는 테이블 바디 엘리먼트를 찾을 수 없습니다.");
        return;
    }

    // 1. 모달 최상단 우측에 검색 버튼과 동일한 스타일의 인쇄 버튼 배치
    if (modalTitle) {
        if (!document.getElementById('history-search-input')) {
            modalTitle.innerHTML = `
                <div style="display: flex; flex-direction: column; width: 100%; gap: 8px; position: relative;">
                    <!-- 최상단 우측에 위치할 인쇄 버튼 (width 100% 현상 방지) -->
                    <div style="display: flex; justify-content: flex-end; width: 100%;">
                        <button type="button" onclick="printSelectedHistory()" style="display: inline-flex; align-items: center; justify-content: center; height: 30px; padding: 0 12px; border: 1px solid #e2e8f0; background: #fff; color: #555; cursor: pointer; border-radius: 3px; font-size: 13px; font-family: sans-serif; font-weight: bold; box-sizing: border-box; margin: 0; line-height: 1; white-space: nowrap; width: auto !important; flex: none !important;">🖨️ 인쇄</button>
                    </div>

                    <!-- "나의 제출 내역" 타이틀과 검색창 영역 -->
                    <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
                        <span style="font-size: 20px; font-weight: bold;">나의 제출 내역</span>
                        
                        <div style="display: flex; align-items: center; gap: 5px; white-space: nowrap;">
                            <span style="font-size: 14px; font-weight: normal; color: #222; margin-right: 2px;">제목 :</span>
                            <input type="text" id="history-search-input" placeholder="검색어 입력..." style="padding: 0 8px; border: 1px solid #ccc; border-radius: 4px; font-size: 13px; width: 150px; box-sizing: border-box; height: 30px; margin: 0;">
                            <button type="button" id="history-search-btn" style="display: inline-flex; align-items: center; justify-content: center; height: 30px; padding: 0 12px; border: 1px solid #e2e8f0; background: #fff; color: #555; cursor: pointer; border-radius: 3px; font-size: 13px; font-family: sans-serif; font-weight: bold; box-sizing: border-box; margin: 0; line-height: 1;">검색</button>
                        </div>
                    </div>
                </div>
            `;
        } else {
            document.getElementById('history-search-input').value = "";
        }
    }
    
    // 2. 헤더 세팅
    if (thead) {
        thead.innerHTML = `
            <tr style="background:#f1f3f5;">
                <th style="width: 8%; padding: 10px; text-align: center;">
                    <input type="checkbox" id="modal-master-check" style="cursor:pointer;">
                </th>
                <th style="width: 44%; padding: 10px; text-align: center;">제목</th>
                <th style="width: 18%; padding: 10px; text-align: center;">신청일/작성일</th>
                <th style="width: 14%; padding: 10px; text-align: center;">총 시간</th>
                <th style="width: 16%; padding: 10px; text-align: center;">상태</th>
            </tr>
        `;
    }
    // [회수 / 삭제 / 재작성] 하단 버튼 영역
    if (actionBtnContainer) {
        actionBtnContainer.style.cssText = "display: flex !important; flex-direction: row !important; justify-content: flex-end !important; align-items: center !important; gap: 8px !important; width: 100% !important; margin: 15px 0 10px 0 !important;";

        const btnStyle = "width: auto !important; min-width: 50px; height: 36px; padding: 0 14px; border: none; border-radius: 4px; font-size: 13px; font-weight: bold; cursor: pointer; display: inline-flex !important; align-items: center; justify-content: center; white-space: nowrap !important;";

        actionBtnContainer.innerHTML = `
            <button type="button" onclick="handleBulkAction('withdraw')" style="${btnStyle} background-color: #ffc107; color: #212529;">회수</button>
            <button type="button" onclick="handleBulkAction('delete')" style="${btnStyle} background-color: #dc3545; color: #fff;">삭제</button>
            <button type="button" onclick="handleBulkAction('rewrite')" style="${btnStyle} background-color: #28a745; color: #fff;">재작성</button>
        `;
    }
    // 마스터 체크박스 기능
    const modalMaster = document.getElementById('modal-master-check');
    if (modalMaster) {
        modalMaster.checked = false;
        modalMaster.onchange = function() {
            const checkboxes = document.querySelectorAll('#history-tbody .submit-row-check');
            checkboxes.forEach(cb => cb.checked = modalMaster.checked);
        };
    }    
    
    if (detailArea) detailArea.style.display = 'none';
    modal.style.display = 'block';
    // ★ [추가] 제출내역조회 모달이 열릴 때 스크롤 위치를 맨 위로 초기화
    modal.scrollTop = 0;
    const historyScrollBox = modal.querySelector('.modal-content') || modal.querySelector('.modal-body') || modal;
    if (historyScrollBox) historyScrollBox.scrollTop = 0;


   // ★ [완전 수정] 3단계 계층별 ESC 처리 통합 로직
    if (window._historyModalKeyHandler) {
        window.removeEventListener('keydown', window._historyModalKeyHandler, true);
    }

    window._historyModalKeyHandler = function(e) {
        if (e.key === 'Escape' || e.keyCode === 27) {
            const printModal = document.getElementById('print-modal');
            const historyModal = document.getElementById('history-modal');
            const detailContainer = document.getElementById('detail-view-container');

            // 1단계: 인쇄 모달이 떠 있는 경우 -> 인쇄 모달만 닫음 (아래 상세내역은 그대로 유지)
            if (printModal && (printModal.style.display === 'flex' || printModal.style.display === 'block')) {
                printModal.style.display = 'none';
                e.preventDefault();
                e.stopPropagation();
                return;
            }

            // 제출내역 조회 모달이 열려 있을 때
            if (historyModal && (historyModal.style.display === 'block' || historyModal.style.display === 'flex')) {
                
                // 2단계: 아래 상세내역(확인증)이 열려 있는 경우 -> 상세내역만 닫음
                if (detailContainer && (detailContainer.style.display === 'block' || detailContainer.style.display === 'flex')) {
                    detailContainer.style.display = 'none';
                    
                    // 선택된 행 강조 표시 초기화
                    tbody.querySelectorAll('tr').forEach(item => {
                        item.style.backgroundColor = '';
                        item.classList.remove('selected');
                    });
                    
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }

                // 3단계: 상세내역이 이미 닫혀 있는 경우 -> 제출내역 조회 모달 전체를 닫음
                historyModal.style.display = 'none';
                window.removeEventListener('keydown', window._historyModalKeyHandler, true);
                e.preventDefault();
                e.stopPropagation();
            }
        }
    };

    // 가장 높은 우선순위로 capture 레벨(true) 이벤트 등록
    window.addEventListener('keydown', window._historyModalKeyHandler, true);


    let currentPage = 1;
    const itemsPerPage = 5;
    let allData = [];      
    let filteredData = []; 

    // 안전장치: currentUser가 정의되어 있지 않거나 값이 비어 있을 때 에러 방지
    if (typeof currentUser === 'undefined' || !currentUser || !currentUser.name) {
        console.error("사용자 정보(currentUser)가 로드되지 않았습니다.");
        tbody.innerHTML = `<tr><td colspan="5" style="padding:15px; text-align:center; color:#dc3545;">사용자 정보를 불러올 수 없습니다. 다시 로그인해 주세요.</td></tr>`;
        return;
    }

    // 파이어베이스 데이터 가져오기
    db.collection("overtime_requests")
        .where("employeeName", "==", currentUser.name)
        .where("employeePhone", "==", currentUser.phone)
        .orderBy("submittedAt", "desc")
        .get()
        .then((snapshot) => {
            allData = [];
            snapshot.forEach((doc) => {
                allData.push({ id: doc.id, ...doc.data() });
            });            
            filteredData = [...allData];
            renderPage(currentPage);

            const searchBtn = document.getElementById('history-search-btn');
            const searchInput = document.getElementById('history-search-input');
            
            if (searchBtn && searchInput) {
                searchBtn.onclick = function() {
                    const keyword = searchInput.value.trim().toLowerCase();
                    if (keyword === "") {
                        filteredData = [...allData];
                    } else {
                        filteredData = allData.filter(item => 
                            (item.title || '').toLowerCase().includes(keyword)
                        );
                    }
                    renderPage(1);
                };
                searchInput.onkeyup = function(e) {
                    if (e.key === 'Enter') searchBtn.click();
                };
            }
        })
        .catch(err => {
            console.error("데이터 로드 실패:", err);
            tbody.innerHTML = `<tr><td colspan="5" style="padding:15px; text-align:center; color:#dc3545;">데이터를 불러오는 중 오류가 발생했습니다.</td></tr>`;
        });                     
                     
    function renderPage(page) {
        tbody.innerHTML = "";
        currentPage = page;
        if (filteredData.length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" style="padding:15px; text-align:center; color:#888;">제출 내역이 없습니다.</td></tr>`;
            if (paginationContainer) paginationContainer.innerHTML = "";
            return;
        }
        const startIndex = (page - 1) * itemsPerPage;
        const endIndex = startIndex + itemsPerPage;
        const pageData = filteredData.slice(startIndex, endIndex);

        pageData.forEach((data) => {
            let statusColor = '#6c757d';
            if (data.status === '승인') statusColor = '#007bff';
            else if (data.status === '반송') statusColor = '#dc3545';
            else if (data.status === '작성') statusColor = '#e67e22';
            else if (data.status === '대기' || data.status === '재전송') statusColor = '#2c3e50';

            const tr = document.createElement('tr');
            tr.style.cursor = 'pointer';
            tr.innerHTML = `
                <td style="padding:10px; text-align:center; vertical-align:middle;">
                    <input type="checkbox" class="submit-row-check" data-doc-id="${data.id}" style="margin:0; width:auto; cursor:pointer;" onclick="event.stopPropagation();">
                </td>
                <td style="padding:10px; text-align:center; vertical-align:middle; font-weight:bold; color:#222;">${data.title || '제목 없음'}</td>
                <td style="padding:10px; text-align:center; vertical-align:middle;">${data.submittedAt ? data.submittedAt.toDate().toLocaleDateString() : "-"}</td>
                <td style="padding:10px; text-align:center; vertical-align:middle;">${data.totalHours} 시간</td>
                <td style="padding:10px; text-align:center; vertical-align:middle;">
                    <span style="color: ${statusColor}; font-weight: bold;">${data.status}</span>
                </td>
            `;            
            tr.onclick = () => {
                // 1. 모든 행의 선택 상태 및 체크박스 초기화
                tbody.querySelectorAll('tr').forEach(item => {
                    item.style.backgroundColor = '';
                    item.classList.remove('selected');
                    const cb = item.querySelector('.submit-row-check');
                    if (cb) cb.checked = false;
                });
                // 2. 현재 클릭한 행 선택 및 배경색 지정
                tr.style.backgroundColor = '#e7f3ff';
                tr.classList.add('selected');
                // 3. 현재 행의 체크박스 자동 체크
                const currentCheckbox = tr.querySelector('.submit-row-check');
                if (currentCheckbox) {
                    currentCheckbox.checked = true;
                }
                // 4. 상세 내역 표시 함수 호출
                showDetailInModal(data);
            };
            tbody.appendChild(tr);
        });

        // 2. ★ [핵심] 부족한 빈 행을 빈 공간(투명 행)으로 채워 높이 고정
        const emptyRowsCount = itemsPerPage - pageData.length;
        for (let i = 0; i < emptyRowsCount; i++) {
            const emptyTr = document.createElement('tr');
            emptyTr.style.height = '45px'; // 실제 데이터 행과 동일한 높이 지정
            emptyTr.innerHTML = `
                <td style="padding:10px;">&nbsp;</td>
                <td></td>
                <td></td>
                <td></td>
                <td></td>
            `;
            tbody.appendChild(emptyTr);
        }

        if (modalMaster) modalMaster.checked = false;
        renderPaginationButtons();
    }

    function renderPaginationButtons() {
        if (!paginationContainer) return;
        paginationContainer.innerHTML = "";
        const totalPages = Math.ceil(filteredData.length / itemsPerPage);
        
        if (totalPages <= 1) return;

        const baseStyle = "display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin: 0 3px; border: 1px solid #e2e8f0; background: #fff; color: #555; cursor: pointer; border-radius: 3px; font-size: 13px; font-family: sans-serif;";
        const activeStyle = baseStyle + " border-color: #007bff; color: #007bff; font-weight: bold;";
        const disabledStyle = baseStyle + " opacity: 0.3; cursor: not-allowed;";

        function createBtn(text, targetPage, isEnabled, customStyle = baseStyle) {
            const btn = document.createElement('button');
            btn.innerText = text;
            if (isEnabled) {
                btn.style.cssText = customStyle;
                btn.onclick = () => renderPage(targetPage);
            } else {
                btn.style.cssText = disabledStyle;
            }
            return btn;
        }
        paginationContainer.appendChild(createBtn("«", 1, currentPage > 1));
        paginationContainer.appendChild(createBtn("‹", currentPage - 1, currentPage > 1));
        for (let i = 1; i <= totalPages; i++) {
            paginationContainer.appendChild(createBtn(i.toString(), i, true, (i === currentPage) ? activeStyle : baseStyle));
        }
        paginationContainer.appendChild(createBtn("›", currentPage + 1, currentPage < totalPages));
        paginationContainer.appendChild(createBtn("»", totalPages, currentPage < totalPages));
    }
}

function openTab(tabId, element) {
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
    const tabEl = document.getElementById(tabId);
    if (tabEl) tabEl.classList.add('active');
    if (element) element.classList.add('active');
}

function showDetailInModal(data) {
    // 화면 상세보기도 인쇄 양식(연장근로 신청 확인서)과 같은 디자인으로 표시
    const detailContainer = document.getElementById('detail-view-container');
    const detailBody = document.getElementById('detail-view-body');
    if (!detailContainer || !detailBody) return;

    detailBody.innerHTML = renderOvertimeSheetHtml({ ...data, employeeName: data.employeeName || currentUser.name });
    detailContainer.style.display = 'block';
}

function handleBulkAction(actionType) {
    console.log("=== handleBulkAction 실행 시작 ===");
    let tr = document.querySelector('#history-tbody tr.selected');
    if (!tr) {
        const checkedBox = document.querySelector('#history-tbody .submit-row-check:checked');
        if (checkedBox) tr = checkedBox.closest('tr');
    }    
    if (!tr) {
        alert("작업을 수행할 항목(행)을 클릭하거나 체크박스를 선택해주세요.");
        return;
    }
    const targetCheck = tr.querySelector('.submit-row-check');
    if (!targetCheck) {
        alert("문서 정보를 찾을 수 없습니다.");
        return;
    }
    const docId = targetCheck.dataset.docId;
    const statusTd = tr.querySelector('td:nth-child(5)');
    const currentStatus = statusTd ? statusTd.innerText.trim() : "";

    if (actionType === 'withdraw') {
        if (currentStatus.includes("승인")) {
            alert("승인된 문서는 변경 및 삭제가 불가능합니다.");
            return;
        }
        if (!currentStatus.includes("대기") && !currentStatus.includes("재전송")) {
            alert("대기 또는 재전송 상태인 문서만 회수할 수 있습니다. (현재 상태: " + currentStatus + ")");
            return;
        }
        if (!confirm("이 신청 건을 회수하시겠습니까? (회수 후 수정 및 삭제가 가능합니다)")) return;

        db.collection("overtime_requests").doc(docId).update({
            status: "작성",
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        })
        .then(() => {
            alert("성공적으로 회수되었습니다. '작성' 상태로 변경됩니다.");
            viewMyRequests(); 
        })
        .catch((err) => {
            console.error("회수 처리 중 에러 발생:", err);
            alert("회수 처리 중 DB 오류가 발생했습니다.");
        });        
    } else if (actionType === 'delete') {
        if (currentStatus.includes("승인")) {
            alert("승인된 문서는 변경 및 삭제가 불가능합니다.");
            return;
        }
        if (!currentStatus.includes("작성")) {
            alert("'작성' 상태의 문서만 삭제할 수 있습니다. 먼저 회수나 재작성 빌드업을 해주세요.");
            return;
        }
        if (!confirm("이 신청 내역을 완전히 삭제하시겠습니까? 복구할 수 없습니다.")) return;

        db.collection("overtime_requests").doc(docId).delete()
        .then(() => {
            alert("신청 내역이 완전히 삭제되었습니다.");
            viewMyRequests();
        })
        .catch((err) => {
            console.error("삭제 중 오류 발생:", err);
            alert("삭제 처리 중 오류가 발생했습니다.");
        });        
    } else if (actionType === 'rewrite') {
        if (currentStatus.includes("승인")) {
            alert("승인된 문서는 변경 및 삭제가 불가능합니다.");
            return;
        }      
        if (currentStatus.includes("반송") || currentStatus.includes("반려") || currentStatus.includes("작성")) {
            if (!confirm("선택한 내역을 신청서 작성 화면으로 불러오시겠습니까?")) return;

            db.collection("overtime_requests").doc(docId).get()
                .then((doc) => {
                    if (!doc.exists) {
                        alert("데이터를 찾을 수 없습니다.");
                        return;
                    }
                    const data = doc.data();
                    if (typeof loadTempRequest === 'function') {
                        loadTempRequest(data); // 폼에 바인딩
                    } else {
                        alert("데이터 바인딩 함수(loadTempRequest)가 정의되어 있지 않습니다.");
                        return;
                    }

                    // ★ [수정 핵심] 앞의 'let' 키워드를 완전히 제거하여 전역 변수값만 변경시킵니다!
                    originDocIdForRewrite = docId;
                    currentTempDocId = null;
                    saveDraft();

                    const historyModal = document.getElementById('history-modal');
                    if (historyModal) historyModal.style.display = 'none';
                    alert("내역을 메인 화면으로 불러왔습니다. 수정 후 [제출]을 누르면 '재전송' 상태로 업데이트됩니다.");
                })
                .catch(err => {
                    console.error("재작성 데이터 로드 실패:", err);
                    alert("데이터를 불러오는 도중 오류가 발생했습니다.");
                });
        } else {
            alert("대기 중인 문서는 회수 후 재작성이 가능합니다.");
        }
    }
}

// ==========================================
// 10. 제출내역조회 목록에서 선택한 항목 바로 인쇄하기
// ==========================================
function printSelectedHistory() {
    let tr = document.querySelector('#history-tbody tr.selected');
    if (!tr) {
        const checkedBox = document.querySelector('#history-tbody .submit-row-check:checked');
        if (checkedBox) tr = checkedBox.closest('tr');
    }
    
    if (!tr) {
        alert("인쇄할 항목(행)을 먼저 클릭하거나 체크박스를 선택해주세요.");
        return;
    }

    const targetCheck = tr.querySelector('.submit-row-check');
    if (!targetCheck) {
        alert("문서 정보를 찾을 수 없습니다.");
        return;
    }
    
    const docId = targetCheck.dataset.docId;

    db.collection("overtime_requests").doc(docId).get()
        .then((doc) => {
            if (!doc.exists) {
                alert("해당 문서 데이터를 찾을 수 없습니다.");
                return;
            }
            printOvertimeSheet(doc.data());
        })
        .catch(err => {
            console.error("인쇄 데이터 로드 실패:", err);
            alert("인쇄 데이터를 불러오는 중 오류가 발생했습니다.");
        });
}

// 미리보기 없이 바로 인쇄창 열기 - 관리자 화면 상세보기 인쇄와 같은 A4 양식 (js/shared/ot-sheet.js)
function printOvertimeSheet(data) {
    printOvertimeSheetA4(data);
}
