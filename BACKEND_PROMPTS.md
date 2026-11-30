# Prompt giao việc cho Codex — backend ReleasePass

Cách dùng: chạy Codex ở **thư mục gốc** `SmartCard/`. Dán **từng prompt một** theo thứ tự. Chỉ sang phase sau khi phase trước pass `ruff/mypy/pytest`, đã xuất OpenAPI, và bạn đã chạy **Prompt R** (cuối file).

Thứ tự kết hợp với web (`WEB_PROMPTS.md`):

| Làm backend | Sau đó có thể làm web |
| --- | --- |
| B0–B1 | Web Phase 0–1 |
| B2–B3 | Web Phase 2–3 |
| B4–B6 | Web Phase 4–5 |
| B7–B9 | Web Phase 6 |
| B10 | Web Phase 7 + Phase 8 (tích hợp) |

**Chuẩn bị trước:** cài Docker Desktop (cho PostgreSQL), Python 3.12, `uv`, Node 20+. 3 APK mẫu đã có sẵn trong `backend/tests/fixtures/apk/` (xem `README.md` và `fixtures.json` ở đó; sinh lại bằng `python tools/apk_fixtures/build_fixtures.py`). Test phải đọc hash/cert từ `fixtures.json`, không hard-code, và không được xóa hay sửa các APK này.

---

## B0 — Khởi tạo backend và nền tảng chung

```
Đọc AGENTS.md, backend/AGENTS.md (toàn bộ) và WEB_ARCHITECTURE.md mục 1, 4, 7.

QUAN TRỌNG — nếu web đã làm trước: web/docs/API_ASSUMPTIONS.md là hợp đồng tạm mà frontend đang dùng. Ở MỌI phase backend, endpoint, tên field, kiểu, enum và mã lỗi phải khớp với file đó. Chỉ được lệch khi file đó trái với WEB_ARCHITECTURE.md hoặc backend/AGENTS.md mục 5–7; khi lệch, ghi vào docs/CONTRACT_DECISIONS.md mục "Khác với hợp đồng tạm của web" (endpoint, field, lý do) để web cập nhật sau.

1. Tạo docker-compose.yml ở gốc với service db (postgres:16, port 5432, volume), tạo 2 DB releasepass và releasepass_test.
2. Khởi tạo backend/ bằng uv theo đúng stack và cấu trúc thư mục ở backend/AGENTS.md. .env.example gồm DATABASE_URL, TEST_DATABASE_URL, APP_ENV, AUDIT_KEY, TOKEN_TTL_SECONDS, APPROVAL_TTL_SECONDS, APK_STORAGE_DIR, DEV_SEED_PASSWORD, MAX_APK_BYTES=104857600.
3. Nền tảng chung (chưa có nghiệp vụ):
   - config, db session, Alembic init
   - errors.py với định dạng lỗi và toàn bộ mã lỗi ở WEB_ARCHITECTURE.md mục 7 + mục 13 + các mã trong backend/AGENTS.md
   - middleware X-Correlation-ID, handler lỗi, ghi đè 422
   - service idempotency (bảng + dependency dùng cho router), đúng quy tắc backend/AGENTS.md mục 5.4
   - service audit với AES-GCM
   - cờ maintenance + 503 BACKUP_IN_PROGRESS cho mutation
   - GET /health
   - app/export_openapi.py ghi ../contracts/backend.openapi.json
4. Tạo docs/CONTRACT_DECISIONS.md: chép nguyên mục 7 của backend/AGENTS.md, và thêm mọi quyết định mới bạn đưa ra. Tạo docs/PROGRESS.md với mục Backend và Web.
5. Test: định dạng lỗi, correlation id, idempotency (replay cùng body, conflict khác body, thiếu key), maintenance 503, audit mã hóa/giải mã.

Kết thúc: ruff, mypy, pytest, export_openapi; báo kết quả thật.
```

---

## B1 — Tài khoản, phiên, dự án, membership

