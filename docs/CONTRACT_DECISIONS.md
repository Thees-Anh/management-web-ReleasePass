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


## B1 — Tài khoản và dự án

- Tên đăng nhập phân biệt hoa thường. Rate limit dùng IP của kết nối nhận được và khóa dòng PostgreSQL theo cặp tên đăng nhập và IP. Năm lần sai đầu trả 401, lần tiếp theo trong cửa sổ 15 phút trả 429. Đăng nhập thành công xóa bộ đếm.
- API quản trị B1 giữ payload theo mục 4 của kiến trúc. Vô hiệu hóa khóa dòng user và thu hồi các phiên trong cùng giao dịch. Danh sách thành viên bỏ qua tài khoản đã vô hiệu hóa.

## B2 — APK và thiết bị

- Phiên bản APK policy bắt đầu ở 1. Cập nhật chính sách hiện có yêu cầu expected_version. Mỗi môi trường có tên duy nhất trong dự án, mỗi serial là duy nhất trong một môi trường.
- Kho dùng tệp cùng thư mục để đổi tên atomically trước khi commit metadata. Một lần tải cùng SHA-256 trong cùng dự án trả bản ghi hiện có sau khi kiểm tra policy. Nếu PostgreSQL rollback sau khi đổi tên thì tệp mồ côi được giữ để tái sử dụng theo hash. Nếu tệp theo hash đã tồn tại thì giữ nguyên tệp đó và bỏ tệp tạm, tránh lỗi ghi đè trên Windows khi tệp đang được tải xuống.
- Runner tạo bởi seed-dev có token ngẫu nhiên và chỉ giữ hash. Dùng rotate-token để cấp token cho máy runner khi cần chạy thử.
- Androguard đọc metadata APK. B10 bổ sung xác minh chữ ký toàn file trước khi áp dụng policy.

## Khác với hợp đồng tạm của web

- Runner trả thêm version tại GET /runners, POST /runners, disable và rotate-token để client có thể gửi expected_version. Các phản hồi danh sách không có token.
- Tạo challenge duyệt v1 cũng yêu cầu comparison_version và comparison_ack từ B8. Complete RELEASE/ROLLBACK thêm quota_receipt từ B9. Các simulator dùng payload mới.
- Các mutation cũ như disable user, revoke thẻ, gán runner hoặc mark-unknown giữ payload nghiệp vụ của WEB_ARCHITECTURE.md và kiểm tra trạng thái dưới khóa dòng. Các mutation mở rộng có expected_version khi tài nguyên công bố phiên bản.


## B3 — Yêu cầu và rollback

- Revision bắt đầu ở 1, tăng khi sửa bản nháp hoặc resubmit. Submit, withdraw và reject xác thực revision hiện tại và ghi lần chuyển trạng thái trong request_events.
- Bản nền rollback là lượt SUCCEEDED gần nhất theo finished_at trên cùng thiết bị. Dùng id để phân thứ tự khi trùng thời gian. Từ chối khi target là bản hiện hành hoặc bản nền thay đổi trước submit. Model deployment có từ B3 để truy vấn rollback và khóa thiết bị, còn API chạy job thuộc B6.
- Kiểm tra approval còn hiệu lực và invalidation khi resubmit sẽ nối vào B5, khi backend bắt đầu phát hành approval.


## B4 — Registry thẻ

- Enrollment có TTL 5 phút. Chữ ký enrollment là ECDSA P-256/SHA-256 trên 32 byte nonce. Hạn khóa và PIN tính từ enrollment. Chính sách mới áp dụng cho kỳ tiếp theo, giữ nguyên hạn hiện tại.
- Biên nhận dùng thông điệp descriptor_hash || counter uint64 big-endian. Lưu một biên nhận mỗi cặp card_id/counter và đối chiếu nội dung khi nhận lại. Archive không cập nhật counter ký đã chấp nhận.
- PIN event ký SHA-256 của JSON chuẩn hóa {domain: releasepass.card.pin-event.v1, card_id, key_version} nối counter uint64 big-endian. Counter phải tăng. Revocation sync ký hash JSON chuẩn hóa {domain: releasepass.card.revocation-sync.v1, card_id, key_version, expected_version}.
- Hồ sơ chưa đồng bộ hiển thị username và UUID tài khoản làm giá trị mặc định, synced_at là null. Card trả thêm version để client gửi expected_version cho revocation-sync.


## B5 — Challenge và approval

- Idempotency cho challenge có scope bổ sung session ID để replay chỉ trả dữ liệu của phiên đã tạo challenge. Cùng key và proof sau khi commit trả lại phản hồi ban đầu. Key mới trên challenge đã hoàn tất bị từ chối.
- Approval hết hạn hiển thị EXPIRED khi đọc. Revision mới vô hiệu hóa các approval ISSUED của vòng cũ sau khi kiểm tra approval hiện tại không còn hiệu lực.

