# ReleasePass — Đặc tả quyền 3 vai trò (ROLE_SPEC_3)

Cập nhật: 08/12/2026. Tài liệu này thay mục 2 của `WEB_ARCHITECTURE.md` (mô hình 4 role cũ) và là nguồn quyền cho backend, web, `tools/`. Chức năng/UI xem `docs/WEB_ARCHITECTURE_3_ROLES.md`.

Thứ tự ưu tiên khi mâu thuẫn: **ROLE_SPEC_3.md > WEB_ARCHITECTURE_3_ROLES.md > WEB_ARCHITECTURE.md > AGENTS.md**. Điểm nào tài liệu không quy định → ghi quyết định vào `docs/CONTRACT_DECISIONS.md` mục "3 role".

Các mục đánh dấu **[QĐ]** là quyết định thiết kế được chốt khi chưa có đặc tả gốc; muốn đổi thì sửa ở đây trước, rồi backend, rồi web.

## 1. Vai trò

| Vai trò | Lưu ở đâu | Phạm vi |
|---|---|---|
| Admin | `users.is_admin = true` | Toàn hệ thống. **Không** ngầm có role dự án |
| Developer | membership `DEVELOPER` theo dự án | Dự án được gán |
| Approver | membership `APPROVER` theo dự án | Dự án được gán. Gộp quyền ký duyệt **và** triển khai (thay Operator cũ) |

- Enum `project_role` chỉ còn `DEVELOPER`, `APPROVER`. API nhận role khác → 422 `VALIDATION_ERROR`.
- Một người có thể có cả hai role trong một dự án, khác role giữa các dự án, và có thể vừa là Admin vừa có membership (ví dụ `admin_appr`). Quyền = hợp của các nguồn, nhưng **các luật chặn ở mục 3 luôn áp dụng**.
- "Admin thuần" = `is_admin` và không có membership nào trong dự án đang xét.

## 2. Ma trận quyền

Ký hiệu: ✔ có; ✘ không (backend trả 403); "chủ" = người tạo/sở hữu đối tượng.

| # | Hành động | Admin thuần | Developer | Approver |
|---|---|---|---|---|
| 1 | Đọc dự án: APK, yêu cầu, approval, deployment, lịch sử, so sánh, kiểm chứng, CSV | ✔ mọi dự án | ✔ dự án tham gia | ✔ dự án tham gia |
| 2 | Tạo/khóa tài khoản; tạo dự án; gán/gỡ membership | ✔ | ✘ | ✘ |
| 3 | APK policy, môi trường, thiết bị, runner, binding | ✔ | ✘ (chỉ đọc danh sách đích của dự án) | ✘ (chỉ đọc) |
| 4 | Chính sách duyệt 1/2 người; khóa/mở phát hành (có lý do) | ✔ | ✘ | ✘ |
| 5 | Upload APK | ✘ | ✔ | ✘ |
| 6 | Archive/khôi phục APK | ✔ | ✔ nếu là người upload | ✘ |
| 7 | Tạo/sửa draft, gửi, rút, gửi lại release/rollback | ✘ | ✔ chủ yêu cầu, đúng trạng thái/revision | ✘ |
| 8 | Từ chối yêu cầu (có lý do) | ✘ | ✘ | ✔ được chỉ định, không phải requester |
| 9 | Ký duyệt / ký hủy approval của mình | ✘ | ✘ | ✔ được chỉ định, không phải requester, thẻ ACTIVE của chính mình |
| 10 | Prepare triển khai | ✘ | ✘ | ✔ xem mục 3.4 |
| 11 | Chạy (commit qua runner) | ✘ | ✘ | ✔ chỉ đúng người đã prepare |
| 12 | Hủy khẩn cấp approval chưa dùng (có lý do) | ✔ | ✘ | ✘ |
| 13 | Đánh dấu job UNKNOWN (STARTED/UNKNOWN) | ✔ | ✘ | ✘ (đối soát qua runner/report) |
| 14 | Cấp thẻ (enrollment), thu hồi, chính sách PIN/khóa | ✔ | ✘ | ✘ |
| 15 | Xem registry thẻ | ✔ tất cả | ✔ thẻ của mình (nếu có) | ✔ thẻ của mình |
| 16 | Sửa định danh/ảnh trên hồ sơ thẻ | ✔ với đồng ý PIN của chủ thẻ (mục 3.7) | ✘ | ✘ (chỉ email/liên hệ của mình) |
| 17 | Tạo/hủy khoản cấp hạn mức chưa nhận | ✔ | ✘ | ✘ |
| 18 | Ký nhận khoản cấp hạn mức | ✘ | ✘ | ✔ chủ thẻ được cấp |
| 19 | Đổi PIN, lưu biên nhận | ✘ | ✘ | ✔ chủ thẻ |
| 20 | Đọc audit toàn hệ thống | ✔ | ✘ | ✘ |
| 21 | Đổi mật khẩu đăng nhập của mình | ✔ | ✔ | ✔ |

