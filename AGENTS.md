# AGENTS.md — Monorepo ReleasePass

Repo gồm hai phần, Codex luôn được chạy từ **thư mục gốc** này:

| Thư mục | Nội dung | Quy tắc riêng (BẮT BUỘC đọc trước khi sửa thư mục đó) |
| --- | --- | --- |
| `backend/` | FastAPI + PostgreSQL, cổng `127.0.0.1:8000` | `backend/AGENTS.md` |
| `web/` | React + Vite, gọi backend qua proxy `/api` | `web/AGENTS.md` |
| `tools/` | `card_sim` (giả lập thẻ ký ECDSA), `runner_sim` (giả lập runner) — chỉ dùng cho dev/test | `backend/AGENTS.md` mục 8 |
| `contracts/` | `backend.openapi.json` xuất từ backend — hợp đồng giữa web và backend | — |

Tài liệu nghiệp vụ gốc: `WEB_ARCHITECTURE.md` (không sửa, không xóa). Quyết định thiết kế bổ sung mà tài liệu không nói rõ ghi vào `docs/CONTRACT_DECISIONS.md`.

## Hợp đồng API

Không sửa `contracts/backend.openapi.json` bằng tay. Hợp đồng thay đổi → sửa backend → xuất lại bằng `uv run python -m app.export_openapi` (trong `backend/`) → cập nhật web (`npm run gen:api` trong `web/`).

## Quy tắc chung

- **Không tự tải hay cài runtime, database, công cụ hệ thống** (Python, Node, PostgreSQL, JDK, uv, Docker, binary portable...). Chỉ được cài dependency của dự án qua `npm install` / `uv sync` khi công cụ đó đã có sẵn. Thiếu công cụ hoặc công cụ lỗi thì dừng lại, báo rõ cần gì, không tìm cách vòng.
- Không ghi file ra ngoài thư mục repo, trừ cache mặc định của npm/uv.

- Mỗi task chỉ sửa thư mục mà prompt yêu cầu. Nếu cần đổi hợp đồng API khi đang làm web, dừng lại và ghi đề xuất vào `docs/CONTRACT_DECISIONS.md` thay vì tự sửa backend.
- Trước khi báo xong: chạy toàn bộ lint/typecheck/test của thư mục đã sửa và báo kết quả thật.
- Không commit file bí mật (`.env`, khóa, token). Có `.env.example` cho mỗi phần.
- Cập nhật `docs/PROGRESS.md` (một mục cho backend, một mục cho web) sau mỗi phase.
