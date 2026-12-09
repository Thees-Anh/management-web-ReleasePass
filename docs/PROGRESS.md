# Tiến độ ReleasePass

## Backend

- B0 — Hoàn thành nền tảng FastAPI, migration PostgreSQL, định dạng lỗi, correlation ID, idempotency, audit AES-GCM, bảo trì và `GET /health`.
- Kiểm tra B0 — Ruff và mypy pass. Pytest 8/8 trên PostgreSQL 16.16 thật. Alembic upgrade/check, CLI bảo trì và xuất OpenAPI đều pass.
- Docker Compose đọc cấu hình thành công. Docker Desktop trả lỗi 500 khi khởi động dịch vụ, nên các kiểm tra database chạy trên PostgreSQL 16.16 tạm trên loopback.
- B1 — Đã triển khai tài khoản, phiên, dự án, membership, phân quyền và CLI. Ruff, mypy, 12 test PostgreSQL 16, Alembic và OpenAPI đều pass.
- B2 — Đã triển khai chính sách và kho APK, môi trường, thiết bị, runner và dữ liệu seed. Ruff, mypy, 13 test PostgreSQL 16, Alembic và OpenAPI đều pass.
- B3 — Đã triển khai bản nháp, gửi duyệt, rút, từ chối, gửi lại và tạo rollback. Ruff, mypy, 14 test PostgreSQL 16, Alembic và OpenAPI đều pass. Kiểm tra hiệu lực approval sẽ nối vào B5.

- B4 — Đã triển khai registry, enrollment P-256, hạn khóa/PIN, hồ sơ, biên nhận và card_sim. Ruff, mypy, 15 test PostgreSQL 16, Alembic và OpenAPI đều pass.

- B5 — Đã triển khai challenge theo phiên, chữ ký P-256, counter, approval effective, hủy và resubmit có kiểm tra hiệu lực. Ruff, mypy, 19 test PostgreSQL 16, Alembic và OpenAPI đều pass.
- B6 — Đã triển khai prepare, runner commit/report, timeout UNKNOWN, history, CSV và audit. Test HTTP xác minh quyền Operator/runner và tranh chấp commit. E2E qua hai simulator thành công.
- B7 — Đã triển khai API v2, snapshot chính sách, duyệt đôi, approval group và khóa phát hành. Test tranh chấp freeze/commit pass.
- B8 — Đã triển khai so sánh APK, xác nhận bản so sánh trong challenge và kiểm chứng độc lập. Test APK sửa, rollback và chênh lệch permission pass.
- B9 — Đã triển khai hồ sơ/ảnh mã hóa, claim ticket, ledger, receipt và đối soát. Test retry, grant sai chủ/thẻ, receipt đến muộn và quota đồng thời pass.
- B10 — Đã bổ sung kiểm tra xác thực toàn bộ route, chống dùng lại counter, giới hạn receipt, backup/restore và tài liệu Windows. Ruff, mypy, 30 test PostgreSQL 16, Alembic upgrade/check và export OpenAPI pass. Xem docs/ACCEPTANCE.md cho kết quả E2E và các ca còn mở.
- Sửa sau review — Disable runner không còn khóa vĩnh viễn thiết bị có job STARTED/UNKNOWN và hủy job PREPARED của runner. Upload lại APK trùng hash không ghi đè tệp đang mở. Ruff, mypy, 31 test PostgreSQL 16 và export OpenAPI pass.

- BE1 (3 vai trò) — Thu gọn membership còn DEVELOPER và APPROVER. Migration `0013_three_roles` gộp OPERATOR và ghi audit mã hóa khi xóa AUDITOR. Seed dev theo ROLE_SPEC_3 mục 9. Các guard triển khai kiểm tra APPROVER trong giai đoạn chờ BE2.
- Kiểm tra BE1 — Ruff và mypy pass. Pytest 33/33 trên PostgreSQL `releasepass_test`, có kiểm thử upgrade/downgrade dữ liệu cũ, lỗi 422 và seed. Đã xuất lại OpenAPI.

