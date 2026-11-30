# Hợp đồng API tạm cho mock ReleasePass

OpenAPI B0 đã có `GET /health` và schema lỗi. Danh mục dưới đây ghi các endpoint nghiệp vụ còn thiếu. Web dùng các giả định này trên MSW đến khi có OpenAPI tương ứng. Quyền ghi theo vai trò trong dự án, trừ Admin toàn hệ thống. Đọc dự án cho phép thành viên hoặc Admin.

## Quy ước chung

Payload và kết quả mặc định là JSON. `Id` là chuỗi UUID, `Epoch` là số nguyên giây, `Decimal` là chuỗi số nguyên thập phân, `Hash` là SHA-256 hex. Dấu `?` trên field nghĩa là có thể bỏ qua, `T|null` nghĩa là nullable. Danh sách thường trả mảng trực tiếp. `Page<T>` là `{items:T[],next_cursor:string|null}`. `OffsetPage<T>` là `{items:T[],offset:number,limit:number,total:number}`. `—` nghĩa là không có body hoặc query. `204` là body rỗng.

Mọi response có `X-Correlation-ID`. API trừ login và các route runner dùng Bearer. `K` yêu cầu `Idempotency-Key` 8–128 ký tự. Lỗi chung lấy từ enum OpenAPI B0 và dùng envelope `{error:{code,message,details,field_errors:[{field,message}]}}`. API bảo vệ trả `401 AUTH_INVALID` hoặc `403 FORBIDDEN`. Dữ liệu sai schema trả `422 VALIDATION_ERROR`. Tài nguyên thiếu trả `404 NOT_FOUND` trong phạm vi được phép đọc. Mutation trả `503 BACKUP_IN_PROGRESS` kèm `Retry-After` khi bảo trì. K có thể trả `400 IDEMPOTENCY_KEY_REQUIRED` hoặc `409 IDEMPOTENCY_KEY_CONFLICT/IDEMPOTENCY_IN_PROGRESS`. Mọi thay đổi trạng thái có revision hoặc expected_version trả `409 VERSION_CONFLICT` khi dữ liệu cũ. Bảng ghi thêm các lỗi nghiệp vụ riêng.

## Kiểu dữ liệu cơ sở

