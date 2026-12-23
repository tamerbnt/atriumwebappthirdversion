#!/usr/bin/env node
/**
 * Operator-only emergency recovery script to reset corrupted or unreadable owner 2FA
 * for a single business workspace.
 *
 * Requires:
 *   - SUPABASE_URL
 *   - SUPABASE_SERVICE_ROLE_KEY
 *   - --business-id <uuid>
 *   - --confirm-reset
 *   - Optional: --operator "<name or ticket>" --reason "<why>"
 *
 * Example:
 *   SUPABASE_URL=https://xxx.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=eyJ... \
 *   node scripts/ops/reset-owner-2fa.mjs \
 *     --business-id 00000000-0000-4000-8000-000000000001 \
 *     --operator "ops-oncall" \
 *     --reason "MFA_SECRET_ENCRYPTION_KEY rotated without backup" \
 *     --confirm-reset
 */

import { createClient } from '@supabase/supabase-js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return null;
  return process.argv[idx + 1] ?? '';
}

const businessId = (getArg('--business-id') || '').trim();
const confirmed = process.argv.includes('--confirm-reset');
const operator = (getArg('--operator') || process.env.USER || 'operator').trim();
const reason = (getArg('--reason') || 'Manual owner 2FA recovery reset').trim();

const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
  process.exit(1);
}
if (!businessId || !UUID_RE.test(businessId)) {
  console.error('Error: Provide a valid UUID via --business-id <uuid>.');
  process.exit(1);
}
if (!confirmed) {
  console.error('Refusing to run without explicit --confirm-reset flag.');
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const { data: existing, error: fetchErr } = await admin
    .from('security_workspace_policies')
    .select('id, account_id, business_id, owner_2fa_enabled, owner_2fa_secret_masked')
    .eq('business_id', businessId)
    .is('deleted_at', null)
    .maybeSingle();

  if (fetchErr) {
    console.error('Failed to query security_workspace_policies:', fetchErr.message);
    process.exit(1);
  }
  if (!existing) {
    console.error(`No active security_workspace_policies row found for business ${businessId}.`);
    process.exit(1);
  }

  const nowIso = new Date().toISOString();
  const clearPayload = {
    owner_2fa_enabled: false,
    owner_2fa_secret_encrypted: null,
    owner_2fa_secret_masked: null,
    owner_2fa_recovery_hashes: [],
    owner_2fa_pending_secret_encrypted: null,
    owner_2fa_pending_recovery_hashes: [],
    owner_2fa_pending_expires_at: null,
    owner_2fa_last_used_step: null,
    owner_2fa_verified_at: null,
    updated_at: nowIso,
  };

  let { error: updateErr } = await admin
    .from('security_workspace_policies')
    .update(clearPayload)
    .eq('id', existing.id);

  // Gracefully retry without delta columns if 202612210001 has not yet been applied
  if (updateErr && (updateErr.code === '42703' || updateErr.code === 'PGRST204')) {
    const {
      owner_2fa_pending_recovery_hashes: _p,
      owner_2fa_last_used_step: _l,
      ...legacyPayload
    } = clearPayload;
    const retry = await admin
      .from('security_workspace_policies')
      .update(legacyPayload)
      .eq('id', existing.id);
    updateErr = retry.error;
  }

  if (updateErr) {
    console.error('Failed to reset owner 2FA:', updateErr.message);
    process.exit(1);
  }

  // Clear active terminal lockouts so the owner can sign in and re-enroll
  await admin
    .from('staff_pin_lockouts')
    .delete()
    .eq('business_id', businessId);

  // Best-effort immutable audit log entry
  const { error: auditErr } = await admin.from('immutable_audit_logs').insert({
    account_id: existing.account_id,
    business_id: businessId,
    action: 'security.owner_2fa.operator_reset',
    entity_type: 'security_workspace_policy',
    entity_id: existing.id,
    metadata: {
      operator,
      reason,
      previous_enabled: Boolean(existing.owner_2fa_enabled),
      previous_masked: existing.owner_2fa_secret_masked || null,
      reset_at: nowIso,
    },
    created_at: nowIso,
  });

  if (auditErr) {
    console.warn('Warning: 2FA was reset, but audit log insert failed:', auditErr.message);
  }

  console.log(`Owner 2FA reset complete for business ${businessId}. Ask the owner to sign in and re-enroll immediately.`);
}

main().catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