- BE2 (3 vai trò) — Tập trung quyền vào `app/security/policy.py`. `/me` trả vai trò và capability theo dự án cùng quyền hệ thống của Admin, giữ `memberships` để tương thích. Prepare v1/v2 và runner commit kiểm lại quyền, approval, khóa phát hành và đối soát hạn mức trong giao dịch có khóa. Runner commit yêu cầu đúng người prepare còn APPROVER và đang hoạt động.
- Kiểm tra BE2 — Ruff và mypy pass. Pytest trên PostgreSQL `releasepass_test` có 229 test pass, gồm toàn bộ 33 test cũ, ma trận HTTP cho bảy tài khoản seed và các kịch bản nghiệm thu quyền 1–5. Có 7 ca `xfail` do endpoint archive APK thuộc BE3 và một cảnh báo deprecation từ Starlette TestClient. Đã xuất và kiểm tra hợp đồng OpenAPI.

## Web

- W1 (08/12/2026) — Sinh lại type từ OpenAPI. Menu và quyền dùng capability theo dự án đang chọn và capability toàn hệ thống. Bộ chuyển dự án hiển thị vai trò, làm mới cache và đóng ngữ cảnh ký/chọn APK. Form thành viên hiển thị dự án đích và hai lựa chọn Developer/Approver.
- W1 — MSW dùng bảy tài khoản theo ROLE_SPEC_3 và mô phỏng 403 khi tự duyệt, tự triển khai hoặc chạy sai người chuẩn bị. Menu có deep link Đổi PIN và Biên nhận dưới Thẻ của tôi. Trang Đổi PIN tiếp tục hướng dẫn thao tác trong app ReleasePass.
- Kiểm tra W1 — gen:api, lint, typecheck, build đạt. Vitest 73/73 trong 11 tệp, gồm 7 snapshot menu. Rollup báo cảnh báo về chú thích trong Zod. Playwright mock trên Edge đạt 36/39 ở lượt đầu, ba ca còn lại đạt khi chạy lại, trong đó ca quorum cần cập nhật tên mục Giám sát triển khai. Chromium mặc định chưa có binary. Chưa chạy E2E với backend thật.

