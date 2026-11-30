# Prompt giao việc cho Codex — web ReleasePass

Cách dùng: chạy Codex ở **thư mục gốc** `SmartCard/`, dán **từng prompt một** theo thứ tự. Chỉ chuyển sang phase sau khi phase trước pass `lint/typecheck/test/build` và bạn đã xem qua kết quả. Sau mỗi phase, chạy **Prompt R (review)** ở cuối file.

Có hai cách làm:

- **Web trước (khi chưa có backend):** làm Phase 0 → 7 hoàn toàn trên mock MSW (`npm run dev:mock`). Lúc này chưa có `contracts/backend.openapi.json`; Phase 0 sẽ viết `web/docs/API_ASSUMPTIONS.md` làm **hợp đồng tạm** cho toàn bộ API, và backend sau này phải làm theo đúng hợp đồng đó. Khi backend xong, chạy prompt "Khi backend vừa xuất OpenAPI mới" rồi Phase 8.
- **Xen kẽ với backend:** theo bảng ở đầu `BACKEND_PROMPTS.md`; mỗi phase web bắt đầu khi các phase backend tương ứng đã xong và OpenAPI đã được xuất lại.

Mọi prompt dưới đây ngầm hiểu: **chỉ sửa trong `web/`, tuân theo `AGENTS.md` và `web/AGENTS.md`**. Mỗi prompt nhắc lại các mục cần đọc trong `WEB_ARCHITECTURE.md` để Codex tập trung đúng chỗ.

---

## Phase 0 — Khởi tạo dự án và chốt giả định API

```
Đọc toàn bộ AGENTS.md, web/AGENTS.md, WEB_ARCHITECTURE.md, và backend/AGENTS.md mục 5, 7, 10 (quy ước API, quyết định thiết kế, seed) trước khi viết code. Đọc thêm docs/CONTRACT_DECISIONS.md nếu đã có.

Nhiệm vụ (chỉ trong web/):
1. Khởi tạo dự án Vite + React + TypeScript strict trong web/ theo đúng tech stack và cấu trúc thư mục trong web/AGENTS.md. Cấu hình Tailwind, shadcn/ui, React Router, TanStack Query, React Hook Form + Zod, MSW, Vitest, Playwright, ESLint. Tạo các script npm: dev, dev:mock, gen:api, lint, typecheck, test, test:e2e, build.
2. Cấu hình Vite proxy /api -> http://127.0.0.1:8000 (bỏ tiền tố /api khi forward). VITE_API_MODE=mock thì khởi động MSW.
3. gen:api: chạy openapi-typescript trên ../contracts/backend.openapi.json → src/types/generated/api.ts. Script phải báo rõ và thoát nhẹ nhàng nếu file chưa tồn tại.
4. Kiểm tra ../contracts/backend.openapi.json:
   a. NẾU CHƯA CÓ (backend chưa làm): viết web/docs/API_ASSUMPTIONS.md làm HỢP ĐỒNG TẠM cho MỌI endpoint ở WEB_ARCHITECTURE.md mục 4, 8, 13 và runner/card endpoint liên quan trong backend/AGENTS.md mục 7. Với mỗi endpoint ghi: method, path, quyền, header (Idempotency-Key?), request body và response JSON đầy đủ (tên field snake_case, kiểu, nullable, enum), mã lỗi có thể trả. Tuân thủ quy ước backend/AGENTS.md mục 5 (định dạng lỗi {"error":{code,message,details,field_errors}}, epoch giây, số lớn là string). Đánh dấu nhóm "HIỆN CÓ theo tài liệu" và "MỞ RỘNG mục 8/13". Viết type tay tương ứng trong src/types/api.ts và src/types/extended.ts, mỗi type có comment trỏ tới mục trong API_ASSUMPTIONS.md. Backend sau này sẽ làm theo file này, nên viết rõ ràng và nhất quán.
   b. NẾU ĐÃ CÓ: dùng type generated, tạo src/types/index.ts re-export với tên dễ đọc; API_ASSUMPTIONS.md chỉ liệt kê endpoint mà OpenAPI chưa có.
5. Viết src/api/client.ts (fetch wrapper: base URL, Bearer token từ memory, parse lỗi thành ApiError{status, code, message, fieldErrors, correlationId, retryAfter}), src/api/errors.ts (map mọi mã lỗi trong OpenAPI + mã lỗi mới ở mục 13 -> thông điệp tiếng Việt và hành động theo bảng mục 7), src/api/idempotency.ts.
6. src/lib: formatEpochSeconds, BigInt compare helpers, formatBytes, shortHash.
7. src/config/features.ts theo web/AGENTS.md mục 6.
8. Viết unit test cho client (gắn header, parse lỗi, correlation id), idempotency (retry giữ key, ý định mới đổi key), lib helpers.
9. Tạo docs/PROGRESS.md.

Chưa làm UI màn hình nghiệp vụ. Kết thúc: chạy lint, typecheck, test, build và báo kết quả thật.
```

