# Owner 2FA Recovery & Production Operations Runbook

## 1. Required Production Secrets

In production (`NODE_ENV=production` or `REQUIRE_PROD_SECRETS=true`), the server requires both secrets to be set and at least 16 characters long:

- `MFA_SECRET_ENCRYPTION_KEY` — AES-256 key material used to encrypt and decrypt stored owner TOTP secrets (`owner_2fa_secret_encrypted` and `owner_2fa_pending_secret_encrypted`).
- `MFA_STEP_UP_SECRET` — HMAC secret used to sign short-lived password step-up tokens (`ST1...`), signed MFA challenge tokens (`MCT1...`), and acting-staff tokens.

### Rotation Warning
Changing `MFA_SECRET_ENCRYPTION_KEY` without re-encrypting existing rows makes previously stored 2FA secrets unreadable. When that happens, Atrium **fails closed** with HTTP `503` and `errorCode: 'mfa_decryption_failed'`, stops retrying 6-digit codes, and displays a **Needs Recovery** status in Security Settings.

## 2. Database Migration Order

Apply migrations in order. The existing baseline security migrations are already in your repository:

1. `202612180007_session_lock_2fa_hardening.sql` (base encrypted/pending 2FA columns, RLS, column `REVOKE`s, `staff_pin_lockouts`)
2. `202612190003_persistent_rate_limits.sql` (`server_security_rate_limits` table and atomic RPCs)
3. **`202612300001_mfa_delta_and_atomic_lockout.sql`** (incremental additive delta):
   - Adds `owner_2fa_pending_recovery_hashes` (so starting re-enrollment does not overwrite active recovery codes before confirmation).
   - Adds `owner_2fa_last_used_step` (blocks replay of the same 6-digit TOTP code).
   - Adds `public.increment_staff_pin_lockout(...)` RPC for atomic concurrent lockout increments.

All additions are idempotent and safe to run on an existing production database.

## 3. Recovering a Locked-Out Owner (`mfa_decryption_failed`)

1. **Prefer restoring the original key first**: If `MFA_SECRET_ENCRYPTION_KEY` was accidentally changed or omitted during a deployment, restore the previous value and redeploy. Existing authenticator apps will work immediately.
2. **If the original key is permanently lost**: Run the operator-only reset CLI after verifying the owner's identity out-of-band:
   ```bash
   SUPABASE_URL="https://<project>.supabase.co" \
   SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
   node scripts/ops/reset-owner-2fa.mjs \
     --business-id "<business-uuid>" \
     --operator "<your-name-or-ticket>" \
     --reason "MFA_SECRET_ENCRYPTION_KEY rotated without backup" \
     --confirm-reset
   ```
3. The script clears encrypted 2FA fields, resets terminal lockouts for that business, and records `security.owner_2fa.operator_reset` in `immutable_audit_logs`.
4. Have the owner sign in with their password and immediately re-enroll 2FA under **Settings → Security**.

## 4. Docker / Railway Build Parity Check

`Dockerfile` and `railway.json` intentionally stay on `npm ci` with `package-lock.json`. Before deploying after dependency changes, verify in your main repo that `package-lock.json` is in sync with `package.json` by running `npm install --package-lock-only` if `npm ci` reports drift.
