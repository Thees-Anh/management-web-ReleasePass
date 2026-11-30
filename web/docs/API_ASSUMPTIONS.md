# Điểm tích hợp ngoài hợp đồng OpenAPI

Các API nghiệp vụ mà web gọi trong Phase 8 dùng kiểu sinh từ `contracts/backend.openapi.json`. Chạy `npm run gen:api` khi backend xuất hợp đồng mới.

- `POST /api/mock/handoff/{kind}/{id}` chỉ hoạt động trong MSW dev mock. Nó giả lập phản hồi app cho ký, hủy duyệt, nhận grant và chạy triển khai. Chế độ backend thật hiển thị ID chuyển sang app hoặc simulator.
- Reset mật khẩu, phiên dài hạn, cấp quyền Admin và trạng thái backup dạng endpoint riêng chưa có hợp đồng web. Web nhận trạng thái bảo trì qua lỗi mutation `503 BACKUP_IN_PROGRESS` và header `Retry-After`.
- Web chạy same-origin qua `/api`. Vite bỏ tiền tố này khi chuyển tới REST backend. Khi triển khai ngoài Vite, máy chủ frontend cần cấu hình reverse proxy tương ứng.