- Phase 0 — Hoàn thành nền tảng React 18, TypeScript strict, Vite, Tailwind và shadcn/ui. Cấu hình router, TanStack Query, form, MSW, test và proxy `/api`.
- OpenAPI B0 chỉ có health và schema lỗi. Đã sinh type và ghi hợp đồng tạm cho các endpoint nghiệp vụ trong `web/docs/API_ASSUMPTIONS.md`. Mock Phase 0 có health.
- Đã áp dụng UI UX Pro Max 2.15.0 cho token nền và ghi hướng thiết kế trong `web/docs/DESIGN_SYSTEM.md`. `clsx`, `tailwind-merge` và `class-variance-authority` hỗ trợ quy ước component shadcn/ui.
- Kiểm tra — gen:api, lint, typecheck, build pass. Vitest 9/9. Playwright 1/1 với Microsoft Edge có sẵn.
- Phase 1 — Hoàn thành đăng nhập, đăng xuất, phiên bộ nhớ, điều hướng và phân quyền, dashboard theo dự án, lỗi có mã tra cứu và banner bảo trì. MSW có đủ tám tài khoản seed. Các màn hình nghiệp vụ sau Phase 1 có route và trang chờ.
- Giả định Phase 1 — Dashboard tổng hợp từ các API danh sách. Phiên và bộ đếm đăng nhập sai của MSW nằm trong bộ nhớ trang.
- Kiểm tra Phase 1 — lint, typecheck và build pass. Vitest 23/23, Playwright 12/12 trên Microsoft Edge.
- Phase 2 — Hoàn thành bảy màn hình chỉ đọc: kho APK, danh sách và chi tiết yêu cầu, triển khai, lịch sử và rollback, thẻ, biên nhận. Dùng API qua MSW, dữ liệu APK fixture trong repo và tải tệp qua Bearer.
- Giả định Phase 2 — Lịch sử chi tiết dùng các mốc thời gian từ API hiện có. Dữ liệu chuyển trạng thái từng bước cần hợp đồng request events. Triển khai poll mỗi 10 giây khi tab hiển thị.
- Kiểm tra Phase 2 — lint, typecheck và build pass. Vitest 50/50, có dữ liệu, trạng thái rỗng và 403 cho cả bảy màn hình. Playwright 13/13 trên Microsoft Edge, kiểm tra tải APK đúng SHA-256 và CSV có Bearer.
- Phase 3 — Hoàn thành upload APK có tiến trình, tạo/sửa bản nháp, gửi duyệt, rút, gửi lại và tạo rollback từ lượt triển khai cũ. Retry thủ công giữ key và body. Lỗi 422 gắn vào trường, conflict revision tải lại và mở dialog.
- Giả định Phase 3 — MSW chỉ nhận các APK fixture hợp lệ, dữ liệu ghi và bản ghi replay sống trong bộ nhớ trang. Rollback kiểm tra lượt đã cài hiện hành của cùng thiết bị. Xem web/docs/API_ASSUMPTIONS.md.
- Kiểm tra Phase 3 — lint, typecheck và build pass. Vitest 53/53. Playwright 17/17 trên Microsoft Edge, gồm upload và lỗi policy, tạo/gửi/rút, rollback, 422, revision cũ, chặn tự duyệt và replay.
- Phase 4 — Hoàn thành hàng chờ Approver, từ chối có lý do, handoff ký/hủy duyệt và triển khai, prepare có Idempotency-Key, polling theo phiên và trạng thái, hủy duyệt khẩn cấp và đánh dấu UNKNOWN. Job UNKNOWN khóa prepare và giữ đúng mã để đối soát.
- Giả định Phase 4 — Operator chọn runner đã gán cho thiết bị. Mô phỏng app chỉ có trong dev mock, dữ liệu được giữ trong tab khi đổi tài khoản. Hợp đồng ghi ở web/docs/API_ASSUMPTIONS.md.
- Kiểm tra Phase 4 — lint, typecheck và build pass. Vitest 54/54, Playwright 20/20 trên Microsoft Edge. Đã kiểm tra luồng từ Developer đến triển khai thành công có hash trong lịch sử và bản build thường không chứa simulator.
- Phase 5 — Hoàn thành quản trị người dùng, dự án và vai trò, APK policy, môi trường/thiết bị/runner, registry thẻ và audit. Token runner chỉ hiển thị trong dialog tạo mới. Trạng thái thu hồi hệ thống và đồng bộ thẻ hiển thị riêng.
- Giả định Phase 5 — Thành viên và runner dùng feature flag theo hợp đồng tạm. Mock audit ghi sự kiện quản trị và loại bỏ thông tin đăng nhập. Đổi mật khẩu, cấp is_admin và trạng thái sao lưu có ghi chú chưa hỗ trợ.
- Kiểm tra Phase 5 — lint, typecheck và build pass. Vitest 54/54, Playwright 24/24 trên Microsoft Edge. Test xác nhận chặn non-admin ở cả route và API, bảo vệ tài khoản hiện tại và xóa token khỏi dialog sau khi đóng.
- Phase 6 — Hoàn thành hồ sơ và ảnh qua API có kiểm quyền, hạn mức và ledger, cấp/hủy khoản cấp, so sánh APK, kiểm chứng độc lập, duyệt đôi và khóa phát hành theo dự án. Các màn hình mở rộng chạy MSW theo feature flag.
- Giả định Phase 6 — Duyệt đôi dùng /v2 và approval_group_id, luồng một người giữ hợp đồng hiện hành. Mock dùng bằng chứng ký giả lập và kiểm tra SHA-256 trên byte của APK mẫu. Hợp đồng tạm cập nhật tại web/docs/API_ASSUMPTIONS.md.
- Kiểm tra Phase 6 — lint, typecheck và build pass. Vitest 66/66, gồm đủ 11 lỗi mở rộng và ca tắt flag. Playwright 31/31 trên Edge, gồm ảnh blob, hạn mức, khoản cấp, kiểm chứng bản sao, 0/2 đến 2/2 và freeze/unfreeze.
- Phase 7 — Hoàn thành nghiệm thu web với MSW qua giao diện và HTTP trực tiếp. Đã kiểm tra quyền dự án, trạng thái duyệt, revision, retry giữ key/body sau khi mất phản hồi, sao lưu 503, hết phiên 401, freeze, duyệt đôi, kiểm chứng APK và hạn mức. Đã sửa cuộn ngang ở bảng APK tại 768px và thứ tự kiểm tra quyền, freeze, trạng thái khi mock app chạy lượt triển khai.
- Kiểm tra Phase 7 — Lint, typecheck và build thành công. Vitest 66/66, Playwright 40/40 trên Microsoft Edge. Kiểm tra nhãn, focus bàn phím, tương phản nút đăng nhập và bố cục ở 768px, 1280px. Rà soát mã web và bundle production về lưu token, bridge, ô nhập PIN và chuyển đổi số nguyên lớn.
- Phase 8 — Đã sinh lại type OpenAPI B10, chuyển endpoint đã công bố khỏi nhóm giả định, bật tính năng mở rộng với backend thật và polling trạng thái chờ duyệt qua API. Chế độ lab kiểm chứng APK bản sao có cờ VITE_VERIFICATION_LAB.
- Kiểm tra Phase 8 — gen:api, lint, typecheck, build pass. Vitest 66/66, Playwright mock 40/40 và Playwright thật 2/2 trên Microsoft Edge. Suite thật chạy FastAPI, PostgreSQL 16 và hai simulator trên schema riêng, xác minh SHA-256 trong lịch sử và chặn tự duyệt, Operator sai, freeze và duyệt đôi 1/2.
- Giao diện — Đổi theme sang sidebar tối, màu nhấn vàng đồng và nền kem theo mockup đã duyệt. Thêm font Be Vietnam Pro tự host qua @fontsource/be-vietnam-pro (OFL) để hiển thị đủ dấu tiếng Việt mà không gọi Google Fonts. Tổng quan có 4 chỉ số, biểu đồ lượt cài hoàn tất 7/30 ngày và donut trạng thái yêu cầu, tất cả tính từ API hiện có. Không thêm ô PIN hay ký trên web, bước ký vẫn là handoff sang app.
- Kiểm tra giao diện — lint, typecheck và build pass. Vitest 66/66, Playwright mock 40/40 trên Microsoft Edge.
- Việc còn mở — Nghiệm thu với applet, bridge, runner và Emulator thật, gồm archive trước lần ký 33, mất nguồn và đối soát sau restore.

