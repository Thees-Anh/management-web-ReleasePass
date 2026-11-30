# Tiến độ ReleasePass

## Backend

- B0 — Hoàn thành nền tảng FastAPI, migration PostgreSQL, định dạng lỗi, correlation ID, idempotency, audit AES-GCM, bảo trì và `GET /health`.
- Kiểm tra B0 — Ruff và mypy pass. Pytest 8/8 trên PostgreSQL 16.16 thật. Alembic upgrade/check, CLI bảo trì và xuất OpenAPI đều pass.
- Docker Compose đọc cấu hình thành công. Docker Desktop trả lỗi 500 khi khởi động dịch vụ, nên các kiểm tra database chạy trên PostgreSQL 16.16 tạm trên loopback.
- B1 — Chờ duyệt B0.

## Web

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
- Việc còn mở — Tích hợp backend thật ở Phase 8. Kiểm tra với app, thẻ và runner thật, gồm archive trước lần ký 33, mất nguồn và đối soát sau restore. Xem `web/README.md` để chạy mock và tra các API còn thiếu.