---

## Phase 1 — Đăng nhập, phiên, phân quyền, layout

```
Đọc WEB_ARCHITECTURE.md mục 2, 3, 7.

1. AuthProvider: token trong memory, login (POST /auth/login), logout (POST /auth/logout, rồi xóa state + query cache), useMe (GET /me). 401 ở bất kỳ request nào -> xóa phiên, về /login kèm thông báo hết phiên. 429 LOGIN_RATE_LIMITED -> hiển thị đếm ngược theo Retry-After, khóa nút đăng nhập.
2. src/auth/permissions.ts: các hàm thuần như canReadProject, canUploadArtifact, canEditDraft(request), canSubmit, canWithdraw, canReject(request), canPrepare, canEmergencyRevoke, canMarkUnknown(deployment), canManageUsers, canManageCards, canReadAudit... Triển khai ĐÚNG ma trận mục 2 và 6 điều kiện bắt buộc (Admin không tự có role dự án; requester không là approver; trạng thái request/job). Viết test bao phủ toàn bộ ma trận, gồm ca Admin không có membership Developer thì không upload được.
3. Layout: sidebar theo quyền, ProjectSwitcher (GET /projects), header có user + logout, banner BACKUP_IN_PROGRESS dùng chung, ErrorBanner hiển thị correlation id có nút copy.
4. Route guard: tất cả route trong bảng mục 3 (tạo trang placeholder cho route chưa làm). Route /admin/* chỉ cho is_admin. Trang 403 riêng.
5. /dashboard: chọn project; đếm request theo trạng thái từ GET /release-requests?project_id; job hiện hành; cảnh báo thẻ của mình từ /cards/key-notices và /cards/pin-notices. Không cần API thống kê.
6. Mock MSW: dùng ĐÚNG danh sách tài khoản và project của seed backend (backend/AGENTS.md mục 10) để mock và backend thật cho cùng kết quả. Ghi tài khoản mock vào src/mocks/README.md.
7. Playwright: đăng nhập từng user mock, kiểm tra menu và route bị chặn đúng quyền; reload trang thì phải đăng nhập lại.

Kết thúc: chạy lint, typecheck, test, build, test:e2e; cập nhật docs/PROGRESS.md.
```

---

## Phase 2 — Các màn hình chỉ đọc

```
Đọc WEB_ARCHITECTURE.md mục 3, 4, 6.

Xây các màn hình read-only, dữ liệu thật từ API hiện có, mock đầy đủ trong MSW:
- /projects/:id/artifacts: bảng package, versionName/versionCode, size, SHA256 (rút gọn + copy), certificate SHA256; nút tải xuống (GET /artifacts/{id}/download).
- /projects/:id/requests: bảng + bộ lọc phía client theo requester/approver/status/action (RELEASE/ROLLBACK).
- /requests/:id: revision, lý do, APK, đích (environment/device), người tạo/duyệt, danh sách approval (GET /release-requests/{id}/approvals), lịch sử. Chưa có nút hành động.
- /deployments: theo project -> environment -> device; GET /devices/{id}/deployments, hiển thị current_deployment_id và jobs. Poll 10 giây khi tab visible.
- /projects/:id/history: requests, approvals, deployments, revocations; hash thực tế khi SUCCEEDED; nút tải CSV (history.csv) có Bearer token (dùng fetch + blob, không mở URL có token).
- /my-card: GET /cards (chỉ thẻ của mình), cardId, keyVersion, fingerprint, card status, key_status, pin_status, hạn PIN/khóa với cảnh báo 14/30 ngày; hướng dẫn mở app. Lưu ý ACTIVE không có nghĩa PIN/khóa còn dùng được.
- /my-receipts: GET /me/receipt-archives, phân trang offset/limit (limit 1–100), xem chi tiết chữ ký.
- Component dùng chung: StatusBadge cho mọi enum ở mục 6 (màu nhất quán, có nhãn tiếng Việt), CopyField, HashText, EpochTime, EmptyState, LoadingSkeleton.

Viết component test cho StatusBadge, EpochTime, HashText và ít nhất một test cho mỗi trang (render dữ liệu mock + trạng thái rỗng + lỗi 403).
Kết thúc: lint, typecheck, test, build; cập nhật PROGRESS.md.
```

---