```text
Role = DEVELOPER | APPROVER | OPERATOR | AUDITOR
Membership = {project_id:Id,project_name:string,role:Role}
User = {id:Id,username:string,active:boolean,is_admin:boolean}
Me = User & {memberships:Membership[]}
Project = {id:Id,name:string}
Member = {id:Id,username:string,display_name:string|null,roles:Role[]}
Policy = {package_name:string,certificate_sha256:Hash,version:number}
Environment = {id:Id,project_id:Id,name:string}
Device = {id:Id,environment_id:Id,name:string,serial:string,runner_id:Id|null}
Runner = {id:Id,name:string,active:boolean,created_at:Epoch,last_seen_at:Epoch|null}
Artifact = {id:Id,project_id:Id,sha256:Hash,size:number,package_name:string,
            version_name:string,version_code:Decimal,certificate_sha256:Hash,
            permissions:string[],min_sdk:number|null,target_sdk:number|null,
            uploaded_by:Id,created_at:Epoch}
Draft = {project_id:Id,artifact_id:Id,environment_id:Id,device_id:Id,
         approver_id:Id,reason:string}
Revision = {revision:number}
RequestStatus = DRAFT | PENDING_APPROVAL | APPROVED | REJECTED | WITHDRAWN | PARTIALLY_APPROVED
ReleaseRequest = Omit<Draft,approver_id> & {id:Id,release_id:Id,requester_id:Id,
                 approver_id:Id|null,action:RELEASE|ROLLBACK,status:RequestStatus,revision:number,
                 target_deployment_id:Id|null,base_deployment_id:Id|null,
                 created_at:Epoch,updated_at:Epoch}
Approval = {id:Id,request_id:Id,revision:number,approver_id:Id,card_id:Id,
            key_version:number,descriptor_hash:Hash,sign_counter:Decimal,
            signature_hex:string,status:ISSUED|CONSUMED|REVOKED|EXPIRED|INVALIDATED,
            issued_at:Epoch,expires_at:Epoch,revoked_reason:string|null,revoked_by:Id|null,
            effective:boolean,effective_reasons:string[]}
Job = {id:Id,request_id:Id,approval_id:Id|null,device_id:Id,runner_id:Id,prepared_by:Id,
       status:PREPARED|STARTED|SUCCEEDED|FAILED|UNKNOWN|CANCELLED,
       installed_sha256:Hash|null,observed_version_code:Decimal|null,
       prepared_at:Epoch,started_at:Epoch|null,finished_at:Epoch|null,reason:string|null}
Revocation = {id:Id,approval_id:Id,actor_id:Id,reason:string,created_at:Epoch}
Card = {id:Id,owner_id:Id,status:ACTIVE|REVOKED,revoked_at:Epoch|null,
        revoked_reason:string|null,revocation_synced_to_card_at:Epoch|null,
        key_version:number,fingerprint:Hash,key_validity_days:number,pin_validity_days:number,
        key_status:VALID|EXPIRING|EXPIRED,pin_status:VALID|EXPIRING|EXPIRED,
        key_expires_at:Epoch,pin_expires_at:Epoch,pin_changed_at:Epoch|null,last_sign_counter:Decimal}
CardKey = {card_id:Id,key_version:number,public_key_hex:string,fingerprint:Hash,
           valid_from:Epoch,expires_at:Epoch}
Profile = {display_name:string,employee_code:string,email:string|null,department:string|null,
           card_id:Id|null,profile_version:number,synced_at:Epoch|null}
Enrollment = {id:Id,user_id:Id,card_id:Id,nonce:string,expires_at:Epoch}
Descriptor = {domain:"releasepass.decision.v1",action:RELEASE|ROLLBACK|REVOKE_APPROVAL,
              challenge_id:Id,nonce:string,request_id:Id,revision:number,project_id:Id,
              environment_id:Id,device_id:Id,artifact_id:Id,artifact_sha256:Hash,package_name:string,
              version_code:Decimal,certificate_sha256:Hash,base_deployment_id:Id|null,
              approver_user_id:Id,card_id:Id,key_version:number,expires_at:Epoch,
              policy_hash?:Hash,approval_group_id?:Id,comparison_version?:Hash}
Challenge = {id:Id,request_id:Id,revision:number,card_id:Id,key_version:number,
             action:RELEASE|ROLLBACK|REVOKE_APPROVAL,descriptor:Descriptor,
             descriptor_hash:Hash,expires_at:Epoch,completed_at:Epoch|null}
Receipt = {id:Id,card_id:Id,key_version:number,descriptor_hash:Hash,
           sign_counter:Decimal,signature_hex:string,archived_at:Epoch}
Audit = {id:Decimal,actor:string,action:string,entity_type:string,entity_id:string,
         project_id:Id|null,correlation_id:string,created_at:Epoch,payload:object}
```

## Hiện có theo tài liệu kiến trúc mục 4