## B6 — Triển khai và lịch sử

- Timeout mặc định 900 giây. Khi quá hạn, API đọc hiển thị UNKNOWN và watchdog ghi trạng thái cùng audit. STARTED/UNKNOWN giữ thiết bị cho đến khi runner báo kết quả. Runner report SUCCEEDED phải có đúng SHA-256 và version code. CSV chứa các cột deployment_id, request_id, status, installed_sha256 và observed_version_code.
- Runner simulator lưu key commit/report và dữ liệu cần thiết để đối soát cùng deployment. Bundle nhóm trả danh sách approval của các thành viên ngoài approval_group.
- Disable runner bị từ chối bằng 409 DEVICE_BUSY khi runner còn job STARTED/UNKNOWN, vì runner bị disable không thể report và thiết bị sẽ bị khóa vĩnh viễn. Khi token bị lộ, dùng rotate-token để cắt token cũ mà vẫn đối soát được. Disable hủy các job PREPARED của runner (CANCELLED) để thiết bị có thể gán runner khác.

## B7 — Duyệt đôi và khóa phát hành

- Dùng /v2 cho create/update/rollback, tạo challenge cho vòng có group và prepare bằng approval_group_id. Các route đọc và submit/reject/resubmit dùng chung. Vòng v2 chụp policy_version, approver_ids, revision và số người cần ký khi submit. Cập nhật policy vô hiệu hóa các vòng chưa dùng trong dự án.
- Freeze và commit lấy cùng khóa dòng project. Freeze vô hiệu hóa vòng chưa dùng và hủy PREPARED. Báo cáo STARTED/UNKNOWN và thao tác bảo vệ thẻ tiếp tục chạy. Unfreeze chỉ cho bắt đầu vòng mới.

## B8 — So sánh và kiểm chứng

- Bản nền lấy từ deployment SUCCEEDED hiện hành. Báo cáo thành công cập nhật con trỏ thiết bị trong cùng transaction. Dữ liệu cũ chưa có con trỏ dùng lịch sử SUCCEEDED.
- comparison_version là SHA-256 của JSON chuẩn gồm base_deployment_id, artifact_sha256, request_id, revision và apk policy version. Tạo challenge duyệt ở v1 và v2 yêu cầu comparison_version và comparison_ack. Descriptor thêm comparison_version; approval thiếu version hoặc bản nền đã đổi phải ký lại.
- POST verification-tests chỉ dùng dev/lab. Hash bản sao được tính khi stream và kết quả can_deploy luôn false. APK gốc giữ nguyên.

## B9 — Hồ sơ và hạn mức

- Đồng bộ hồ sơ qua PUT /me/profile và ảnh raw qua PUT /me/profile/photo?expected_version=... với Idempotency-Key. JPEG/PNG ảnh đơn giới hạn 32 KiB và 256 px. Backend tái mã hóa từ pixel để loại metadata rồi mã hóa AES-GCM trước khi lưu. employee_code và card_id lấy từ server.
- POST /quota-grants/{id}/claim ràng buộc chủ thẻ/card_id. Ticket chứa domain releasepass.quota.grant-ticket.v1, grant_id, operation_id, card_id, owner_id, key_version, amount, balance_before, counter_before, nonce, issued_at và expires_at. Backend ký ECDSA P-256/SHA-256 trên SHA-256 JSON chuẩn hóa của ticket. Private key ký ticket được dẫn xuất theo domain từ AUDIT_KEY. Simulator lưu public key ticket của lần nhận đầu tiên để đối chiếu những lần sau.
- POST /quota-grants/{id}/complete nhận receipt dưới domain releasepass.quota.grant-receipt.v1. Receipt ký canonical JSON gồm domain, card_id, descriptor_hash (ticket_hash), operation_id, key_version, sign_counter, balance_before và balance_after. Khóa dòng thẻ và grant giữ nguyên operation cho đến khi có receipt. Sau expiry của ticket, CLAIMING hiển thị PENDING_RECONCILIATION và vẫn nhận proof của operation gốc.
- Complete challenge RELEASE/ROLLBACK nhận quota_receipt cùng chữ ký quyết định. Receipt dùng cùng trường với grant nhưng domain releasepass.quota.spend-receipt.v1, operation_id là challenge_id và descriptor_hash là hash đã ký. TTL/phiên hết hạn có thể nộp receipt cũ qua POST /signing-challenges/{id}/quota-reconcile để cập nhật ledger mà không phát hành approval. Cùng response retry dùng cùng Idempotency-Key, không cập nhật số dư lần hai. Ledger dự án bỏ balance_before/balance_after.

