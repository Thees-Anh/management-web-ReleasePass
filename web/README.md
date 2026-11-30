# ReleasePass Web

Web quản lý yêu cầu phát hành APK, lượt duyệt, triển khai và audit. Luồng web được nghiệm thu với MSW. Các thao tác thẻ và cài đặt thật diễn ra trong ứng dụng ReleasePass và runner.

## Chạy trên Windows

Mở PowerShell tại thư mục `web/` và dùng Node.js 20 hoặc mới hơn cùng npm.

```powershell
npm.cmd ci
npm.cmd run dev:mock
```

Mở địa chỉ Vite in ra, mặc định là `http://127.0.0.1:5173`. MSW giữ dữ liệu trong bộ nhớ tab. Đăng xuất rồi đổi tài khoản trong cùng tab để thử luồng Developer → Approver → Operator. Tải lại trang sẽ xóa phiên web và khởi tạo lại dữ liệu mẫu.

### Tài khoản demo

Tất cả dùng mật khẩu demo `releasepass-demo`.

| Tài khoản | Quyền |
| --- | --- |
| `admin` | Admin hệ thống |
| `dev1` | Developer P1 |
| `appr1`, `appr2` | Approver P1 |
| `op1` | Operator P1 |
| `aud1` | Auditor P1 |
| `multi1` | Developer P1, Approver P2, thẻ mẫu V2 |
| `admin_appr` | Admin hệ thống, Approver P1 |

Xem thêm [dữ liệu mock](src/mocks/README.md).

### Chế độ backend thật

Khi backend đã được triển khai và đang nghe trên `127.0.0.1:8000`, chạy từ `web/`:

```powershell
npm.cmd run gen:api
npm.cmd run dev
```

Vite chuyển tiếp `/api` sang backend và bỏ tiền tố `/api`. Chế độ này dùng tài khoản do backend cấp. Snapshot OpenAPI B0 hiện chỉ công bố `/health` cùng schema lỗi. Đăng nhập và các luồng nghiệp vụ cần backend tương ứng trước khi nghiệm thu tích hợp.

## Feature flags

Các cờ nằm trong `src/config/features.ts`. Chúng bật trong chế độ mock và tắt mặc định với backend thật. Khi cờ tắt, trang mở rộng hiện thông báo cần backend hỗ trợ. Các nút mô phỏng app và thử bản sao APK chỉ có trong dev mock.

| Cờ | Nhóm tính năng |
| --- | --- |
| `members`, `runnerList` | Danh sách thành viên và runner |
| `profileV3` | Hồ sơ và ảnh đồng bộ |
| `quota`, `quotaGrants` | Số dư, ledger và khoản cấp |
| `apkCompare`, `verification` | So sánh APK, kiểm chứng và bằng chứng |
| `dualApproval`, `releaseFreeze` | Duyệt theo nhóm và khóa phát hành |

## API cần backend bổ sung

- Đăng nhập và phiên, người dùng, dự án, phân quyền và danh sách thành viên.
- Kho APK, chính sách APK, môi trường, thiết bị, runner và lượt triển khai.
- Yêu cầu phát hành và rollback, approval, lịch sử, CSV và audit.
- Registry thẻ, khóa công khai, trạng thái đồng bộ, hồ sơ, ảnh và biên nhận.
- Hạn mức, ledger và khoản cấp, so sánh, kiểm chứng, chính sách duyệt, nhóm duyệt và freeze/unfreeze.

[Hợp đồng API tạm](docs/API_ASSUMPTIONS.md) ghi method, path, body, quyền và lỗi của từng nhóm.

## Kiểm thử

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test
npm.cmd run build
$env:PLAYWRIGHT_BROWSER_CHANNEL = 'msedge'
npm.cmd run test:e2e
```

Cấu hình trên dùng Microsoft Edge đã có. Khi để trống `PLAYWRIGHT_BROWSER_CHANNEL`, Playwright dùng Chromium đã được cài cho môi trường kiểm thử.

| Nghiệm thu web | Kiểm thử |
| --- | --- |
| Quyền theo dự án và vai trò, không tự duyệt, chỉ đúng Operator chạy job | `acceptance.spec.ts`, `developer.spec.ts`, `handoff.spec.ts` |
| Approval đã dùng, hủy hoặc hết hạn, revision cũ, HTTP trực tiếp bị chặn | `acceptance.spec.ts`, `developer.spec.ts` |
| Phiên 401, giới hạn đăng nhập, backup 503 và retry giữ idempotency key | `foundation.spec.ts`, `acceptance.spec.ts`, `developer.spec.ts` |
| Hash APK, cấp và nhận hạn mức, duyệt đôi và freeze | `extended.spec.ts`, `acceptance.spec.ts` |
| Nhãn form, focus bàn phím, tương phản nút đăng nhập và bố cục | `accessibility.spec.ts` ở 768px và 1280px |

## Việc còn mở

- Tích hợp các API nghiệp vụ vào OpenAPI và nghiệm thu Phase 8 với backend, app, thẻ, runner và Emulator thật.
- Kiểm chứng chữ ký/PIN/biên nhận trên phần cứng, vòng đời archive từ lần ký 33, xử lý mất nguồn và đối soát sau restore DB/NVM.
- Nghiệm thu lưu trữ ảnh, chuẩn hóa và giới hạn ảnh, tính nguyên tử của nhận/trừ hạn mức và commit nhóm trên backend cùng applet thật. Bộ web kiểm tra hành vi hợp đồng bằng MSW.