| Method và path | Quyền | Header thêm | Body hoặc query | Response | Lỗi riêng |
| --- | --- | --- | --- | --- | --- |
| POST /auth/login | Công khai | — | {username:string,password:string} | {token:string,expires_at:Epoch} | 401 AUTH_INVALID, 429 LOGIN_RATE_LIMITED + Retry-After |
| POST /auth/logout | Phiên hiện tại | — | — | 204 | — |
| GET /me | Phiên hiện tại | — | — | Me | — |
| GET /users | Admin | — | — | User[] | — |
| POST /users | Admin | — | {username:string,password:string} | User | 409 INVALID_STATE |
| POST /users/{user_id}/state | Admin, không tự disable | — | {active:boolean} | User | 409 INVALID_STATE |
| GET /projects | Thành viên hoặc Admin | — | — | Project[] | — |
| POST /projects | Admin | — | {name:string} | Project | — |
| POST /projects/{project_id}/members | Admin | — | {user_id:Id,role:Role} | Member | 409 INVALID_STATE |
| DELETE /projects/{project_id}/members/{user_id}/{role} | Admin | — | — | 204 | — |
| GET /projects/{project_id}/apk-policy | Đọc dự án | — | — | Policy | — |
| PUT /projects/{project_id}/apk-policy | Admin | — | {package_name:string,certificate_sha256:Hash,expected_version?:number} | Policy | — |
| GET /projects/{project_id}/environments | Đọc dự án | — | — | Environment[] | — |
| POST /projects/{project_id}/environments | Admin | K | {name:string} | Environment | — |
| GET /environments/{environment_id}/devices | Đọc dự án | — | — | Device[] | — |
| POST /environments/{environment_id}/devices | Admin | K | {name:string,serial:string} | Device | serial phải khớp emulator-N |
| POST /runners | Admin, token sao chép sang máy runner | K | {name:string} | Runner & {token:string} | — |
| POST /devices/{device_id}/runner | Admin | — | {runner_id:Id} | Device | 409 DEVICE_BUSY |
| POST /artifacts | Developer | K, application/octet-stream | Query {project_id:Id}, byte APK | Artifact | 413 APK_TOO_LARGE, 409 APK_POLICY_MISMATCH |
| GET /artifacts | Đọc dự án | — | Query {project_id:Id} | Artifact[] | — |
| GET /artifacts/{artifact_id} | Đọc dự án | — | — | Artifact | — |
| GET /artifacts/{artifact_id}/download | Đọc dự án | — | — | APK application/octet-stream | — |
| POST /release-requests | Developer | K | Draft | ReleaseRequest | 403 SELF_APPROVAL_FORBIDDEN/APPROVER_MISMATCH |
| GET /release-requests | Đọc dự án | — | Query {project_id:Id} | ReleaseRequest[] | — |
| GET /release-requests/{request_id} | Đọc dự án | — | — | ReleaseRequest | — |
| PUT /release-requests/{request_id} | Developer tạo yêu cầu, DRAFT | K | Draft & Revision | ReleaseRequest | 403 SELF_APPROVAL_FORBIDDEN/APPROVER_MISMATCH, 409 INVALID_STATE |
| POST /release-requests/{request_id}/submit | Developer tạo yêu cầu | K | Revision | ReleaseRequest | 409 INVALID_STATE |
| POST /release-requests/{request_id}/withdraw | Người tạo yêu cầu | K | Revision | ReleaseRequest | 409 INVALID_STATE |
| POST /release-requests/{request_id}/reject | Approver được chỉ định | K | Revision & {reason:string} | ReleaseRequest | 403 APPROVER_MISMATCH, 409 INVALID_STATE |
| POST /release-requests/{request_id}/resubmit | Developer tạo yêu cầu | K | Revision | ReleaseRequest | 409 INVALID_STATE |
| POST /rollback-requests | Developer | K | {target_deployment_id:Id,approver_id:Id,reason:string} | ReleaseRequest | 403 SELF_APPROVAL_FORBIDDEN/APPROVER_MISMATCH, 409 INVALID_STATE |
| POST /release-requests/{request_id}/signing-challenges | Approver được chỉ định, app | K | Revision & {card_id:Id} | Challenge | 403 APPROVER_MISMATCH, 409 INVALID_STATE |
| GET /signing-challenges/{challenge_id} | Approver, cùng phiên app | — | — | Challenge | 403 CHALLENGE_SESSION_MISMATCH |
| POST /signing-challenges/{challenge_id}/complete | Approver, cùng phiên app | K | {sign_counter:Decimal,signature_hex:string} | Approval, hoặc Revocation khi hủy | 403 CHALLENGE_SESSION_MISMATCH, 409 INVALID_STATE |
| POST /approvals/{approval_id}/revocation-challenges | Approver được chỉ định, app | K | {card_id:Id,reason:string} | Challenge | 403 APPROVER_MISMATCH, 409 APPROVAL_CONSUMED |
| GET /approvals/{approval_id} | Đọc dự án | — | — | Approval | — |
| GET /release-requests/{request_id}/approvals | Đọc dự án | — | — | Approval[] | — |
| POST /deployments/prepare | Operator | K | {approval_id:Id,runner_id:Id} | Job | 409 APPROVAL_CONSUMED/APPROVAL_REVOKED/DEVICE_BUSY |
| GET /deployments/{deployment_id} | Đọc dự án | — | — | Job | — |
| POST /approvals/{approval_id}/emergency-revoke | Admin | — | {reason:string} | Approval | 409 APPROVAL_CONSUMED |
| POST /deployments/{deployment_id}/mark-unknown | Admin | — | {reason:string} | Job | 409 INVALID_STATE |
| GET /devices/{device_id}/deployments | Đọc dự án | — | — | {current_deployment_id:Id|null,jobs:Job[]} | — |
| GET /projects/{project_id}/history | Đọc dự án | — | — | {requests:ReleaseRequest[],approvals:Approval[],deployments:Job[],revocations:Revocation[]} | — |
| GET /projects/{project_id}/history.csv | Đọc dự án | — | — | CSV text/csv | — |
| GET /audit-events | Admin | — | Query {limit?:number} từ 1 đến 500 | Audit[] | — |
| GET /cards | Chủ thẻ hoặc Admin | — | — | Card[] | — |
| GET /cards/{card_id} | Chủ thẻ hoặc Admin | — | — | Card | — |
| GET /cards/key-notices | Chủ thẻ hoặc Admin | — | — | Card[] theo hạn khóa | — |
| GET /cards/pin-notices | Chủ thẻ hoặc Admin | — | — | Card[] theo hạn PIN | — |
| GET /cards/{card_id}/keys | Chủ thẻ hoặc Admin | — | — | CardKey[] | — |
| POST /cards/{card_id}/revoke | Admin | — | {reason:string} | Card | 409 INVALID_STATE |
| POST /cards/{card_id}/rotation-policy | Admin | — | {key_validity_days:number} từ 1 đến 365 | Card | — |
| POST /cards/{card_id}/pin-policy | Admin | — | {pin_validity_days:number} từ 1 đến 365 | Card | — |
| POST /cards/enrollments | Admin trên app | — | {user_id:Id,key_validity_days:number,pin_validity_days:number} | Enrollment | 409 INVALID_STATE |
| POST /cards/enrollments/{enrollment_id}/complete | Cùng Admin trên app | — | {public_key_hex:string,proof_signature_hex:string} | Card | 409 INVALID_STATE |
| GET /me/profile | Tài khoản hiện tại | — | — | Profile | — |
| GET /me/receipt-archives | Tài khoản hiện tại | — | Query {offset?:number,limit?:number} | OffsetPage<Receipt> | — |
| GET /cards/{card_id}/receipt-archives | Chủ thẻ hoặc Admin | — | Query {offset?:number,limit?:number} | OffsetPage<Receipt> | — |