## 3 role — mốc xuất phát

### Kết quả lệnh

Chạy ngoài sandbox Codex ngày 08/12/2026, PostgreSQL 16 qua `docker compose` (cổng 5432), nhánh `three-roles`.

| Phạm vi | Lệnh | Kết quả |
| --- | --- | --- |
| Backend | `uv sync` | Đạt (70 package) |
| Backend | `uv run alembic upgrade head` | Đạt, revision `0012 (head)` |
| Backend | `uv run ruff check .` | Đạt |
| Backend | `uv run mypy app` | Đạt, 59 file |
| Backend | `uv run pytest` | 31 passed, 1 warning (57,6 s) |
| Web | `npm run lint` | Đạt |
| Web | `npm run typecheck` | Đạt |
| Web | `npm test` | 10 file, 66/66 passed |

Ghi chú môi trường: trong sandbox `workspace-write` của Codex trên Windows, `uv` không đọc được Python 3.12 do uv quản lý tại `%APPDATA%\uv\python` (OS error 5) và không ghi được cache tại `%LOCALAPPDATA%\uv\cache`. Cache đặt tại `.cache/` trong repo (đã gitignore); Python vẫn cần chạy Codex với quyền đọc thư mục đó.

### Tham chiếu vai trò cũ

Có 22 dòng trong mã nguồn, migration, test, mock và kiểu sinh từ OpenAPI. Không có kết quả trong `tools/`.

