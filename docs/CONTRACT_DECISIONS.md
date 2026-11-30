# Quyết định hợp đồng ReleasePass

## 7. Quyết định thiết kế đã chốt (ghi lại nguyên văn vào CONTRACT_DECISIONS.md ở phase B0)

Các điểm sau tài liệu gốc không định nghĩa; dùng đúng như dưới đây để web, `card_sim`, `runner_sim` khớp nhau. Khi có applet/bridge thật, đây là chỗ phải đối chiếu lại.

- **Descriptor quyết định**: JSON chuẩn hóa (khóa sắp xếp, không khoảng trắng, UTF-8, số lớn dạng string). Trường: `domain="releasepass.decision.v1"`, `action` (`RELEASE|ROLLBACK|REVOKE_APPROVAL`), `challenge_id`, `nonce` (32 byte hex), `request_id`, `revision`, `project_id`, `environment_id`, `device_id`, `artifact_id`, `artifact_sha256`, `package_name`, `version_code`, `certificate_sha256`, `base_deployment_id` (hoặc null), `approver_user_id`, `card_id`, `key_version`, `expires_at`. Bản mở rộng thêm `policy_hash`, `approval_group_id`, `comparison_version`. `descriptor_hash = SHA-256(descriptor_bytes)`.
- **Chữ ký thẻ**: ECDSA P-256/SHA-256 trên thông điệp `descriptor_hash (32 byte) || sign_counter (uint64 big-endian)`, `signature_hex` là DER hex. Backend xác minh bằng public key đúng `key_version` của thẻ và yêu cầu `sign_counter` > counter lớn nhất đã chấp nhận của thẻ.
- **Signing challenge**: gắn `session_id` của phiên tạo ra nó (đóng vai `login_digest`); GET/complete bằng phiên khác → 403 `CHALLENGE_SESSION_MISMATCH`. TTL 5 phút. Chỉ hoàn tất một lần.
- **Approval**: TTL mặc định 24 giờ. `effective` được tính lúc đọc: `status=ISSUED`, chưa hết hạn, approver còn active + role APPROVER, thẻ ACTIVE, khóa và PIN chưa hết hạn, request chưa đổi revision. Request đổi nội dung → approval cũ `INVALIDATED`.
- **Enrollment thẻ**: Admin tạo enrollment → backend sinh `card_id` + `nonce`. Complete gửi `public_key_hex` (SEC1 uncompressed) và `proof_signature_hex` (ký nonce) — chỉ cùng Admin đã tạo.
- **Runner API**: runner xác thực bằng `X-Runner-Token` (DB lưu hash; token trả rõ một lần). `commit` cần **cả** `X-Runner-Token` của runner được bind với device **và** Bearer token của đúng Operator đã prepare → đảm bảo "chạy bằng đúng người đã prepare" ở phía server.
  - `GET /runner/jobs/{deployment_id}/bundle` — bằng chứng approval/group, artifact_sha256, package, version_code, cert.
  - `GET /runner/jobs/{deployment_id}/artifact` — tải APK.
  - `POST /runner/jobs/{deployment_id}/commit` (K) — atomically: kiểm tra approval/group còn effective, project không frozen, device không bận → job `STARTED`, approval `CONSUMED`.
  - `POST /runner/jobs/{deployment_id}/report` (K) — `{result: SUCCEEDED|FAILED, installed_sha256, observed_version_code, message}`; chỉ từ STARTED/UNKNOWN.
- **Receipt archive**: `POST /cards/{card_id}/receipt-archives` (chủ thẻ, K) nhận lô tối đa 32 receipt đã ký từ thẻ; backend xác minh chữ ký từng receipt rồi lưu bền.
- **Đổi PIN**: `POST /cards/{card_id}/pin-events` (chủ thẻ, K) với bằng chứng ký của thẻ; cập nhật `pin_changed_at`, không reset counter.


## B0 — Nền tảng chung

- `GET /health` công khai và trả `{"status":"ok"}` khi ứng dụng phản hồi. Đây là kiểm tra tiến trình, chạy cả khi bảo trì hoặc PostgreSQL chưa sẵn sàng.
- `X-Correlation-ID` do client gửi được giữ nguyên nếu có đúng một giá trị dài 1–128 ký tự thuộc `A–Z a–z 0–9 . _ -`. Các trường hợp còn lại sinh UUID. Replay mang correlation ID của lần gọi hiện tại, còn audit giữ ID của mutation gốc.
- Scope của idempotency là định danh actor có namespace (`user:` hoặc `runner:`), method và mẫu route. Hash ràng buộc đường dẫn thực tế, query, Content-Type và SHA-256 của body nguyên byte. Router upload có thể truyền hash đã tính khi stream file. Key có 8–128 ký tự ASCII hiển thị và chỉ được gửi một lần.
- Router phải xác thực và kiểm tra quyền trước khi gọi `Idempotency.execute`. PostgreSQL advisory lock theo scope báo 409 khi có giao dịch đang xử lý. Service commit hiệu ứng và phản hồi 2xx trong cùng transaction. Lần gọi lỗi rollback và có thể thử lại. Phản hồi hữu hạn được lưu dạng mã hóa, gồm body, status và header nghiệp vụ.
- `AUDIT_KEY` là 32 byte biểu diễn bằng 64 ký tự hex. AES-GCM dùng nonce ngẫu nhiên 12 byte và dữ liệu xác thực riêng cho audit và replay. Chỉ ghi audit từ các trường nghiệp vụ đã chọn, loại bỏ password, token, PIN và private key. Giữ key ổn định giữa các lần khởi động để đọc được bản ghi cũ.
- Cờ bảo trì nằm trong một dòng PostgreSQL. Mỗi HTTP mutation giữ khóa chia sẻ đến khi xử lý xong. CLI lấy khóa độc quyền và chờ mutation đang chạy hoàn tất. Mutation bị chặn trả `Retry-After: 60`.
- Compose bind PostgreSQL vào loopback và dùng cấu hình cố định dành cho dev/test. Các test tích hợp chạy migration trong schema riêng của cơ sở dữ liệu `releasepass_test`.
- `NOT_FOUND` và `HTTP_ERROR` chuẩn hóa lỗi HTTP do router trả về. Lỗi bất ngờ trả `BACKEND_UNAVAILABLE` và chỉ log loại ngoại lệ cùng correlation ID.