```
Đọc WEB_ARCHITECTURE.md mục 2, 4 (Tài khoản và tổ chức), 8 (dòng members), 13 (GET /projects/{project_id}/members); backend/AGENTS.md mục 5.3, 6, 10.

1. Models + migration: users (username unique, password argon2, active, is_admin), sessions (token_hash, user_id, expires_at, revoked_at), projects, memberships (project_id, user_id, role enum DEVELOPER|APPROVER|OPERATOR|AUDITOR, unique bộ ba), login_attempts.
2. Endpoint: POST /auth/login, POST /auth/logout, GET /me (id, username, is_admin, active, memberships[{project_id, project_name, role}]), GET/POST /users, POST /users/{id}/state (không tự disable, disable thì thu hồi mọi session), GET/POST /projects, POST /projects/{id}/members, DELETE /projects/{id}/members/{user_id}/{role}, GET /projects/{id}/members (chỉ user active: id, username, display_name nếu có, roles — không email/ảnh).
3. security/permissions.py đúng backend/AGENTS.md mục 6.
4. app.cli: seed-dev (đúng danh sách mục 10), create-admin, maintenance on/off.
5. Test HTTP trực tiếp: login sai, rate limit 429 + Retry-After, token hết hạn, logout làm token chết, user bị disable, admin không tự disable, non-admin gọi /users bị 403, đọc project không phải thành viên bị 403, admin không có membership vẫn đọc được project nhưng không có role.

Kết thúc: ruff, mypy, pytest, export_openapi; cập nhật PROGRESS.md.
```

---

## B2 — APK policy, môi trường, thiết bị, runner, kho APK

```
Đọc WEB_ARCHITECTURE.md mục 4 (APK và thiết bị), 8 (runner), 11 (phần APK do backend phân tích).

1. Models: apk_policies (project_id, package_name, certificate_sha256, version), environments, devices (serial ^emulator-\d+$, runner_id), runners (name, token_hash, active, created_at, last_seen_at), artifacts (project_id, sha256 unique trong project, size, package_name, version_name, version_code string, certificate_sha256, permissions jsonb, min_sdk, target_sdk, uploaded_by, created_at).
2. Interface ApkInspector + AndroguardApkInspector: kiểm tra là APK đơn, đúng 1 signer, lấy package/version/cert SHA-256/permissions khai báo. FakeApkInspector cho test.
3. POST /artifacts?project_id= nhận raw application/octet-stream (stream ra file tạm, tính SHA-256, giới hạn MAX_APK_BYTES → 413 APK_TOO_LARGE), kiểm tra policy (APK_POLICY_MISMATCH), lưu storage/apk/<sha256>.apk, K. GET /artifacts, GET /artifacts/{id}, GET /artifacts/{id}/download.
4. PUT/GET apk-policy, POST/GET environments (K), POST/GET devices (K), POST /runners (K, token trả rõ 1 lần), POST /devices/{id}/runner (không đổi khi device đang có job PREPARED/STARTED/UNKNOWN → 409 DEVICE_BUSY). Thêm GET /runners, POST /runners/{id}/disable, POST /runners/{id}/rotate-token (Admin) theo mục 8.
5. Test: upload đúng/sai policy, quá lớn, không phải APK, trùng SHA-256 trả artifact cũ, quyền Developer (Admin thiếu Developer bị 403), runner token không xuất hiện trong GET /runners, serial sai định dạng 422. Test APK thật dùng tests/fixtures/apk nếu có, không thì skip có lý do.

Kết thúc: ruff, mypy, pytest, export_openapi; cập nhật PROGRESS.md.
```

---

## B3 — Yêu cầu phát hành và rollback