- `backend/app/cli.py:30`
- `backend/app/cli.py:31`
- `backend/app/models/accounts.py:17`
- `backend/app/models/accounts.py:18`
- `backend/app/routers/deployments.py:83`
- `backend/app/routers/deployments.py:134`
- `backend/app/routers/deployments.py:141`
- `backend/migrations/versions/0002_accounts.py:51`
- `backend/tests/test_approvals.py:64`
- `backend/tests/test_cards.py:33`
- `web/src/auth/permissions.ts:44`
- `web/src/auth/permissions.ts:46`
- `web/src/components/WorkspaceLayout.tsx:131`
- `web/src/features/admin/ProjectsPage.tsx:15`
- `web/src/features/dashboard/DashboardPage.tsx:84`
- `web/src/features/handoff/DeploymentActions.tsx:31`
- `web/src/mocks/admin-handlers.ts:10`
- `web/src/mocks/handlers.ts:475`
- `web/src/mocks/handlers.ts:634`
- `web/src/mocks/seed.ts:26`
- `web/src/mocks/seed.ts:27`
- `web/src/types/generated/api.ts:2564`


## BE3 — Tài khoản, APK và danh sách

- Backend thêm đổi mật khẩu bằng Argon2 với bộ đếm nhập sai dùng chung với đăng nhập, giữ phiên gọi và thu hồi các phiên khác. Thêm chi tiết người dùng cho Admin và bộ lọc/phân trang trên `GET /users`.
- Migration `0014` lưu trạng thái archive của APK. Archive/restore có Idempotency-Key, audit và hỗ trợ `expected_version` khi client cần kiểm tra phiên bản. Một yêu cầu chưa kết thúc chặn archive với `ARTIFACT_IN_USE`. APK đã archive chặn tạo/sửa yêu cầu với `ARTIFACT_ARCHIVED`. Tệp APK vẫn tải được theo quyền đọc dự án.
- `GET /projects/{project_id}/artifacts` mặc định ẩn APK đã archive. `GET /v2/release-requests` hỗ trợ lọc và trả `{items,total}`. Tham số `status` của danh sách yêu cầu có thể lặp. `GET /deployments` lọc theo dự án, người prepare và trạng thái, kèm tên thiết bị, nhãn APK và username người prepare.
- Ruff và mypy đạt. Đã xuất lại OpenAPI. Nhóm test HTTP tập trung đạt 12 ca, gồm 5 ca mới và 7 ca phân quyền archive.
- Toàn bộ pytest trên PostgreSQL đạt 241 ca, 1 cảnh báo deprecation của Starlette TestClient (9 phút 24 giây). Lần chạy thành công dùng thư mục tạm trong repo và tắt cache pytest do Windows từ chối truy cập thư mục tạm mặc định.

## BE4 — Registry thẻ, đồng ý sửa hồ sơ, hạn mức và công việc

- Backend thêm bộ lọc và thông tin chủ thẻ cho registry Admin. Migration `0015` lưu phiên sửa hồ sơ và ảnh mã hóa. Chủ thẻ ký bằng phiên đăng nhập của mình. Backend áp dụng thay đổi, ghi counter và đóng phiên trong cùng giao dịch. Mã nhân viên được giữ nguyên.
- Hai danh sách khoản cấp hạn mức áp dụng quyền Admin hoặc phạm vi chủ thẻ. Work-summary dùng `COUNT` trong PostgreSQL theo quyền đọc dự án và dữ liệu cá nhân của người gọi.
- Ruff, mypy và xuất OpenAPI đạt. Toàn bộ pytest trên PostgreSQL đạt 245 ca trong 9 phút 39 giây, có 1 cảnh báo deprecation từ Starlette TestClient. Nhóm kiểm thử HTTP tập trung đạt 5 ca.
- Bản vá lệnh `confirm-profile-change` trong `.cache/be4-card-sim.patch` đã qua Ruff, kiểm tra ký và gửi lại khi mất phản hồi, và xác nhận thành công qua FastAPI/PostgreSQL. Windows từ chối ghi `tools/card_sim/__main__.py`, nên bản vá chưa được áp dụng vào tệp chính.

## BE5 — Nghiệm thu backend ba vai trò