### API app, bridge và runner liên quan

Các route này phục vụ đối chiếu luồng handoff. Web chỉ trao ID.

| Method và path | Quyền | Header thêm | Body | Response | Lỗi riêng |
| --- | --- | --- | --- | --- | --- |
| GET /runner/jobs/{deployment_id}/bundle | Runner bind thiết bị | X-Runner-Token | — | {approval:Approval|null,approval_group:ApprovalGroup|null,artifact_sha256:Hash,package_name:string,version_code:Decimal,certificate_sha256:Hash} | 409 INVALID_STATE |
| GET /runner/jobs/{deployment_id}/artifact | Runner bind thiết bị | X-Runner-Token | — | byte APK | — |
| POST /runner/jobs/{deployment_id}/commit | Runner bind và đúng Operator đã prepare | X-Runner-Token, Bearer, K | — | Job | 409 APPROVAL_CONSUMED/APPROVAL_REVOKED/DEVICE_BUSY/PROJECT_FROZEN/QUORUM_NOT_MET |
| POST /runner/jobs/{deployment_id}/report | Runner bind | X-Runner-Token, K | {result:SUCCEEDED\|FAILED,installed_sha256:Hash|null,observed_version_code:Decimal|null,message:string} | Job | 409 INVALID_STATE |
| POST /cards/{card_id}/receipt-archives | Chủ thẻ trên app | K | {receipts:Omit<Receipt,id\|card_id\|archived_at>[]} tối đa 32 mục | Receipt[] | 409 INVALID_STATE |
| POST /cards/{card_id}/pin-events | Chủ thẻ trên app | K | {key_version:number,sign_counter:Decimal,signature_hex:string} | Card | 409 INVALID_STATE |
| POST /cards/{card_id}/revocation-sync | Admin trên app | K | {expected_version:number,key_version:number,signature_hex:string} | Card | 409 INVALID_STATE |

`POST /deployments/{deployment_id}/run` là route bridge. App của Operator đã prepare gọi bằng pairing của workstation. Schema bridge thuộc hợp đồng riêng.

## Mở rộng mục 8 và 13