## B10 — Hardening và khôi phục

- Upload APK xác minh chữ ký toàn file v2/v3 và một certificate thống nhất giữa các scheme được hỗ trợ. APK chỉ có JAR/v1, v3.1 hoặc sử dụng signing-key rotation cần định dạng khác được kiểm chứng trước khi nhận. Cách tính digest theo [đặc tả AOSP v2](https://source.android.com/docs/security/features/apksigning/v2) và [AOSP v3](https://source.android.com/docs/security/features/apksigning/v3).
- Xác thực API được kiểm tra trực tiếp trên các route đã đăng ký. OpenAPI mô tả Bearer và X-Runner-Token đồng thời cho commit. Route docs mặc định không phục vụ qua API; hợp đồng xuất thành file trong repo.
- Backend theo dõi quyết định ký chưa archive để chặn lượt thứ 33. Counter acceptance có khóa theo thẻ và bản ghi duy nhất mỗi card/counter. Receipt tới muộn có thể dùng counter chưa chấp nhận, miễn lớn hơn counter lúc cấp challenge/ticket và ngưỡng khi nâng schema. Counter lớn nhất không lùi.
- Backup đặt maintenance để chờ mutation đang chạy, lưu custom dump, APK theo hash và cấu hình không bí mật. Restore cùng Alembic revision/khóa audit thu hồi phiên đã backup, vô hiệu hóa lượt chưa dùng và bật cờ đối soát. Admin xác nhận có lý do sau khi đối chiếu counter và quota với thẻ. Chạy thử restore bằng -WhatIf trước khi nhập lại database.

## 3 role

| Mục | Quyết định | Tham chiếu |
| --- | --- | --- |
| 3.4 | Prepare yêu cầu Approver của dự án, khác requester (vi phạm trả 403 `SELF_DEPLOY_FORBIDDEN`). Approval/group còn hiệu lực, dự án không khóa phát hành và không có đối soát hạn mức đang treo. Người prepare có thể khác người ký. | [§ 3, luật 4](ROLE_SPEC_3.md#3-luật-chặn-bắt-buộc-backend-kiểm-kể-cả-gọi-http-trực-tiếp) |
| 3.5 | Commit cần token của runner được bind với thiết bị và Bearer của đúng người prepare. Sai người trả 403 `PREPARER_MISMATCH`, mất role trả 403 `FORBIDDEN`. Người prepare phải còn active và commit kiểm lại mọi điều kiện của prepare. | [§ 3, luật 5](ROLE_SPEC_3.md#3-luật-chặn-bắt-buộc-backend-kiểm-kể-cả-gọi-http-trực-tiếp) |
| 3.7 | Admin mở phiên sửa định danh/ảnh với challenge chứa hash nội dung mới. Chủ thẻ đã đăng nhập xác nhận PIN trong frame bridge để thẻ ký. Backend xác minh chữ ký trước khi áp dụng. Challenge gắn phiên chủ thẻ lúc hoàn tất, dùng một lần, TTL 10 phút. Mã nhân viên bất biến. | [§ 3.7](ROLE_SPEC_3.md#37-sửa-hồ-sơ-thẻ-có-đồng-ý-của-chủ-thẻ-qđ) |
| 4 | Migration `0013_three_roles` chuyển `OPERATOR` thành `APPROVER` cùng dự án, bỏ qua nếu đã có membership đích. Xóa `AUDITOR` và ghi `membership.legacy_role_removed` cho từng dòng gồm user, project và role cũ. Giữ job `PREPARED`, áp dụng guard mới khi commit. Thay kiểu enum bằng kiểu chỉ có `DEVELOPER`, `APPROVER`. Downgrade chỉ khôi phục kiểu enum, ghi rõ giới hạn trong docstring migration. | [§ 4](ROLE_SPEC_3.md#4-chuyển-dữ-liệu-từ-mô-hình-4-role-qđ) |
| 8 | Web nhúng iframe bridge tại `http://127.0.0.1:8766/frame/<flow>?op=<operation_id>&theme=releasepass`. URL chỉ dùng ID thao tác do backend cấp cùng flow và theme. PIN, token và APDU nhạy cảm ở bridge. Web kiểm origin chính xác cho `postMessage` v1 rồi đọc lại backend khi nhận `completed` hoặc `unknown`. Dev/test dùng frame MSW cùng giao thức, còn `card_sim` hoàn tất thao tác qua HTTP ở phía backend. Cần nhóm bridge xác nhận. | [§ 8](ROLE_SPEC_3.md#8-bridge-và-frame-pin-cục-bộ-qđ-cần-nhóm-bridge-xác-nhận) |
| 3.4–3.5 (BE2) | Prepare và runner commit ngoài cờ đối soát toàn cục còn chặn `QUOTA_RECONCILIATION_REQUIRED` khi thẻ của bất kỳ approval nào trong lượt duyệt còn giao dịch hạn mức chờ đối soát. Người prepare mất active/APPROVER sau khi khóa dòng → 403 `FORBIDDEN`. | `app/services/quota.py::require_reconciled`, `app/security/policy.py` |

### BE4 — Phiên sửa hồ sơ và số liệu công việc

- Tạo phiên qua `POST /cards/{card_id}/profile-changes` với `Idempotency-Key` và JSON gồm `fields` và/hoặc `photo`. Khi gửi `fields`, gửi đủ `display_name`, `email`, `department`, `job_title`. Ba trường sau có thể là `null` để xóa giá trị. `photo` gồm `content_type` và `data_base64` chuẩn. Ảnh đơn JPEG/PNG tối đa 32 KiB trước và sau tối ưu, cạnh tối đa 256 px, được tái mã hóa từ pixel và mã hóa AES-GCM khi lưu. Bỏ qua phần nào thì giữ giá trị hiện hành của phần đó. `employee_code` ngoài schema.
- `content_hash` là SHA-256 hex chữ thường của JSON chuẩn hóa `{fields,photo}`. Mỗi phần vắng mặt có giá trị `null`. Khi có ảnh, `photo` trong nội dung băm gồm `content_type` và `sha256` hex của ảnh sau tối ưu. Response trả hai phần này để bridge hiển thị và đối chiếu nội dung.
- `descriptor` gồm `domain` với giá trị `releasepass.profile_change.v1`, `card_id`, `key_version` (int), `content_hash`, `nonce` (32 byte hex), `expires_at` (epoch giây) và `owner_user_id`. Dùng cùng quy tắc JSON chuẩn hóa với descriptor quyết định ở mục 7. `descriptor_hash` là SHA-256 hex chữ thường của JSON đó. Complete nhận `{key_version,sign_counter,signature_hex}` và xác minh ECDSA P-256/SHA-256 trên `bytes.fromhex(descriptor_hash) || uint64_be(sign_counter)`. Counter là chuỗi thập phân, chữ ký là DER hex.
- Phiên chờ 600 giây và hiển thị `EXPIRED` khi đã tới hạn. Complete do chủ thẻ đăng nhập thực hiện và ghi ID phiên đăng nhập dùng để hoàn tất. Khóa dòng thẻ và phiên sửa, kiểm lại `profile_version` tại lúc tạo để một chữ ký cũ không ghi đè hồ sơ đã cập nhật. Cùng `Idempotency-Key` và cùng request trả kết quả đã lưu. Gửi lại proof đã dùng với key mới trả `409 PROFILE_CHANGE_INVALID`.
- `GET /cards` dành cho Admin, tìm theo tên đăng nhập hoặc tên hiển thị hồ sơ, không phân biệt hoa thường. Tên hiển thị mặc định là tên đăng nhập khi chưa có hồ sơ. Chủ thẻ đọc thẻ theo ID. `GET /quota-grants` trả `{items,total,limit,offset}`. `GET /me/quota-grants` trả mảng theo chủ sở hữu, kể cả khoản cấp trên thẻ cũ. Hai danh sách dùng trạng thái tại thời điểm đọc để lọc và trả kết quả.
- `GET /projects/{project_id}/work-summary` trả `assigned_to_me_pending`, `my_requests_by_status`, `deployments.{started,unknown}` và `card_warnings.{key,pin}`. Hàng chờ tính yêu cầu đang chờ hoặc duyệt một phần, được giao cho Approver gọi API và chưa có chữ ký của họ trong revision hiện tại. Thống kê yêu cầu của mình và job chỉ xét dự án được chọn. Cảnh báo dùng thẻ ACTIVE của người gọi, tính cả hết hạn và sắp hết hạn trong 30 ngày cho khóa hoặc 14 ngày cho PIN.
| 2 dòng 16 (review BE4) | `PUT /me/profile` của chủ thẻ chỉ đổi `email`; gửi `display_name`, `department`, `job_title` khác giá trị hiện có → 403 `FORBIDDEN`. Định danh/ảnh chỉ đổi qua phiên sửa hồ sơ của Admin có chữ ký thẻ (§3.7). Giữ nguyên shape body để web cũ không vỡ. | `app/routers/profile.py::sync_profile`, `tests/test_be4.py::test_owner_can_only_change_contact_email` |

## Câu hỏi mở