## Phase 3 — Luồng Developer: upload, yêu cầu, rollback

```
Đọc WEB_ARCHITECTURE.md mục 3 (đoạn về form), 4 (APK và Yêu cầu), 5 (Phát hành, Hủy và rollback), 7.

1. Upload APK: chọn file .apk, kiểm tra <= 100 MiB, gửi raw octet-stream tới POST /artifacts?project_id=..., Idempotency-Key, thanh tiến trình (dùng XMLHttpRequest nếu cần progress). Hiển thị lỗi policy package/certificate từ backend. Không có ô nhập hash.
2. Tạo yêu cầu phát hành: form project (đã chọn), artifact, environment, device (lọc theo environment), approver, reason. Approver: nếu feature flag members bật thì dropdown từ GET /projects/{id}/members, loại chính mình và người không có role APPROVER; nếu tắt thì ô nhập UUID kèm cảnh báo. Tạo DRAFT (POST /release-requests).
3. Trên /requests/:id: Sửa draft (PUT với revision), Gửi duyệt (submit), Rút (withdraw), Gửi lại (resubmit khi APPROVED mà approval không còn effective). Nút chỉ hiện theo permissions.ts. 409 VERSION_CONFLICT -> refetch, hiện dialog "Dữ liệu đã thay đổi".
4. Rollback: từ history chọn deployment SUCCEEDED cũ -> form approver + reason -> POST /rollback-requests -> submit. Ghi chú rõ rollback APK không rollback database.
5. Mọi mutation dùng useIdempotentMutation: retry khi mất mạng giữ nguyên key/body; hiển thị nút "Thử lại" thay vì tự retry vô hạn.
6. Mock phải bắt: self-approval (SELF_APPROVAL_FORBIDDEN), revision cũ (VERSION_CONFLICT), sai trạng thái, APK vượt policy.
7. Test: form validation, gửi đúng header/body, giữ key khi retry, 422 gắn vào field, E2E developer tạo -> submit.

Kết thúc: lint, typecheck, test, build, test:e2e; cập nhật PROGRESS.md.
```

---

## Phase 4 — Approver, Operator và handoff sang app

```
Đọc WEB_ARCHITECTURE.md mục 2, 5 (toàn bộ), 6, 7. Nhớ: web KHÔNG nhập PIN, KHÔNG gọi bridge, KHÔNG tạo signing challenge.

1. /approvals/inbox: request PENDING_APPROVAL mà mình là approver được chỉ định (lọc client từ các project có role APPROVER). Mở chi tiết để xem nội dung.
2. Trên /requests/:id cho approver: nút Từ chối (reject, bắt buộc lý do). Nút "Ký duyệt trên app" mở HandoffPanel: hiển thị request_id lớn, nút copy, hướng dẫn từng bước mở app và đăng nhập đúng tài khoản; cảnh báo không chia sẻ token và challenge tạo trên web không dùng được ở app. Sau đó web poll approvals để thấy kết quả.
3. Nút "Hủy duyệt trên app" (khi approval ISSUED, chưa consumed) cũng là handoff.
4. /deployments cho Operator: chọn approval có effective=true, chọn runner -> POST /deployments/prepare (K) -> job PREPARED -> HandoffPanel với deployment_id để chạy trên app của CHÍNH operator đó. Poll GET /deployments/{id} 5 giây khi đang STARTED/PREPARED.
5. UNKNOWN: banner đỏ "Thiết bị đang khóa, cần đối soát cùng deploymentId"; không có nút tạo job mới cho thiết bị đó, không có nút sửa thành SUCCEEDED.
6. Admin: emergency revoke approval chưa consumed (bắt buộc lý do, dialog xác nhận), mark-unknown cho job STARTED/UNKNOWN (bắt buộc lý do).
7. Mock: mô phỏng app ký xong sau vài giây (endpoint mock nội bộ hoặc nút dev-only chỉ có trong mock mode, ẩn hoàn toàn khi build thật) để test polling; mô phỏng APPROVAL_CONSUMED, APPROVAL_REVOKED, DEVICE_BUSY, APPROVER_MISMATCH.
8. Test: approver không phải người được chỉ định không thấy nút; operator khác người prepare chỉ được xem; approval consumed không prepare được; E2E dev tạo -> approver (mock ký) -> operator prepare -> SUCCEEDED -> history có hash.

Kết thúc: lint, typecheck, test, build, test:e2e; cập nhật PROGRESS.md.
```

---

## Phase 5 — Quản trị