| Kịch bản | Test HTTP | Kết quả |
| --- | --- | --- |
| 1. Hai dự án và capability theo membership | `test_01_project_capabilities` | Đạt |
| 2. Developer upload APK, các action ký, nhận quota, prepare, commit và quản trị trả 403 | `test_02_developer_upload_and_direct_denials` | Đạt |
| 3. Approver ký, prepare và chạy đến SUCCEEDED; từ chối upload, tạo yêu cầu và quản trị | `test_03_approver_sign_prepare_and_run` | Đạt |
| 4. Chặn requester tự duyệt/tự cài, Admin thuần và người commit sai phạm vi | `test_04_requester_and_pure_admin_cannot_sign_or_deploy` | Đạt |
| 5. Nhận quota riêng, đổi PIN giữ dữ liệu, đọc lại theo Card ID và chặn sai chủ | `test_05_quota_claim_and_pin_preserve_card_data` | Đạt với simulator và API; không dùng thẻ thật |
| 6. Revoke, freeze, quorum, hết hạn, sai APK, replay, phiên hết hạn, revision 409 và UNKNOWN | `test_06_revision_and_revoked_approval_block_deployment`, `test_03_approver_sign_prepare_and_run`, `test_card_state_blocks_challenge`, `test_challenge_is_session_bound_and_signature_checked`, `test_expired_session_and_logout`, `test_request_permissions_revision_and_replay`, hai test commit bên dưới | Đạt |
| Đồng thời: commit và freeze | `test_two_distinct_approvals_and_freeze_commit_race` | Đạt |
| Đồng thời: hai commit cùng approval | `test_runner_commit_consumes_approval_once_and_checks_ownership` | Đạt |
| Đồng thời: hai chữ ký cùng counter; hai khoản chi khi số dư là 1 | `test_concurrent_signs_cannot_double_spend_or_reuse_counter[same-counter]`, `[last-quota]` | Đạt cả hai |

- Windows từ chối ghi vào `tools/card_sim/` và `tools/runner_sim/`. [Bản vá simulator](simulators-3-roles.patch) chuyển nhận quota sang `/me/quota` và thêm `--approver-user` với alias cũ ẩn. `git apply --check` thành công. Trên bản sao đã áp dụng bản vá, `appr1` nhận quota, ký, prepare và run đến `SUCCEEDED`; ca đổi PIN và kiểm tra cả hai cờ CLI cũng đạt.
- Ruff backend, script E2E và hai simulator kiểm tra đạt. Ruff khi quét toàn bộ `tools/` báo một lỗi E501 ở `tools/apk_fixtures/build_fixtures.py:190`. Mypy đạt trên 61 tệp nguồn. Xuất OpenAPI thành công, nội dung hợp đồng giữ nguyên.
- Toàn bộ pytest trên PostgreSQL đạt 253 ca trong 10 phút 28 giây, với một cảnh báo deprecation của Starlette TestClient. Chạy lại riêng hai ca ký đồng thời sau khi bổ sung kiểm tra mã lỗi và lý do từ chối, cả hai đạt.
- Tìm kiếm phân biệt hoa thường không thấy `OPERATOR` hoặc `AUDITOR` trong `backend/app` và `tools/`. Migration lịch sử và các test bảo vệ tương thích vẫn dùng tên role cũ.

## Web — Nghiệm thu ba vai trò