```text
GrantStatus = PENDING_ACCEPTANCE | CLAIMING | PENDING_RECONCILIATION | ACCEPTED | EXPIRED | CANCELLED
Quota = {card_id:Id,balance:Decimal,as_of:Epoch,pending_transactions:number,
         sync_status:SYNCED|PENDING_RECONCILIATION}
Grant = {id:Id,card_id:Id,owner_id:Id,granted_by:Id,amount:Decimal,reason:string,
         claim_expires_at:Epoch,created_at:Epoch,accepted_at:Epoch|null,
         status:GrantStatus,version:number,operation_id:Id|null}
QuotaTransaction = {transaction_id:Id,type:GRANT_RECEIVED|APPROVAL_SPENT,card_id:Id,
                    owner_id:Id,granted_by:Id|null,project_id:Id|null,request_id:Id|null,
                    revision:number|null,decision:RELEASE|ROLLBACK|null,delta:Decimal,
                    balance_before:Decimal,balance_after:Decimal,grant_id:Id|null,
                    operation_id:Id,key_version:number,sign_counter:Decimal,created_at:Epoch,
                    status:RECONCILED|PENDING_RECONCILIATION,descriptor_hash:Hash,signature_hex:string}
TransactionQuery = {card_id?:Id,type?:QuotaTransaction.type,status?:QuotaTransaction.status,
                    from?:Epoch,to?:Epoch,cursor?:string,limit?:number}
ProfileV3 = Profile & {job_title:string|null,photo_sha256:Hash|null,
                       photo_content_type:"image/jpeg"|"image/png"|null,
                       card_status:ACTIVE|REVOKED}
            # card_status: trạng thái thẻ hiện tại, tách khỏi profile_version để web
            # hiển thị thẻ đã thu hồi mà không suy ra từ hồ sơ.
Comparison = {base_deployment_id:Id|null,baseline:Artifact|null,proposed:Artifact,
              permissions_added:string[],permissions_removed:string[],
              policy_warnings:string[],comparison_version:Hash}
Check = {ok:boolean,reason:string|null}
Evidence = {descriptor:Descriptor,descriptor_hash:Hash,artifact_sha256:Hash,
            key_version:number,fingerprint:Hash,sign_counter:Decimal,signature_hex:string}
Verification = {signature_valid:Check,descriptor_matches_request:Check,artifact_hash_valid:Check,
                quorum_met:Check,card_key_pin_valid:Check,approval_status:Check,
                project_frozen:Check,checked_at:Epoch,can_deploy:boolean,
                evidence:Evidence[]}
            # evidence: một phần tử cho mỗi chữ ký của vòng duyệt hiện tại (1 hoặc 2),
            # mảng rỗng khi chưa có chữ ký. Không bao giờ chứa private key hay PIN.
EnvironmentApprovalPolicy = {environment_id:Id,required_approvals:1|2}
ApprovalPolicy = {project_id:Id,policy_version:number,environments:EnvironmentApprovalPolicy[]}
ReleaseControl = {project_id:Id,frozen:boolean,version:number,reason:string|null,
                  changed_by:Id|null,changed_by_username?:string,changed_at:Epoch|null}
            # changed_by_username: tên đăng nhập của changed_by để hiện trên banner khóa
            # cho mọi thành viên; bỏ qua khi changed_by là null.
ApprovalGroup = {id:Id,request_id:Id,revision:number,required_count:1|2,signed_count:number,
                 policy_hash:Hash,status:PENDING|PARTIALLY_APPROVED|APPROVED|CONSUMED|INVALIDATED,
                 members:{approver_id:Id,approval_id:Id|null,expires_at:Epoch|null}[],
                 effective:boolean,effective_reasons:string[]}
ReleaseRequestV2 = ReleaseRequest & {approver_ids:Id[],approval_group_id:Id|null,
                                     approval_group:ApprovalGroup|null,policy_version:number|null,
                                     signed_approver_ids:Id[],approval_round_invalidated:boolean}
            # signed_approver_ids: các approver trong approver_ids đã ký và chữ ký còn hiệu lực
            #   ở revision hiện tại (dùng cho tiến độ 0/2, 1/2, 2/2).
            # approval_round_invalidated: true khi vòng duyệt của revision hiện tại đã mất hiệu lực
            #   (một chữ ký bị hủy/hết hạn/mất quyền, hoặc bị freeze hủy); khi đó không ký hay
            #   từ chối tiếp được, Developer phải resubmit để tạo revision mới.
            # Web cũng đọc hai field này (tùy chọn) trên response của API một người.
DraftV2 = Omit<Draft,approver_id> & {approver_ids:Id[]}
```