```
Đọc WEB_ARCHITECTURE.md mục 2, 3 (đoạn form), 4 (Yêu cầu và phê duyệt), 5 (Phát hành, Hủy và rollback), 6.

1. Models: release_requests (project_id, action RELEASE|ROLLBACK, artifact_id, environment_id, device_id, approver_id, requester_id, reason, status, revision int, target_deployment_id, base_deployment_id, release_id, timestamps), request_events (lịch sử chuyển trạng thái).
2. State machine trong services/requests.py: DRAFT → PENDING_APPROVAL → APPROVED | REJECTED | WITHDRAWN; APPROVED mà approval không còn effective → resubmit tăng revision về PENDING_APPROVAL. Chuyển trạng thái không hợp lệ → 409 INVALID_STATE.
3. Endpoint: POST/GET /release-requests (GET bắt buộc project_id), GET/PUT /release-requests/{id}, submit, withdraw, reject, resubmit, POST /rollback-requests — tất cả có K và revision đúng mục 4. Backend tự đặt requester_id, release_id, lấy hash từ artifact; artifact/device/environment phải cùng project; device phải thuộc environment.
4. Rollback: target deployment phải SUCCEEDED, cùng project, không phải bản hiện hành, kiểm tra phiên bản nền (ghi quy tắc chọn trong CONTRACT_DECISIONS.md).
5. Test HTTP trực tiếp: tự chọn mình làm approver, approver không có role APPROVER, không phải chủ request thì không sửa, sửa khi không DRAFT, revision cũ 409, reject bởi người không được chỉ định 403, project khác 403, retry idempotent không tạo 2 request.

Kết thúc: ruff, mypy, pytest, export_openapi; cập nhật PROGRESS.md.
```

---

## B4 — Registry thẻ, hồ sơ, biên nhận và card_sim

```
Đọc WEB_ARCHITECTURE.md mục 2 (dòng thẻ), 4 (Registry thẻ và chính sách), 5 (Quản trị thẻ), 6 (dòng Thẻ); backend/AGENTS.md mục 7 (Enrollment, Receipt archive, Đổi PIN) và mục 8.

1. Models: cards (card_id, owner_id, status ACTIVE|REVOKED, revoked_reason, revoked_at, revocation_synced_to_card_at, key_validity_days, pin_validity_days, pin_changed_at, last_sign_counter string), card_keys (card_id, key_version, public_key_hex, fingerprint, valid_from, expires_at), enrollments, profiles (display_name, employee_code, email, department, profile_version, synced_at), receipts.
2. Endpoint đúng mục 4: GET /cards, GET /cards/{id}, key-notices, pin-notices (cảnh báo trước 30/14 ngày), GET /cards/{id}/keys, revoke, rotation-policy, pin-policy (1–365), POST /cards/enrollments, POST /cards/enrollments/{id}/complete, GET /me/profile, GET /me/receipt-archives, GET /cards/{id}/receipt-archives; thêm POST /cards/{id}/receipt-archives, POST /cards/{id}/pin-events, POST /cards/{id}/revocation-sync theo CONTRACT_DECISIONS. Trả key_status và pin_status riêng với card status.
3. Chỉ enroll cho user có role APPROVER ở ít nhất 1 project; mỗi user tối đa 1 thẻ ACTIVE. Tăng chu kỳ không làm sống lại hạn đã hết.
4. tools/card_sim: lệnh login, enroll (Admin tạo enrollment rồi card_sim sinh khóa P-256 và complete), show, archive, change-pin. Khóa riêng lưu trong tools/card_sim/.cards/ (gitignore).
5. Test: user thường không đọc thẻ người khác, Auditor không đọc registry thẻ, complete enrollment bởi Admin khác bị chặn, proof sai bị từ chối, receipt chữ ký sai bị từ chối, PIN event không reset counter.

Kết thúc: ruff, mypy, pytest, export_openapi; cập nhật PROGRESS.md.
```

---

## B5 — Signing challenge, approval, hủy duyệt