| Kịch bản | Spec | Kết quả |
| --- | --- | --- |
| §6.1 Hai dự án, hai tài khoản, capability và menu theo dự án | `e2e/acceptance.spec.ts` | Đạt |
| §6.2 Developer tải APK, gửi yêu cầu, bị cấm ký/prepare. Phần real kiểm thêm gọi HTTP để run, claim và quản trị | `e2e/developer.spec.ts`, `e2e/acceptance.spec.ts`, `e2e-real/release.spec.ts` | Đạt |
| §6.3 Approver nhận yêu cầu, ký, prepare/run. Upload, tạo yêu cầu và quản trị bị chặn | `e2e/handoff.spec.ts`, `e2e/acceptance.spec.ts`, `e2e-real/release.spec.ts` | Đạt |
| §6.4 Requester kiêm Approver không tự duyệt/tự cài. Admin thuần không có quyền upload/ký/prepare | `e2e/developer.spec.ts`, `e2e/acceptance.spec.ts` | Đạt |
| §6.5 Nhận hạn mức riêng, kết nối theo Card ID, đổi PIN, sai chủ thẻ, commit sai preparer hoặc mất vai trò | `e2e/extended.spec.ts`, `e2e/handoff.spec.ts`, `e2e/admin.spec.ts`, `e2e/acceptance.spec.ts` | Đạt |
| §6.6 Revoke, freeze, quorum, hết hạn, APK khác, replay, phiên hết hạn, revision 409, UNKNOWN | `e2e/acceptance.spec.ts`, `e2e/developer.spec.ts`, `e2e/foundation.spec.ts`, `e2e/handoff.spec.ts` | Đạt |
| §8.9.4 Tạo tài khoản, gán membership, tạo ảnh Oracle trống, cấp thẻ, đăng nhập chủ, kết nối, đổi PIN. Thử ảnh thẻ đã cấp cho người khác, sai chủ và thẻ khóa | `e2e/admin.spec.ts` | Đạt trên bridge mock |
| §8.9.5 Nhận hạn mức, ký và điều hướng đến prepare/run. Rollback bắt đầu từ lịch sử, ký lượt duyệt mới, prepare và chạy đến thành công | `e2e/handoff.spec.ts`, `e2e/developer.spec.ts` | Đạt trên mock |
| §8.9.6 Menu Admin, Developer, Approver và multi-role không lặp liên kết | `e2e/foundation.spec.ts` | Đạt |
| §7.10, §8.9.3–7 Route chính tại 1440/1280/768/390 px, bố cục tương đương zoom 200%, điều hướng bằng bàn phím, focus trở về nút mở drawer/dialog, phản hồi qua vùng live | `e2e/accessibility.spec.ts`, `e2e/admin.spec.ts` | Đạt cả tám tổ hợp sau khi sửa tràn ngang ở Audit |
| PostgreSQL và FastAPI thật, `appr1` ký bằng `card_sim`, prepare qua web, chạy bằng `runner_sim`, API trả `SUCCEEDED`; `dev1` nhận 403 với các thao tác cấm | `e2e-real/release.spec.ts` | Đạt |

- Ma trận bố cục mô phỏng zoom 200% bằng viewport CSS bằng một nửa và DPR 2 trong Chrome. Kiểm tràn ngang ở cấp tài liệu và mép các nút ngoài bảng có vùng cuộn riêng. Các ca bàn phím và focus thao tác trực tiếp trên drawer tải APK, drawer điều hướng và dialog.
- Quét bundle và nguồn web. Ô mật khẩu phục vụ xác thực tài khoản; chuỗi `id:"pin"` thuộc metadata cột/tab. PIN được xử lý trong iframe BridgeFrame. Kiểm thử sau đăng nhập không thấy token phiên trong localStorage, sessionStorage hoặc URL. `BridgeFrame.test.tsx` xác nhận kiểm origin, cửa sổ nguồn, kiểu/phiên bản, flow và operation ID trước khi đối soát.
- Bỏ nhánh handoff nhận quota đã được BridgeFrame thay thế và màn hồ sơ độc lập đã được tích hợp vào Thẻ của tôi. Hướng dẫn và simulator triển khai vẫn được gọi trong luồng run. Các ca chặn nhận quota sai chủ/thẻ hoặc replay vẫn dùng mock HTTP.

| Lệnh trong `web/` | Kết quả lần chạy kiểm chứng |
| --- | --- |
| `npm run lint` | Đạt |
| `npm run typecheck` | Đạt |
| `npm run test` | 88/88 ca trong 18 file |
| `npm run build` | Đạt. Vite cảnh báo chunk JS 599 kB sau minify |
| `npm run test:e2e -- --workers=2` | 65/65 ca với kênh Chrome có sẵn |
| `npm run test:e2e:real` | 2/2 ca với kênh Chrome có sẵn |

Lần chạy đồng thời các bộ test gặp timeout trên Windows. Lần chạy tuần tự xác nhận kết quả ở trên. Playwright để lại tiến trình Vite/Uvicorn trong môi trường này, nên đã dừng các tiến trình do lần chạy test tạo ra. Watchdog backend ghi `ProgrammingError` lúc teardown sau khi schema test bị xóa. Hai ca real đã qua trước thời điểm đó.

### Còn mở

- Nghiệm thu Oracle/PCSC với bridge và thẻ thật, gồm cấp thẻ, PIN, hạn mức, chữ ký và đối soát biên nhận.
- Nghiệm thu runner/ADB trên thiết bị thật, gồm triển khai, rollback và xử lý job UNKNOWN.