| Method và path | Quyền | Header thêm | Body hoặc query | Response | Lỗi riêng |
| --- | --- | --- | --- | --- | --- |
| GET /projects/{project_id}/members | Đọc dự án | — | — | Member[] đang active | — |
| GET /runners | Admin | — | — | Runner[] | — |
| POST /runners/{runner_id}/disable | Admin | K | {expected_version:number} | Runner | 409 INVALID_STATE |
| POST /runners/{runner_id}/rotate-token | Admin trên workstation | K | {expected_version:number} | Runner & {token:string} | 409 INVALID_STATE |
| GET /me/profile | Chủ tài khoản | — | — | ProfileV3 khi bật profileV3 | — |
| GET /me/profile/photo | Chủ tài khoản | — | — | byte JPEG/PNG | — |
| GET /cards/{card_id}/profile/photo | Chủ thẻ hoặc Admin | — | — | byte JPEG/PNG | — |
| GET /me/quota | Chủ tài khoản | — | — | Quota | CARD_UPGRADE_REQUIRED |
| GET /cards/{card_id}/quota | Chủ thẻ hoặc Admin | — | — | Quota | CARD_UPGRADE_REQUIRED |
| POST /cards/{card_id}/quota-grants | Admin | K | {amount:Decimal,reason:string,claim_expires_at:Epoch} | Grant | CARD_UPGRADE_REQUIRED, QUOTA_RECONCILIATION_REQUIRED |
| GET /cards/{card_id}/quota-grants | Chủ thẻ hoặc Admin | — | Query {status?:GrantStatus,cursor?:string,limit?:number} | Page<Grant> | — |
| POST /quota-grants/{grant_id}/cancel | Admin | K | {expected_version:number,reason:string} | Grant | 409 GRANT_ALREADY_ACCEPTED/GRANT_EXPIRED/INVALID_STATE |
| GET /me/quota-transactions | Chủ tài khoản | — | TransactionQuery | Page<QuotaTransaction> | — |
| GET /projects/{project_id}/quota-transactions | Đọc dự án | — | TransactionQuery | Page<QuotaTransaction trừ balance_before/balance_after> | — |
| GET /cards/{card_id}/quota-transactions | Chủ thẻ hoặc Admin | — | TransactionQuery | Page<QuotaTransaction> | — |
| GET /release-requests/{request_id}/comparison | Đọc dự án | — | — | Comparison | — |
| GET /release-requests/{request_id}/verification | Đọc dự án | — | — | Verification | — |
| POST /release-requests/{request_id}/verification-tests | Đọc dự án, chỉ lab | K, application/octet-stream | byte APK bản sao | Verification | 413 APK_TOO_LARGE |
| GET /projects/{project_id}/approval-policy | Đọc dự án | — | — | ApprovalPolicy | — |
| PUT /projects/{project_id}/approval-policy | Admin | K | {expected_version:number,environments:EnvironmentApprovalPolicy[]} | ApprovalPolicy | — |
| GET /projects/{project_id}/release-control | Đọc dự án | — | — | ReleaseControl | — |
| POST /projects/{project_id}/freeze | Admin | K | {expected_version:number,reason:string} | ReleaseControl | 409 INVALID_STATE |
| POST /projects/{project_id}/unfreeze | Admin | K | {expected_version:number,reason:string} | ReleaseControl | 409 INVALID_STATE |
| GET /release-requests/{request_id}/approval-group | Đọc dự án | — | — | ApprovalGroup | — |
| POST /v2/release-requests | Developer | K | DraftV2 | ReleaseRequestV2 | 403 SELF_APPROVAL_FORBIDDEN/APPROVER_MISMATCH, 409 QUORUM_NOT_MET |
| PUT /v2/release-requests/{request_id} | Developer tạo yêu cầu, DRAFT | K | DraftV2 & Revision | ReleaseRequestV2 | 403 SELF_APPROVAL_FORBIDDEN/APPROVER_MISMATCH, 409 INVALID_STATE/QUORUM_NOT_MET |
| POST /v2/rollback-requests | Developer | K | {target_deployment_id:Id,approver_ids:Id[],reason:string} | ReleaseRequestV2 | 403 SELF_APPROVAL_FORBIDDEN, 409 QUORUM_NOT_MET |
| POST /v2/release-requests/{request_id}/signing-challenges | Approver được chỉ định, app | K | Revision & {card_id:Id,comparison_version:Hash,comparison_ack:true} | Challenge | 409 COMPARISON_STALE/PROJECT_FROZEN/QUOTA_INSUFFICIENT |
| POST /v2/deployments/prepare | Operator | K | {approval_group_id:Id,runner_id:Id} | Job & {approval_group_id:Id} | 409 QUORUM_NOT_MET/APPROVAL_GROUP_INVALID/PROJECT_FROZEN/DEVICE_BUSY |

