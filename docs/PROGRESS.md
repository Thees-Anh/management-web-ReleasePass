# Tiến độ ReleasePass

## Backend

- B0 — Hoàn thành nền tảng FastAPI, migration PostgreSQL, định dạng lỗi, correlation ID, idempotency, audit AES-GCM, bảo trì và `GET /health`.
- Kiểm tra B0 — Ruff và mypy pass. Pytest 8/8 trên PostgreSQL 16.16 thật. Alembic upgrade/check, CLI bảo trì và xuất OpenAPI đều pass.
- Docker Compose đọc cấu hình thành công. Docker Desktop trả lỗi 500 khi khởi động dịch vụ, nên các kiểm tra database chạy trên PostgreSQL 16.16 tạm trên loopback.
- B1 — Chờ duyệt B0.

## Web

- Chưa bắt đầu.
