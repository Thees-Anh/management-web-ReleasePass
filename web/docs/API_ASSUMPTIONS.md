# Điểm tích hợp ngoài hợp đồng OpenAPI

Các API nghiệp vụ mà web gọi trong Phase 8 dùng kiểu sinh từ `contracts/backend.openapi.json`. Chạy `npm run gen:api` khi backend xuất hợp đồng mới.

- `POST /api/mock/handoff/{kind}/{id}` chỉ hoạt động trong MSW dev mock. Nó giả lập phản hồi app cho ký, hủy duyệt, nhận grant và chạy triển khai. Chế độ backend thật hiển thị ID chuyển sang app hoặc simulator.
- Reset mật khẩu, phiên dài hạn, cấp quyền Admin và trạng thái backup dạng endpoint riêng chưa có hợp đồng web. Web nhận trạng thái bảo trì qua lỗi mutation `503 BACKUP_IN_PROGRESS` và header `Retry-After`.
- Web chạy same-origin qua `/api`. Vite bỏ tiền tố này khi chuyển tới REST backend. Khi triển khai ngoài Vite, máy chủ frontend cần cấu hình reverse proxy tương ứng.

## W-A03 · Quản lý thẻ và bridge

- Dùng hợp đồng đã xuất cho `POST /cards/enrollments`, `GET /cards/{card_id}`, ảnh hồ sơ và các phiên BE4. Sau sự kiện cấp thẻ, đọc lại Card ID đã được backend cấp trước khi hiển thị kết quả. Chu kỳ mặc định của wizard là 90 ngày cho PIN và 365 ngày cho khóa ký.
- `dev:mock` phục vụ iframe tại `/mock-bridge/frame/:flow` trên origin của Vite. Nếu cấu hình `VITE_BRIDGE_ORIGIN` khi dùng mock, đặt nó trùng origin Vite. Các API `/api/mock-bridge/*` chỉ là fixture MSW cho tên ảnh Oracle, thao tác đầu đọc, hồ sơ lúc cấp, kết quả lưu ảnh và xác nhận của chủ thẻ. Dữ liệu mock nằm trong bộ nhớ của trang hiện tại.
- Cần nhóm bridge thống nhất cách xác nhận ảnh chưa cá nhân hóa. Wizard yêu cầu `card_connected` với `card_state: "blank"`, không có Card ID hoặc chủ thẻ. `card_state` là trường bổ sung do fixture hỗ trợ, chờ chốt cho bridge thật. Bridge cần giữ ảnh đã đọc và kiểm tra lại thẻ trong đầu đọc trước khi mở xác nhận PIN.
- Đề xuất bổ sung API Admin chỉ đọc hồ sơ theo Card ID (gồm mã nhân viên và các trường BE4 hiện tại) và kết quả cấp thẻ có trạng thái ghi hồ sơ/ảnh riêng. OpenAPI hiện chỉ có API ảnh theo thẻ; bản thật dùng BE4 để gửi ảnh thay thế hoặc gửi hồ sơ ban đầu sau khi cấp thẻ, chờ chủ thẻ ký. Tên ảnh Oracle và mã nhân viên ban đầu cần thêm dữ liệu từ hệ thống thật.