```
Đọc WEB_ARCHITECTURE.md mục 4 (signing-challenges, revocation-challenges, approvals), 5, 6 (Approval), 7; backend/AGENTS.md mục 7 (Descriptor, Chữ ký thẻ, Signing challenge, Approval).

1. Models: signing_challenges (request_id, revision, action, card_id, key_version, session_id, nonce, descriptor_json, descriptor_hash, expires_at, completed_at), approvals (request_id, revision, approver_id, card_id, key_version, descriptor_hash, sign_counter, signature_hex, status ISSUED|CONSUMED|REVOKED|EXPIRED|INVALIDATED, issued_at, expires_at, revoked_reason, revoked_by), revocations.
2. Endpoint: POST /release-requests/{id}/signing-challenges (approver được chỉ định, đúng thẻ của mình, request PENDING_APPROVAL, revision đúng), GET /signing-challenges/{id} (đúng phiên), POST /signing-challenges/{id}/complete (đúng phiên, chưa hết hạn, chữ ký hợp lệ, counter tăng) → tạo approval ISSUED, request APPROVED; POST /approvals/{id}/revocation-challenges (action REVOKE_APPROVAL, complete → approval REVOKED); GET /approvals/{id}, GET /release-requests/{id}/approvals; POST /approvals/{id}/emergency-revoke (Admin, lý do, không hủy approval CONSUMED). Trường effective + effective_reasons tính khi đọc.
3. Sửa request (PUT/resubmit) làm approval cũ INVALIDATED.
4. card_sim: sign-challenge <challenge_id> và revoke-approval <approval_id> — đăng nhập bằng tài khoản approver, tạo challenge, in descriptor cho người dùng xem, hỏi xác nhận, ký, complete.
5. Test HTTP trực tiếp: challenge tạo bằng phiên A, complete bằng phiên B (cùng user) bị 403; chữ ký sai; counter không tăng; challenge hết hạn; ký lại challenge đã complete; Admin không có APPROVER không tạo được challenge; thẻ revoked / khóa hết hạn / PIN hết hạn; descriptor bị sửa một byte → chữ ký không hợp lệ.

Kết thúc: ruff, mypy, pytest, export_openapi; cập nhật PROGRESS.md.
```

---

## B6 — Triển khai, runner API, lịch sử, audit và runner_sim

```
Đọc WEB_ARCHITECTURE.md mục 4 (Triển khai và lịch sử), 5 (bước 5–6), 6 (Job), 7; backend/AGENTS.md mục 7 (Runner API) và mục 8.

1. Model deployments (approval_id, request_id, device_id, runner_id, prepared_by, status PREPARED|STARTED|SUCCEEDED|FAILED|UNKNOWN|CANCELLED, installed_sha256, observed_version_code, timestamps, reason).
2. POST /deployments/prepare (Operator, approval effective, runner bind với device, device không có job STARTED/UNKNOWN), GET /deployments/{id}, GET /devices/{id}/deployments (current_deployment_id + jobs), POST /deployments/{id}/mark-unknown (Admin, chỉ STARTED/UNKNOWN, lý do).
3. Runner API đúng backend/AGENTS.md mục 7: bundle, artifact, commit (atomic STARTED + CONSUMED, khóa dòng device/approval/project), report. Job STARTED quá thời gian chờ (cấu hình) mà không có report → UNKNOWN, giữ khóa device.
4. GET /projects/{id}/history (requests, approvals, deployments, revocations), GET /projects/{id}/history.csv, GET /audit-events?limit=1..500 (Admin, giải mã payload).
5. tools/runner_sim: run <deployment_id> --runner-token-file ... --operator-user ... với --simulate ok|failed|timeout|tampered (tampered: sửa 1 byte APK tải về → runner phải từ chối trước commit).
6. Test HTTP trực tiếp và đồng thời: Operator khác người prepare commit bị 403; runner không bind device bị 403; approval đã CONSUMED không prepare/commit được; 2 commit đồng thời cùng approval chỉ 1 thành công; device UNKNOWN chặn prepare mới; report sau khi đã SUCCEEDED bị 409; CSV chỉ chứa project được phép.
7. Viết script E2E scripts/e2e_happy_path.py chạy toàn luồng: seed → dev1 upload → tạo request → submit → card_sim ký bằng appr1 → op1 prepare → runner_sim run → history có hash.

Kết thúc: ruff, mypy, pytest, export_openapi, chạy e2e_happy_path; cập nhật PROGRESS.md.
```

---

## B7 — Duyệt hai người và khóa phát hành dự án

