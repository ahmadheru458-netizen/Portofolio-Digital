# Security Specification — HumasLoka

## 1. Data Invariants
1. **Public Transparency vs. Write Authority**: `mou_partners`, `activity_gallery`, and `publication_proofs` are publicly readable (`get`, `list`) without login, but `create`, `update`, and `delete` require an active email-verified staff account (`isAuthorizedStaff()` with `email_verified == true`).
2. **PII Isolation (`partnership_inquiries`)**: Public visitors can submit new partnership inquiries (`create`) ONLY with `status == 'Baru'` and server-enforced `createdAt == request.time`. Because inquiries contain `email` and `phone` PII, `get`, `list`, `update`, and `delete` are strictly restricted to active verified staff (`isAuthorizedStaff()`).
3. **RBAC & Admin Protection (`admins`, `role_invites`, `role_requests`)**:
   - `isSuperAdmin()` requires `email_verified == true`, an active (`isActive == true`) `role == 'admin'` document in `/admins/{uid}`, and `getRoleDoc().email == request.auth.token.email.lower()` (or the verified Primary Admin email `ahmad.heru458@guru.smk.belajar.id`).
   - `role_invites` are strictly canonical lowercase email documents, single-use, and atomically consumed (`!existsAfter(...)`) when claiming an account.
   - Peer `admin` accounts cannot be demoted, disabled, or deleted except by the Primary Admin, and Primary Admin cannot be altered or deleted.
4. **Admin-Only Credential Reference (`admin_credentials`)**: Readable, writable, and deletable strictly by `isSuperAdmin()`, and atomically linked via `existsAfter(/admins/{credUid})` and matching email so orphaned credential records cannot exist.
5. **Immutable Audit, Temporal Integrity & Free Tier Storage Guardrails**: `createdAt` and `createdBy` (where present) are immutable after creation, `createdAt` / `updatedAt` must equal `request.time`, binary/base64 payloads are blocked (URLs strictly `^https?://.+` `<= 500` chars), keeping document payloads lightweight for Firebase Spark Free Tier.

## 2. Adversarial Payloads Blocked
1. **Unauthenticated MoU Create**: Anonymous/public client inserts into `mou_partners` -> `PERMISSION_DENIED`.
2. **Inactive / Revoked Staff Mutation**: Staff with `isActive: false` attempts write on `mou_partners` -> `PERMISSION_DENIED`.
3. **Unverified Staff or Admin Escalation**: Unverified Email/Password account (`email_verified: false`) attempts `isAuthorizedStaff()` or `isSuperAdmin()` read/write -> `PERMISSION_DENIED`.
4. **Token Email Mismatch Spoof**: User token email differs from `/admins/{uid}.email` -> `PERMISSION_DENIED`.
5. **Peer Admin Deletion**: Non-primary Admin attempts to delete or demote another `admin` -> `PERMISSION_DENIED`.
6. **Orphan Credential Write**: Writing `/admin_credentials/{uid}` without an active `/admins/{uid}` record -> `PERMISSION_DENIED`.
7. **Invite Reuse Attack**: Claiming `/admins/{uid}` from `/role_invites/{email}` without deleting the invite in the same batch -> `PERMISSION_DENIED`.
8. **Shadow Field Injection**: Extra unapproved field on any collection write -> `PERMISSION_DENIED`.
9. **Public PII Scraping on Inquiries**: Unauthenticated or non-staff user reads `partnership_inquiries` -> `PERMISSION_DENIED`.
10. **Timestamp Forgery / Immutable Tampering**: Client-supplied timestamp or modified `createdAt`/`createdBy` -> `PERMISSION_DENIED`.
11. **Oversized Document ID / Array Bomb / Base64 Blob**: ID > 128 chars, `images.size() > 10`, or URL > 500 chars -> `PERMISSION_DENIED`.
12. **Self-Assigned Admin Escalation**: Non-admin user writes `/admins/{uid}` directly -> `PERMISSION_DENIED`.