```
Đọc WEB_ARCHITECTURE.md mục 2, 3 (các route /admin), 4 (Tài khoản, APK và thiết bị, Registry thẻ), 5 (Quản trị thẻ), 8.

1. /admin/users: danh sách, tạo user (chỉ username/password — KHÔNG có checkbox cấp Admin), active/disable, không cho tự disable chính mình.
2. /admin/projects: tạo dự án, gán/gỡ role DEVELOPER/APPROVER/OPERATOR/AUDITOR cho user (một người nhiều role).
3. /admin/environments: APK policy (package_name, certificate_sha256), environments, devices (serial dạng emulator-N, validate), runner: tạo runner — token chỉ hiện MỘT lần trong dialog có copy và cảnh báo, không lưu vào state sau khi đóng; bind runner vào device. Danh sách runner chỉ khi flag runnerList bật.
4. /admin/cards: registry, chi tiết, public key các phiên bản, thu hồi (lý do), rotation-policy và pin-policy (1–365 ngày). Hiển thị tách biệt "Đã thu hồi trên hệ thống" và "Đã ghi vào thẻ" (chưa biết thì hiển thị chưa xác nhận). Cấp thẻ mới: chỉ hiển thị hướng dẫn thực hiện trên app Admin (không tạo enrollment trên web).
5. /admin/audit: GET /audit-events?limit=1..500, lọc client theo actor/entity/correlationId/thời gian.
6. Các nhu cầu ở mục 8 không có API (đổi mật khẩu, backup status, cấp is_admin): KHÔNG dựng nút gọi API giả; hiện ghi chú "chưa hỗ trợ".
7. Test permission: user không admin truy cập /admin/* bị chặn; token runner không xuất hiện lại sau khi đóng dialog.

Kết thúc: lint, typecheck, test, build, test:e2e; cập nhật PROGRESS.md.
```

---

## Phase 6 — Tính năng mở rộng (mock, sau feature flag)

```
Đọc WEB_ARCHITECTURE.md mục 10, 11, 12, 13. Toàn bộ API ở đây CHƯA CÓ: chỉ gọi qua src/api/endpoints/extended/, mock bằng MSW, mỗi màn hình kiểm tra feature flag tương ứng; flag tắt -> hiển thị "cần backend hỗ trợ", không hiện dữ liệu giả.

Làm lần lượt, mỗi mục xong thì chạy test:
A. /my-profile: employee_code, display_name, department, job_title, email, ảnh (lấy qua endpoint có kiểm quyền, render từ blob, không URL public), card_id chỉ đọc, profile_version, synced_at. Phân biệt bản thẻ và bản đồng bộ. Sửa hồ sơ thực hiện trên app (handoff). Thẻ V2 thiếu capability -> hiện CARD_UPGRADE_REQUIRED.
B. /my-quota: số dư đã đối soát + as_of, giao dịch chờ, sync_status; nếu có giao dịch PENDING_RECONCILIATION hiển thị "đã dùng trên thẻ, chờ đối soát". Khoản cấp chờ nhận -> HandoffPanel với grant_id. Lịch sử giao dịch có lọc + cursor pagination, xem bằng chứng (descriptorHash, chữ ký, counter...). Số dư/counter dùng string + BigInt.
C. /admin/quota-grants: chọn card/chủ thẻ, amount (số nguyên dương), reason, claim_expires_at; theo dõi trạng thái PENDING_ACCEPTANCE -> CLAIMING -> ACCEPTED / PENDING_RECONCILIATION / EXPIRED / CANCELLED; chỉ cho hủy khi chưa bắt đầu nhận (expected_version).
D. /requests/:id/compare: bản đang cài vs bản đề nghị (artifactId, package, version, size, SHA-256 file, SHA-256 cert, permissions_added/removed, policy warnings). Bản đầu tiên: "chưa có bản nền". COMPARISON_STALE -> tải lại. Ghi chú: quyền khai báo trong manifest ≠ quyền runtime đã cấp.
E. /requests/:id/verification: hiển thị từng kiểm tra độc lập (signature, descriptor match, artifact hash, quorum, card/key/PIN, approval status, project frozen) với pass/fail/lý do, checked_at, can_deploy. Descriptor/hash/chữ ký dạng copy được. Không có nút bỏ qua kiểm tra.
F. Duyệt hai người: form request dùng approver_ids theo required_approvals của environment; chặn chọn trùng người; tiến độ 0/2, 1/2, 2/2, PARTIALLY_APPROVED, hạn từng approval; prepare dùng approval_group_id; group không effective -> không cho prepare (QUORUM_NOT_MET, APPROVAL_GROUP_INVALID).
G. /admin/projects/:id/release-control: approval policy theo environment (1|2, expected_version); freeze/unfreeze bắt buộc lý do. Khi frozen: FrozenBanner trên mọi trang của project (người, thời điểm, lý do); vô hiệu hóa submit/resubmit/prepare; vẫn cho xem, upload, lưu draft. PROJECT_FROZEN từ backend -> refetch release-control.
H. Thêm vào mock các mã lỗi mới ở mục 13 và test hiển thị cho từng mã.

Kết thúc: lint, typecheck, test, build, test:e2e; cập nhật PROGRESS.md và API_ASSUMPTIONS.md.
```