```
Đọc WEB_ARCHITECTURE.md mục 12 và 13 (approval-policy, release-control, freeze/unfreeze, approval-group, phần "phiên bản hợp đồng mới").

1. Models: approval_policies (project_id, environment_id, required_approvals 1|2, version), release_controls (project_id, frozen, version, reason, changed_by, changed_at), approval_groups (request_id, revision, required_count, policy_hash, status), liên kết approval → group.
2. Hợp đồng v2 (ghi rõ trong CONTRACT_DECISIONS.md cách phân biệt v1/v2, ví dụ path /v2/... hoặc trường bắt buộc): create/update request nhận approver_ids; backend chụp policy + danh sách approver khi submit; descriptor thêm policy_hash, approval_group_id. Request cần 2 mà gọi API cũ với approver_id hoặc prepare bằng approval_id → 409 QUORUM_NOT_MET / APPROVAL_GROUP_INVALID.
3. Hai approver phải khác user VÀ khác card; một người từ chối kết thúc vòng; trạng thái PARTIALLY_APPROVED; một chữ ký bị hủy/hết hạn/mất quyền → group không effective. Prepare v2 nhận approval_group_id; commit tiêu thụ group + mọi approval thành viên trong 1 transaction.
4. Freeze: chặn submit/resubmit, tạo/complete challenge duyệt, tạo group, prepare, commit (PROJECT_FROZEN); khi freeze hủy challenge/group/approval chưa dùng và job PREPARED; vẫn cho đọc, upload, lưu draft, hủy duyệt, thu hồi thẻ, report job STARTED. Unfreeze không hồi sinh gì.
5. Test đúng danh sách cuối mục 15 phần duyệt đôi và freeze, gồm test đồng thời freeze vs commit.

Kết thúc: ruff, mypy, pytest, export_openapi; cập nhật PROGRESS.md.
```

---

## B8 — So sánh APK và kiểm chứng

```
Đọc WEB_ARCHITECTURE.md mục 11 và 13 (comparison, verification, verification-tests, thay đổi challenge).

1. GET /release-requests/{id}/comparison: bản nền = deployment SUCCEEDED hiện hành của device (hoặc null nếu lần đầu), bản đề nghị; package, version, size, SHA-256 file, SHA-256 cert, permissions_added/removed (từ dữ liệu ApkInspector đã lưu), policy_warnings, comparison_version (hash của base_deployment_id + artifact_sha256 + request_id + revision + policy_version).
2. Challenge nhận comparison_version + comparison_ack=true; sai/cũ → 409 COMPARISON_STALE; descriptor thêm comparison_version.
3. GET /release-requests/{id}/verification: các kiểm tra độc lập (signature_valid theo public key lịch sử, descriptor_matches_request, artifact_hash_valid — tính lại SHA-256 từ file trong kho, quorum_met, card_key_pin_valid, approval_status, project_frozen), mỗi mục {ok, reason}, checked_at, can_deploy.
4. POST /release-requests/{id}/verification-tests: chỉ khi APP_ENV=dev/lab; nhận raw APK bản sao, so hash với nội dung đã ký, không lưu đè artifact, không tạo quyền cài; bản bị sửa → artifact_hash_valid=false, can_deploy=false.
5. Test: lần phát hành đầu không có base; quyền thêm/bớt đúng với fixture app-v1 → app-v2; rollback so với bản đang cài; APK bị sửa bị chặn.

Kết thúc: ruff, mypy, pytest, export_openapi; cập nhật PROGRESS.md.
```

---

## B9 — Hồ sơ mở rộng và hạn mức ký duyệt

