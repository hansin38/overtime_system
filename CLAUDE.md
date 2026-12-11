# 사내 통합 관리 시스템 (연장근로 · 연차 · 급여 · 인사)

정적 HTML + 순수 JS(빌드 없음) + Firebase(Firestore·Auth) · Vercel 배포. 사용자는 한국어 비개발자 → 답은 쉬운 한국어로.

## 🔎 토큰 아끼는 작업 순서 (꼭 지키기)
1. 아래 **기능 → 파일** 표에서 파일을 고른다. 큰 폴더를 훑지 않는다.
2. `node tools/outline.js <파일|폴더>` 로 함수 목록·줄 번호를 본다 (`-f 함수이름` → 정의 위치).
3. 필요한 함수만 `Read`(offset/limit)로 읽는다. 파일 전체 읽기는 300줄 이하일 때만.
4. 고친 뒤 `node tools/check-pages.js` (파일 누락·문법·이름 중복 검사).
- `admin.html` 은 크다 → `Grep` 으로 id(예: `hr-imp-modal`)를 찾아 그 부분만 읽는다.
- Bash 도구의 heredoc 안에서는 `\\` 가 `\` 로 바뀜 → 정규식·백슬래시가 든 코드는 Write/Edit 도구로 쓴다.

## 구조 원칙
- 모든 JS 는 전역 스크립트(모듈 아님). 파일을 나눠도 **같은 페이지에서 같은 이름을 두 번 const/let/function 으로 만들면 안 됨**.
- 맨 앞(로딩 때 바로 실행)에서 쓰는 값은 **앞에 로드된 파일**에 있어야 함. 함수 안에서 쓰는 건 순서 상관없음.
- 새 파일을 만들면 그 페이지 HTML 의 `<script>` 순서에 넣는다. 한 파일은 600줄 안쪽으로 유지하고, 넘으면 기능별로 나눈다.
- 주석·UI 문구는 한국어(쉬운 말), 날짜는 `YYYY-MM-DD` 문자열.

## 페이지 → 불러오는 파일
| 페이지 | 누가 | 파일 |
|---|---|---|
| `index.html` | 직원 로그인(포털) | `js/index.js` |
| `employee.html` | 직원 연장근로 신청 | `js/shared/ot-rules.js`, `ot-sheet.js`, `js/ot-employee/*` |
| `leave/leave-apply.html` | 직원 연차 신청 | `ot-rules`, `js/leave/leave-common.js`, `leave-employee.js` |
| `leave/leave-inbox.html` | 직원 수신함·발신함 | `ot-rules`, `ot-sheet`, `leave-common`, `leave-inbox.js` |
| `leave/leave-sign.html` (`/s/:code`) | 결재자 서명 링크 | `ot-rules`, `leave-common`, `leave-sign.js` |
| `admin.html` | 관리자(구글 로그인) | 아래 관리자 표 전부 (순서는 admin.html 맨 아래) |
| `api/send-payslip.js` | Vercel 서버 함수 | 명세서 PDF(생년월일 잠금) 메일 발송 |

## 관리자 화면 기능 → 파일 (admin.html)
| 메뉴(섹션 id) | JS | CSS |
|---|---|---|
| 뼈대: 로그인 · 탭 전환 `switchAdminTab` · ESC 닫기 `ADMIN_MODAL_CLOSERS` | `js/admin/admin-core.js` | `css/style.css` |
| 📝 연장근로 결재 `ot-admin-section` | `js/admin/admin-ot.js` (수당 계산 `calculateOvertimePay`) | style.css |
| 🏖️ 연차 관리 `leave-admin-section` | `js/leave/leave-admin-list.js` (목록·현황·상세·승인), `leave-import.js` (이전 연차 엑셀), `leave-promote.js` (사용촉진 계산·기록 창), `leave-promote-print.js` (인쇄·수신함 보내기) | `css/admin-leave.css`, `leave-style.css` |
| 💵 급여 관리 `pay-admin-section` | `js/payroll/payroll-core.js` (공통·계산식) → `payroll-month.js` (이번 달) → `payroll-employee.js` (사원 정보 창) → `payroll-empxl.js` · `payroll-empxl-template.js` (사원정보 엑셀) → `payroll-import.js` (급여대장·검수) → `payroll-slip.js` (명세서·메일) | `css/payroll.css` |
| 👥 직원 관리 `staff-admin-section` | `js/admin/staff-admin.js` | `css/staff.css` |
| 🏛 협회 관리 `assoc-admin-section` | `js/assoc/assoc-core.js` (정의·도우미), `assoc-list.js` (탭 열기·명단), `assoc-apply.js` (다음 교육 신청·할 일), `assoc-by-assoc.js` (협회별), `assoc-modal.js` (수정 창), `assoc-import.js` (엑셀) | `css/assoc.css` |
| 👤 직원정보 · 📚 직원경력 `hrinfo-/hrcareer-admin-section` | `js/hr/hr-table.js` (표·필터), `hr-modal.js` (수정 창·퇴사), `hr-import.js` (직원명단.xlsx → 바뀐 것만 반영) | `css/hr.css` |
| ✍️ 직원싸인 `hrsign-admin-section` | `js/hr/hr-sign.js`, `hr-sign-parse.js` (xlsx 속 그림 꺼내기) | `css/hr.css` |

| 🗺 시스템 구조 `structure-admin-section` | `admin-core.js` 의 `openStructureTab` (iframe 으로 불러옴) | `docs/structure.html` (혼자 완결된 페이지) |

**구조도 갱신**: 파일·폴더·메뉴·컬렉션을 추가/이동/삭제하면 `docs/structure.html` 의 해당 줄도 같이 고친다 (사용자가 보는 구조 설명서).

**새 탭 추가 체크리스트**: admin.html 메뉴 버튼 + 섹션 → `admin-core.js` 의 `switchAdminTab` 세 군데 + 기억할 탭 목록(`lastTab`) → 창이 있으면 `ADMIN_MODAL_CLOSERS`.

## 공용 도우미 (어디에 있나)
| 이름 | 파일 | 쓰는 페이지 |
|---|---|---|
| `pad2` `parseYmd` `toYmd`, 휴가 종류·연차 계산, 휴가신청서 양식 | `js/leave/leave-common.js` | 관리자 + 연차 페이지 |
| `esc` `won` `ceilHalf` `fmtH`, 시급·경비 계산 | `js/payroll/payroll-core.js` | 관리자만 |
| `asYmd` `asText` `asToday` `birthFromRrn` `assocKeysFrom` `ASSOCS` | `js/assoc/assoc-core.js` | 관리자(협회·인사) |
| 공휴일 `holidays`, 고정OT 한도 `FIX_OT_LIMITS` | `js/shared/ot-rules.js` | 거의 전부 (해마다 공휴일 추가) |
| 연장근로 확인서 인쇄 `printOvertimeSheetA4` | `js/shared/ot-sheet.js` | 직원·관리자·수신함 |

## Firestore 컬렉션
- 공개(로그인 없이 직원이 씀): `employees`, `overtime_requests`, `temp_requests`, `leave_requests`, `leave_temp_requests`, `leave_notices`
- 관리자만: `payroll_profiles` `payroll_records` `payroll_send_logs` `payroll_settings` `payroll_expenses` `deleted_employees` `association_members` `leave_promotions`
- `hr_*` · `cfo_*` 는 규칙 하나로 관리자만 (`hr_staff` 직원정보·경력, `hr_edu` 교육 기록, `hr_meta`, `hr_sign` 사인) → **이 접두어로 새 컬렉션을 만들면 규칙 게시 불필요**. 다른 이름이면 `firestore.rules` 에 추가하고 사용자가 Firebase 콘솔에서 게시해야 함.

## 배포 · 확인
- 배포: 사용자가 "배포해줘/커밋할게요" → 바뀐 파일만 stage → 커밋 → `git push origin HEAD:main` (로컬 브랜치 master, Vercel 이 main 을 자동 배포).
- 화면이 바뀌면 웨일(`C:\Program Files\Naver\Naver Whale\Application\whale.exe`)로 미리보기를 연다. 실제 페이지는 Firebase 로그인이 필요하므로, 필요하면 scratchpad 에 가짜 저장소를 넣은 미리보기 페이지를 만든다.
- 직원명단 원본 엑셀: `D:\1-2직원서류\직원명단.xlsx` (시트: 1기본정보 · 2경력,학력 · 교육이수현황 · 교육신청현황 · 3싸인 …). 주민번호는 저장하지 않고 생년월일만 쓴다.