Cột Developer/Approver đúng cho tài khoản **không** phải Admin. Admin có membership thì được thêm quyền của membership đó trong đúng dự án.

## 3. Luật chặn bắt buộc (backend kiểm, kể cả gọi HTTP trực tiếp)

1. **Không tự duyệt:** requester không được từ chối/ký approval của yêu cầu mình → 403 `SELF_APPROVAL_FORBIDDEN`, kể cả khi có cả hai role.
2. **Admin không thay Approver:** `is_admin` không mở quyền ký, nhận hạn mức, prepare, run, upload. Admin chỉ làm được các việc đó khi có membership tương ứng.
3. **Approver phải hợp lệ lúc thao tác:** active, còn membership APPROVER trong dự án, được chỉ định trên yêu cầu (`APPROVER_MISMATCH`), thẻ ACTIVE, khóa/PIN chưa hết hạn.
4. **Prepare [QĐ]:** người prepare phải là Approver của dự án, **không phải requester** của yêu cầu đó (→ 403 `SELF_DEPLOY_FORBIDDEN`), approval/group còn effective, dự án không frozen, đối soát hạn mức không treo. **Không bắt buộc** người prepare là người đã ký (để dự án 2 người duyệt vẫn có một người triển khai).
5. **Run [QĐ]:** commit cần runner token của runner bind với thiết bị **và** Bearer của đúng người đã prepare; tại thời điểm commit người đó vẫn active và còn APPROVER (→ 403 `PREPARER_MISMATCH` nếu khác người, 403 `FORBIDDEN` nếu mất role). Commit kiểm lại toàn bộ điều kiện ở mục 3.4.
6. **Không có SUCCEEDED thủ công:** chỉ runner `report` mới đặt SUCCEEDED/FAILED. Admin chỉ được chuyển STARTED → UNKNOWN.
7. **Hạn mức:** Admin tạo khoản, số dư chỉ tăng khi chủ thẻ ký nhận và backend xác minh. Không endpoint nào cho Admin nhận thay.
8. **Đọc theo phạm vi:** không phải thành viên và không phải Admin → 403 `FORBIDDEN`, không tiết lộ dự án/đối tượng có tồn tại hay không.
9. **Không tự khóa:** Admin không được vô hiệu hóa chính mình; vô hiệu hóa user thì thu hồi mọi phiên.
10. Ẩn nút ở web chỉ để trải nghiệm; mọi quyền phải được backend kiểm lại.

### 3.7. Sửa hồ sơ thẻ có đồng ý của chủ thẻ [QĐ]

Admin tạo "phiên sửa hồ sơ" gồm các trường định danh/ảnh mới → backend trả challenge có `descriptor` chứa hash nội dung mới. Chủ thẻ xác nhận bằng PIN tại frame bridge, thẻ ký descriptor; backend xác minh chữ ký rồi mới áp dụng. Mã nhân viên bất biến. Challenge gắn phiên của **chủ thẻ** khi hoàn tất (chủ thẻ phải đăng nhập), TTL 10 phút, dùng một lần.

## 4. Chuyển dữ liệu từ mô hình 4 role [QĐ]

Migration `0013_three_roles`:

1. Membership `OPERATOR` → `APPROVER` cùng dự án (bỏ qua nếu đã có APPROVER).
2. Membership `AUDITOR` → **xóa**. Ghi một audit event `membership.legacy_role_removed` cho từng dòng (user, project, role cũ).
3. Deployment đang `PREPARED` do người không còn APPROVER prepare → giữ nguyên dữ liệu, commit sẽ bị chặn theo mục 3.5 (không tự hủy).
4. Đổi enum Postgres `project_role` thành chỉ `DEVELOPER, APPROVER` (tạo type mới, chuyển cột, xóa type cũ). Downgrade chỉ khôi phục kiểu enum, không khôi phục dữ liệu đã chuyển — ghi rõ trong docstring migration.