```
Đọc WEB_ARCHITECTURE.md mục 10 (toàn bộ), 13 (quota, quota-grants, quota-transactions, profile mở rộng, luồng grant, mã lỗi mới), 15 (phase 2, 3 và các ca nghiệm thu hạn mức).

1. Hồ sơ: thêm job_title, photo (JPEG/PNG ≤ 32 KiB, cạnh dài ≤ 256 px, xóa metadata, lưu mã hóa AES-GCM), photo_sha256, profile_version, synced_at. GET /me/profile mở rộng; GET /me/profile/photo và GET /cards/{id}/profile/photo trả bytes có kiểm quyền (chủ thẻ/Admin). employee_code và card_id chỉ đọc. Ảnh lỗi/quá lớn → PHOTO_TOO_LARGE / VALIDATION_ERROR.
2. Hạn mức (đơn vị là lượt ký): ledger quota_transactions (GRANT_RECEIVED | APPROVAL_SPENT, đầy đủ trường mục 10 "Lịch sử hạn mức"), quota_grants với trạng thái PENDING_ACCEPTANCE → CLAIMING → ACCEPTED | PENDING_RECONCILIATION | EXPIRED | CANCELLED. Số dư không bao giờ âm; mọi số là string.
3. Endpoint đúng bảng mục 13: /me/quota, /cards/{id}/quota, quota-grants (create/list/cancel), /me/quota-transactions, /projects/{id}/quota-transactions (ẩn tổng số dư), /cards/{id}/quota-transactions. Luồng nhận: claim challenge + ticket do backend ký + receipt ECC của thẻ (định nghĩa định dạng trong CONTRACT_DECISIONS.md).
4. Mỗi chữ ký RELEASE/ROLLBACK mới trừ 1 (receipt kèm số dư trước/sau + counter); retry cùng challenge không trừ thêm; REVOKE_APPROVAL, đổi PIN, archive, hồ sơ không trừ; số dư 0 → QUOTA_INSUFFICIENT cho ký duyệt nhưng không chặn hủy/đổi PIN.
5. card_sim: claim-grant <grant_id>; card_sim giữ số dư trong file và ký receipt; sign-challenge trừ số dư.
6. Test đúng các ca nghiệm thu mục 15: sai chủ/sai thẻ, grant hết hạn/hủy/replay, mất phản hồi nhận/ký đối soát không cộng/trừ 2 lần, 2 lệnh ký đồng thời khi số dư 1 chỉ 1 thành công, archive/đổi PIN không tăng số dư hay reset counter.

Kết thúc: ruff, mypy, pytest, export_openapi; cập nhật PROGRESS.md.
```

---

## B10 — Nghiệm thu, hardening, backup, tài liệu

```
Đọc WEB_ARCHITECTURE.md mục 9 (đoạn nghiệm thu) và 15.

1. Rà lại toàn bộ ca nghiệm thu mục 9 và 15: mỗi ca có ít nhất một test HTTP trực tiếp. Lập bảng trong docs/ACCEPTANCE.md: ca → tên test → trạng thái.
2. Hardening: grep đảm bảo không log password/token/PIN; mọi mutation có audit; mọi endpoint K có idempotency; mọi endpoint có kiểm quyền (viết test tự động duyệt toàn bộ route trong app.routes, gọi không token phải 401, trừ /auth/login và /health).
3. scripts/backup.ps1 và scripts/restore.ps1: bật maintenance → pg_dump → sao lưu storage/apk và file cấu hình (không gồm .env bí mật nếu chưa mã hóa) → tắt maintenance. Restore xong thì đánh dấu cần đối soát hạn mức/counter (chặn giao dịch mới cho đến khi Admin xác nhận), đúng ý mục 15.
4. README.md ở backend: cài đặt trên Windows, chạy, seed, dùng card_sim/runner_sim, chạy e2e, danh sách quyết định thiết kế cần đối chiếu khi có applet/bridge thật.

Kết thúc: ruff, mypy, pytest, export_openapi, e2e_happy_path; báo kết quả thật và danh sách việc còn mở.
```

---

## Prompt R — Review sau mỗi phase backend

```
Tự review phase vừa làm so với backend/AGENTS.md và các mục liên quan trong WEB_ARCHITECTURE.md:
1. Endpoint mới nào thiếu kiểm quyền, thiếu Idempotency-Key, thiếu revision/expected_version, thiếu audit? Chỉ ra file:dòng.
2. Chỗ nào thay đổi trạng thái không khóa dòng (FOR UPDATE) mà có thể bị race?
3. Có chỗ nào log hoặc trả ra password, token, PIN, private key không?
4. Mỗi quy tắc chặn trong phase này đã có test HTTP trực tiếp chưa? Liệt kê ca còn thiếu.
5. Số lớn có trả dạng string và thời gian dạng epoch giây không?
6. Quyết định thiết kế mới đã ghi vào docs/CONTRACT_DECISIONS.md chưa?
7. Kết quả thật của ruff, mypy, pytest; OpenAPI đã xuất lại chưa?
Sửa các vấn đề tìm được rồi báo lại.
```