Phân trang, lọc nâng cao, deep link, backup status, đổi/reset mật khẩu và đổi `is_admin` ở mục 8 chờ hợp đồng cụ thể. Dashboard dùng các API danh sách. Luồng nhận hạn mức, đồng bộ hồ sơ và kiểm chứng receipt thuộc app/backend, chưa chọn đường dẫn hoặc schema chứng từ từ phía web. Các path `/v2` trên đây là giả định phân biệt payload duyệt đôi trong mock, cần xác nhận khi backend B7 xuất OpenAPI.

## Cách dùng trong Phase 1

Dashboard ghép danh sách environment, device và deployment theo dự án. Mỗi thiết bị ưu tiên lượt PREPARED, STARTED hoặc UNKNOWN đang cần theo dõi, rồi mới hiển thị bản cài hiện hành theo current_deployment_id. Cảnh báo từ API thẻ được lọc theo owner_id của tài khoản đang dùng, kể cả Admin.

MSW dùng phiên và giới hạn đăng nhập trong bộ nhớ của trang. Một username được thử sai năm lần trong 15 phút trước khi lượt tiếp theo nhận 429. Trình duyệt phát request từ loopback nên mock dùng username làm khóa thử sai. Tài khoản và fixture xem trong src/mocks/README.md.

## Cách dùng trong Phase 2

- Trang chi tiết ghép dữ liệu từ yêu cầu, APK, môi trường và thiết bị. Lịch sử của yêu cầu trình bày các mốc thời gian có trong yêu cầu, lượt duyệt, thu hồi và lượt triển khai cùng dự án. Các lần chuyển trạng thái trung gian cần hợp đồng request events nếu muốn hiển thị đầy đủ.
- Web dùng danh sách thành viên đang active để hiện tên người dùng khi bật members. Bản ghi lịch sử không có tên trong danh sách sẽ hiện ID.
- Trang triển khai tải lại danh sách job của thiết bị đang chọn sau mỗi 10 giây khi tab hiển thị. Các lần tải định kỳ dừng khi phiên hết hoặc API trả 403.
- Mock dùng metadata và nội dung APK từ bộ fixture dev trong repo. CSV mock gồm deployment_id, request_id, status, installed_sha256 và observed_version_code. Chữ ký biên nhận mock là dữ liệu minh họa để kiểm thử hiển thị.

## Cách dùng trong Phase 3

- Sửa bản nháp tăng revision. Gửi duyệt và rút giữ revision hiện tại. Gửi lại yêu cầu đã duyệt nhưng approval hết hiệu lực tăng revision và vô hiệu các approval ISSUED của vòng cũ.
- Rollback chọn lượt SUCCEEDED trước bản cài hiện hành của cùng thiết bị. Khi tạo yêu cầu, mock gán base_deployment_id theo bản hiện hành và đối chiếu lại khi gửi. Bản nháp rollback cho sửa lý do và người duyệt, giữ APK và đích theo lượt đã chọn.
- Upload dùng raw application/octet-stream qua XMLHttpRequest để hiển thị tiến trình. Công thức hash chỉ chạy trong MSW để nhận diện fixture dev và mô phỏng policy. Mock nhận hai APK mẫu dùng chứng chỉ chính, trả lại artifact cũ nếu hash đã tồn tại trong dự án, và từ chối APK ngoài bộ mẫu. API backend thật sẽ kiểm tra metadata và chứng chỉ APK theo B2.
- Khi mất phản hồi, nút Thử lại gửi snapshot gốc với cùng Idempotency-Key. Bản ghi replay và dữ liệu mutation của MSW nằm trong bộ nhớ trang.

## Cách dùng trong Phase 4