## 5. Mã lỗi bổ sung

| Mã | HTTP | Khi nào |
|---|---|---|
| `SELF_DEPLOY_FORBIDDEN` | 403 | Requester prepare yêu cầu của chính mình |
| `PREPARER_MISMATCH` | 403 | Commit/run bởi người không phải người prepare |
| `ARTIFACT_ARCHIVED` | 409 | Dùng APK đã archive cho yêu cầu mới |
| `ARTIFACT_IN_USE` | 409 | Archive APK đang gắn yêu cầu chưa kết thúc (DRAFT…APPROVED, chưa CONSUMED) |
| `PASSWORD_INVALID` | 400 | Mật khẩu hiện tại sai khi đổi mật khẩu |
| `PROFILE_CHANGE_INVALID` | 409 | Phiên sửa hồ sơ hết hạn/đã dùng/nội dung đổi |

## 6. API mới/đổi theo 3 role

Đường dẫn dưới là hợp đồng mục tiêu. Backend làm xong thì xuất OpenAPI; web chỉ dùng sau khi có trong `contracts/backend.openapi.json`.

| API | Quyền | Ghi chú |
|---|---|---|
| `POST /auth/change-password` `{current_password, new_password}` (K) | Mọi user | Tối thiểu 10 ký tự, khác mật khẩu cũ; thu hồi các phiên khác, giữ phiên hiện tại |
| `GET /me` | Mọi user | Thêm `projects[]`: `{project_id, project_name, roles[], capabilities[]}`; `capabilities` là danh sách mã hành động ở mục 7 |
| `GET /users/{user_id}` | Admin | Thông tin + membership + có thẻ ACTIVE hay không |
| `GET /users?query=&active=&limit=&offset=` | Admin | Thêm lọc/phân trang, giữ tương thích response cũ nếu web đang dùng (bọc `{items,total}` ở `/v2/users` nếu cần) |
| `GET /projects/{id}/artifacts?include_archived=&limit=&offset=` | Thành viên/Admin | Phân trang, mặc định ẩn archived |
| `POST /artifacts/{id}/archive`, `POST /artifacts/{id}/restore` `{reason}` (K) | Admin hoặc uploader còn DEVELOPER | Không xóa file/lịch sử |
| `GET /release-requests?project_id=&status=&assigned_to_me=&mine=&q=&limit=&offset=` | Thành viên/Admin | `assigned_to_me` cho hàng chờ duyệt, `mine` cho Developer |
| `GET /deployments?project_id=&prepared_by_me=&status=&limit=&offset=` | Thành viên/Admin | Danh sách job cho màn Triển khai |
| `POST /deployments/prepare`, `/v2/deployments/prepare` | Approver (mục 3.4) | Đổi guard từ OPERATOR |
| `POST /runner/jobs/{id}/commit` | Runner + preparer Approver | Đổi guard từ OPERATOR |
| `GET /cards?owner_query=&status=` | Admin | Trả thêm `owner_username`, `owner_display_name` |
| `POST /cards/{card_id}/profile-changes` (K) | Admin | Tạo phiên sửa hồ sơ (mục 3.7) |
| `GET /profile-changes/{id}`, `POST /profile-changes/{id}/complete` (K) | Chủ thẻ (complete), Admin tạo (đọc) | Complete nhận chữ ký thẻ |
| `GET /quota-grants?status=&card_id=&limit=&offset=` | Admin | Danh sách toàn hệ thống cho màn Cấp hạn mức |
| `GET /me/quota-grants?status=` | Chủ thẻ | Khoản chờ nhận của mình |
| `GET /projects/{id}/work-summary` | Thành viên/Admin | Số liệu đúng phạm vi người gọi: yêu cầu chờ mình duyệt, yêu cầu của mình theo trạng thái, job đang chạy/UNKNOWN, cảnh báo thẻ của mình. Không có thì web dùng danh sách |

