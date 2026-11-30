export interface paths {
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Health */
        get: operations["health_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** ErrorBody */
        ErrorBody: {
            code: components["schemas"]["ErrorCode"];
            /** Message */
            message: string;
            /** Details */
            details?: {
                [key: string]: unknown;
            };
            /** Field Errors */
            field_errors?: components["schemas"]["FieldError"][];
        };
        /**
         * ErrorCode
         * @enum {string}
         */
        ErrorCode: "AUTH_INVALID" | "FORBIDDEN" | "APPROVER_MISMATCH" | "SELF_APPROVAL_FORBIDDEN" | "VERSION_CONFLICT" | "APPROVAL_CONSUMED" | "APPROVAL_REVOKED" | "DEVICE_BUSY" | "VALIDATION_ERROR" | "LOGIN_RATE_LIMITED" | "BACKEND_UNAVAILABLE" | "BACKUP_IN_PROGRESS" | "IDEMPOTENCY_KEY_REQUIRED" | "IDEMPOTENCY_KEY_CONFLICT" | "IDEMPOTENCY_IN_PROGRESS" | "CHALLENGE_SESSION_MISMATCH" | "QUOTA_INSUFFICIENT" | "QUOTA_RECONCILIATION_REQUIRED" | "GRANT_EXPIRED" | "GRANT_CANCELLED" | "GRANT_ALREADY_ACCEPTED" | "QUORUM_NOT_MET" | "APPROVAL_GROUP_INVALID" | "PROJECT_FROZEN" | "COMPARISON_STALE" | "PHOTO_TOO_LARGE" | "CARD_UPGRADE_REQUIRED" | "APK_TOO_LARGE" | "APK_POLICY_MISMATCH" | "INVALID_STATE" | "NOT_FOUND" | "HTTP_ERROR";
        /** ErrorResponse */
        ErrorResponse: {
            error: components["schemas"]["ErrorBody"];
        };
        /** FieldError */
        FieldError: {
            /** Field */
            field: string;
            /** Message */
            message: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    health_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: string;
                    };
                };
            };
            /** @description Request validation failed */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description API error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
}