---

## Phase 7 — Kiểm thử nghiệm thu và hoàn thiện

```
Đọc WEB_ARCHITECTURE.md mục 9 (đoạn nghiệm thu) và mục 15.

1. Viết Playwright E2E trên mock cho các ca nghiệm thu mà frontend kiểm tra được: chặn trái project; tự duyệt; Admin thiếu role; Operator khác người prepare; approval consumed/revoked/expired; revision cũ; mất phản hồi khi mutation (giữ idempotency key khi retry); backup 503; hết phiên 401; freeze chặn submit/prepare; duyệt đôi cùng user hai thẻ bị từ chối; group thiếu chữ ký không prepare được.
2. Với mỗi ca chặn, thêm test gọi HTTP trực tiếp lên mock (không qua nút) để chứng minh mock cũng chặn — mô phỏng đúng việc backend phải tự chặn.
3. Rà soát: grep toàn repo đảm bảo không có localStorage/sessionStorage cho token, không có "8765", không có ô nhập PIN, không có X-Bridge-Token, không có Number() trên sign_counter/version_code/balance.
4. Kiểm tra accessibility cơ bản (label form, focus, contrast), responsive tối thiểu 1280px và 768px.
5. Viết README.md: cách chạy mock/backend thật, tài khoản mock, feature flags, danh sách API còn thiếu cần backend.

Kết thúc: chạy toàn bộ lint, typecheck, test, build, test:e2e; báo cáo kết quả thật và danh sách việc còn mở.
```

---

## Phase 8 — Tích hợp với backend thật

```
Backend đã xong B10. Chạy docker compose, backend (seed-dev) và web ở chế độ backend thật (npm run dev).

1. Chạy lại gen:api; sửa mọi lỗi typecheck do OpenAPI khác giả định; với endpoint mở rộng đã có trong OpenAPI, chuyển từ src/api/endpoints/extended sang type generated, bật feature flag ở chế độ thật, xóa mục tương ứng khỏi docs/API_ASSUMPTIONS.md.
2. Viết Playwright E2E chạy với backend thật (project riêng, ví dụ test:e2e:real): dev1 upload APK fixture → tạo request → submit; trong test gọi tools/card_sim để appr1 ký (subprocess); web thấy APPROVED qua polling; op1 prepare trên web; gọi tools/runner_sim run; web thấy SUCCEEDED và hash trong history.
3. Thêm các ca chặn với backend thật: tự duyệt, Operator khác người prepare, freeze chặn prepare, duyệt đôi 1/2 không prepare được.
4. Ghi vào README.md cách chạy toàn hệ thống trên Windows (thứ tự lệnh).

Kết thúc: lint, typecheck, test, build, test:e2e, test:e2e:real; báo kết quả thật.
```

---

## Prompt R — Review sau mỗi phase (dán sau khi Codex báo xong)

```
Tự review lại phase vừa làm so với web/AGENTS.md và các mục liên quan trong WEB_ARCHITECTURE.md. Trả lời theo danh sách:
1. Có vi phạm quy tắc bắt buộc nào ở web/AGENTS.md mục 5 không? Chỉ ra file:dòng.
2. Quyền của từng nút có đi qua src/auth/permissions.ts không?
3. Mutation nào có Idempotency-Key, và retry có giữ key không?
4. Có chỗ nào hiển thị trạng thái thành công mà backend chưa xác nhận không?
5. Giả định API mới nào phát sinh, đã ghi vào docs/API_ASSUMPTIONS.md chưa?
6. Kết quả thật của lint, typecheck, test, build (dán output tóm tắt).
Sửa các vấn đề tìm được rồi báo lại.
```

---

## Khi backend vừa xuất OpenAPI mới (dùng giữa các phase)

```
contracts/backend.openapi.json vừa được cập nhật. Trong web/: chạy npm run gen:api, sửa mọi lỗi typecheck, cập nhật mock MSW cho khớp schema mới, chuyển các endpoint mở rộng đã có thật ra khỏi src/api/endpoints/extended và docs/API_ASSUMPTIONS.md. Liệt kê khác biệt, chạy lại toàn bộ test.
```