Không thêm: API mở ứng dụng trên emulator, reset PIN, backup/restore qua web, APDU monitor qua backend (APDU thuộc bridge).

## 7. Mã capability (trả trong `/me.projects[].capabilities`)

`project.read`, `artifact.upload`, `artifact.archive_own`, `request.manage_own`, `request.review`, `deployment.prepare`, `deployment.run_own`, `history.export`. Toàn hệ thống (trong `/me.system_capabilities` khi `is_admin`): `admin.users`, `admin.projects`, `admin.environments`, `admin.cards`, `admin.quota`, `admin.release_control`, `admin.audit`, `admin.emergency_revoke`, `admin.mark_unknown`.

Capability chỉ để web dựng menu/nút. Backend vẫn kiểm từng điều kiện theo đối tượng (chủ, trạng thái, revision, chỉ định).

## 8. Bridge và frame PIN cục bộ [QĐ, cần nhóm bridge xác nhận]

- Bridge chạy `http://127.0.0.1:8766`, là process cục bộ. Web chỉ **nhúng iframe** của bridge và nhận sự kiện kết quả; React không đọc PIN, token ghép nối hay APDU nhạy cảm.
- URL frame: `http://127.0.0.1:8766/frame/<flow>?op=<operation_id>&theme=releasepass`, `flow` ∈ `enroll`, `sign`, `revoke-approval`, `claim-quota`, `change-pin`, `profile-consent`, `connect`. `operation_id` là ID backend đã cấp (challenge/grant/enrollment/profile-change); không bao giờ đưa token, PIN hay dữ liệu hồ sơ lên URL.
- Sự kiện `window.postMessage` từ frame về trang cha: `{type: "releasepass.bridge", version: 1, flow, operation_id, status: "ready"|"card_connected"|"completed"|"cancelled"|"failed"|"unknown", card_id?, owner_user_id?, error_code?}`. Trang cha **phải** kiểm `event.origin === "http://127.0.0.1:8766"` và bỏ qua mọi message khác.
- Sau `completed`/`unknown`, web **đọc lại trạng thái từ backend** mới hiển thị kết quả; không tin trạng thái trong message.
- Dev/test khi chưa có bridge thật: web dùng frame giả trong mock MSW (`/mock-bridge/frame/...`, cùng giao thức message), còn backend dùng `tools/card_sim` hoàn tất thao tác qua HTTP.

## 9. Seed dev mới

Mật khẩu chung `DEV_SEED_PASSWORD`. Dự án `P1-Demo`, `P2-Other` (mỗi dự án: môi trường `staging`, thiết bị `emulator-5554`, một runner).

| Tài khoản | Admin | P1 | P2 | Dùng để kiểm |
|---|---|---|---|---|
| `admin` | ✔ | — | — | Admin thuần |
| `dev1` | | DEVELOPER | | Developer |
| `appr1`, `appr2` | | APPROVER | | Duyệt 1/2 người, triển khai |
| `dev_appr` | | DEVELOPER + APPROVER | | Kiêm nhiệm: chặn tự duyệt/tự triển khai |
| `multi1` | | DEVELOPER | APPROVER | Role khác nhau theo dự án |
| `admin_appr` | ✔ | APPROVER | | Admin có membership |

Bỏ `op1`, `aud1`. Web mock dùng đúng danh sách này.

## 10. Nghiệm thu quyền

Ánh xạ mục 6 của `WEB_ARCHITECTURE_3_ROLES.md`:

1. Admin tạo P1/P2, gán `multi1` Developer ở P1, Approver ở P2 → `/me` trả đúng capability từng dự án.
2. `dev1` gọi trực tiếp sign/prepare/run/claim/admin → 403.
3. `appr1` gọi upload/tạo yêu cầu/admin → 403; ký và prepare/run → được.
4. `dev_appr` tạo yêu cầu rồi tự ký → `SELF_APPROVAL_FORBIDDEN`; tự prepare → `SELF_DEPLOY_FORBIDDEN`. `admin` ký/prepare/upload → 403.
5. Người khác preparer commit → `PREPARER_MISMATCH`; preparer bị gỡ APPROVER rồi commit → 403.
6. Các chặn cũ (revoke, freeze, quorum, hết hạn, đổi APK, replay, phiên hết hạn, 409 revision, UNKNOWN) vẫn có test pass sau khi gộp role.