- Hàng chờ duyệt ghép danh sách yêu cầu của các dự án mà tài khoản có vai trò APPROVER. Prepare dùng lượt duyệt còn hiệu lực của đúng revision và thiết bị từ lịch sử dự án. Bộ chọn runner dùng runner_id đã gán trên thiết bị vì danh sách runner thuộc quyền Admin.
- Khi mở hướng dẫn ký hoặc hủy, web tải lại lượt duyệt sau mỗi 5 giây khi tab hiển thị. Chi tiết lượt triển khai tải GET /deployments/{id} mỗi 5 giây ở trạng thái PREPARED/STARTED. Web hiển thị kết quả từ API.
- POST reject và prepare yêu cầu Idempotency-Key. Emergency revoke và mark unknown gửi body {reason} theo hợp đồng mục 4, chỉ gọi khi Admin xác nhận. Khi lỗi, web tải lại để đối chiếu trạng thái.
- Nút mô phỏng app và đường dẫn /api/mock/handoff/{kind}/{id} chỉ hoạt động trong dev mock. MSW cập nhật lượt duyệt và trạng thái triển khai sau khoảng chờ, còn bản web tích hợp chỉ trao ID sang app.

## Cách dùng trong Phase 5

- Quản trị dự án và môi trường dùng dự án đang chọn trên thanh đầu trang. Danh sách thành viên chỉ gồm tài khoản active. Khi thiếu danh sách, Admin gán hoặc gỡ theo tài khoản và role đã chọn. Vai trò của tài khoản vô hiệu hóa vẫn có thể được gỡ.
- PUT apk-policy khi cập nhật gửi expected_version. Khi dự án chưa có chính sách, GET trả 404 và lần lưu đầu tiên bỏ trường phiên bản. Thay đổi policy mock ảnh hưởng các lượt upload APK sau đó.
- Token runner hiển thị trong dialog ngay sau POST tạo runner và được xóa khi đóng. GET runners và audit không trả token. Ở chế độ tắt runnerList, nhập runner_id thủ công để gán thiết bị.
- Thay đổi chu kỳ khóa/PIN áp dụng cho lần đổi tiếp theo. Thu hồi web đặt REVOKED và giữ revocation_synced_to_card_at rỗng trong mock. Cấp hoặc đồng bộ thẻ diễn ra trên app Admin.
- Audit mock ghi sự kiện quản trị Phase 5 với correlation ID cùng response, không kèm mật khẩu hay token. Web lọc trên tập tối đa 500 mục đã tải và dùng giờ Việt Nam cho ngày lọc.

## Cách dùng trong Phase 6

- Hồ sơ V3 bổ sung card_status để tách trạng thái thẻ khỏi phiên bản hồ sơ. Web tải ảnh với Bearer và dùng URL blob tạm. Chỉnh sửa hồ sơ và nhận khoản cấp là thao tác trên app. multi1 mô phỏng thẻ V2; admin_appr có giao dịch chờ đối soát.
- Quota và ledger dùng chuỗi số thập phân. Mock phân trang từ một ID làm mốc. Ngày hết hạn nhập theo giờ Việt Nam. Khi nhận qua app mock, quota và ledger chỉ đổi sau khi mock ghi nhận thành công. Lịch sử quota cấp dự án loại số dư trước/sau.
- So sánh tính version từ bản cài hiện hành, hash APK, request/revision và phiên bản APK policy. Kiểm chứng trả evidence gồm descriptor, descriptor_hash, artifact_sha256, key_version, fingerprint, sign_counter và signature_hex. Mock dùng bằng chứng ký giả lập, còn hash được kiểm tra trên byte của fixture hoặc bản sao được gửi. Bản sao không thay artifact đã lưu.
- Với môi trường duyệt đôi, tạo/sửa/rollback dùng /v2 và approver_ids. Luồng một người giữ hợp đồng hiện hành. Response yêu cầu có thêm approval_group_id, signed_approver_ids và approval_round_invalidated khi áp dụng. Nhóm chụp policy khi gửi, chỉ prepare theo approval_group_id khi đủ chữ ký còn hiệu lực. Nhóm bị vô hiệu hóa cần revision mới.
- Freeze/unfreeze dùng expected_version, lý do và Idempotency-Key. Release control trả changed_by là user ID và changed_by_username nếu có. Freeze hủy vòng chưa dùng và job PREPARED, để job STARTED/UNKNOWN tiếp tục báo cáo hoặc đối soát. Unfreeze giữ các bản ghi đã hủy.
- Mock có mẫu cho 11 lỗi mới mục 13. Các nút mô phỏng và kiểm thử bản sao chỉ hiển thị trong dev mock. Trước khi bật các feature flag với API thật, cần đối chiếu OpenAPI khi tích hợp.
