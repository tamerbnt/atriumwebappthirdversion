import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { AtriumButton } from '../../ui/AtriumButton';
import {
  referralService,
  type ReferralStatus,
  type ReferralSummaryItem,
  type ReferralSummaryResponse,
} from '../../../lib/supabase/services/referralService';
import type { SupportedLanguage } from '../../../types/index';

export interface ReferralProgramCardProps {
  language: SupportedLanguage;
  isOwner: boolean;
  isLifetime: boolean;
}

function getStatusMeta(
  status: ReferralStatus,
  isAr: boolean,
  isFr: boolean
): { label: string; className: string } {
  switch (status) {
    case 'rewarded':
      return {
        label: isAr ? 'تم فتح +1 شهر' : isFr ? '+1 mois débloqué' : '+1 month unlocked',
        className: 'text-[var(--ok-fg)] bg-[var(--ok-bg,var(--surface-2))]',
      };
    case 'pending_review':
      return {
        label: isAr ? 'قيد المراجعة' : isFr ? 'En vérification' : 'Under review',
        className: 'text-[var(--warn-fg,var(--ink))] bg-[var(--warn-bg,var(--surface-2))]',
      };
    case 'qualifying':
      return {
        label: isAr ? 'قيد التفعيل' : isFr ? 'En progression' : 'In progress',
        className: 'text-[var(--ink)] bg-[var(--surface-2)]',
      };
    case 'signed_up':
      return {
        label: isAr ? 'مسجّل' : isFr ? 'Inscrit' : 'Signed up',
        className: 'text-[var(--muted)] bg-[var(--surface-2)]',
      };
    case 'capped_no_reward':
      return {
        label: isAr ? 'تم بلوغ الحد (5/5)' : isFr ? 'Plafond atteint (5/5)' : 'Cap reached (5/5)',
        className: 'text-[var(--muted)] bg-[var(--surface-2)]',
      };
    case 'expired':
      return {
        label: isAr ? 'منتهي الصلاحية' : isFr ? 'Expiré' : 'Expired',
        className: 'text-[var(--text-3)] bg-[var(--surface-2)]',
      };
    case 'rejected':
    case 'voided':
      return {
        label: isAr ? 'غير مؤهل' : isFr ? 'Non éligible' : 'Not eligible',
        className: 'text-[var(--text-3)] bg-[var(--surface-2)]',
      };
    default:
      return {
        label: status,
        className: 'text-[var(--muted)] bg-[var(--surface-2)]',
      };
  }
}

export const ReferralProgramCard: React.FC<ReferralProgramCardProps> = ({
  language,
  isOwner,
  isLifetime,
}) => {
  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const [summary, setSummary] = useState<ReferralSummaryResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (!isOwner || isLifetime) {
      setSummary({ ok: true, visible: false, reason: isLifetime ? 'lifetime' : 'not_owner' });
      return;
    }
    const res = await referralService.fetchSummary();
    setSummary(res);
  }, [isOwner, isLifetime]);

  useEffect(() => {
    let active = true;
    if (!isOwner || isLifetime) return;
    void referralService.fetchSummary().then((res) => {
      if (active) setSummary(res);
    });
    return () => {
      active = false;
    };
  }, [isOwner, isLifetime]);

  const handleCopy = useCallback(async () => {
    if (!summary?.shareUrl) return;
    try {
      await navigator.clipboard.writeText(summary.shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard denial in restricted iframes
    }
  }, [summary?.shareUrl]);

  const handleWhatsAppShare = useCallback(() => {
    if (!summary?.shareUrl) return;
    const text = isAr
      ? `أنا أستخدم Atrium لإدارة عملي. أنشئ مساحة عملك من خلال الرابط التالي: ${summary.shareUrl}`
      : isFr
      ? `J’utilise Atrium pour gérer mon activité. Créez votre espace ici : ${summary.shareUrl}`
      : `I use Atrium to manage my business. Create your workspace here: ${summary.shareUrl}`;
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  }, [summary?.shareUrl, isAr, isFr]);

  const handleOpenQr = useCallback(async () => {
    if (!summary?.shareUrl) return;
    setQrOpen(true);
    try {
      const dataUrl = await QRCode.toDataURL(summary.shareUrl, {
        width: 240,
        margin: 2,
      });
      setQrDataUrl(dataUrl);
    } catch {
      setQrDataUrl(null);
    }
  }, [summary?.shareUrl]);

  const handleRefresh = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await referralService.refreshProgress();
      await loadSummary();
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, loadSummary]);

  // Never render for non-owners, lifetime owners, disabled flag, or unavailable state
  if (!isOwner || isLifetime || !summary?.visible || !summary.code || !summary.shareUrl) {
    return null;
  }

  const maxRewards = summary.maxRewards ?? 5;
  const rewardedCount = Math.min(maxRewards, summary.rewardedCount ?? 0);
  const pendingCount = summary.pendingCount ?? 0;
  const capReached = rewardedCount >= maxRewards;
  const minDays = summary.thresholds?.minActiveDays ?? 3;
  const minRecords = summary.thresholds?.minRecordsCount ?? 5;
  const minTx = summary.thresholds?.minTransactionsCount ?? 3;
  const windowDays = summary.thresholds?.windowDays ?? 30;
  const items: ReferralSummaryItem[] = summary.items || [];

  const formatShortDate = (iso: string) => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleDateString(
      isAr ? 'ar-DZ' : isFr ? 'fr-FR' : 'en-US',
      { month: 'short', day: 'numeric' }
    );
  };

  return (
    <section
      data-sq="panel"
      data-settings-referral-program="true"
      dir={isAr ? 'rtl' : 'ltr'}
      className="bg-[var(--panel)] p-[var(--s5,20px)] flex flex-col gap-[var(--s4,16px)]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-[var(--s3,12px)]">
        <div className="flex items-start gap-[var(--s3,12px)] min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--surface-2)] flex items-center justify-center shrink-0 text-[var(--ink)]">
            <Gift size={20} strokeWidth={1.9} aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <h3 className="t-label font-bold text-[var(--ink)]">
              {isAr
                ? 'ادعُ أصحاب الأعمال واكسب شهراً مجانياً'
                : isFr
                ? 'Invitez des entreprises et gagnez 1 mois offert'
                : 'Invite & Earn Free Months'}
            </h3>
            <p className="t-cap text-[var(--muted)]">
              {isAr
                ? `اكسب +${summary.rewardDays ?? 30} يوماً من باقة Essential (أو تمديد باقتك الحالية) عن كل عمل جديد يستخدم التطبيق فعلياً — بحد أقصى ${maxRewards} أشهر.`
                : isFr
                ? `Gagnez +${summary.rewardDays ?? 30} jours sur Essential (ou une prolongation de votre offre actuelle) par nouvelle entreprise active — jusqu’à ${maxRewards} mois.`
                : `Earn +${summary.rewardDays ?? 30} days on Essential (or extend your current active plan) for each new active business — up to ${maxRewards} free months.`}
            </p>
            <p className="t-cap text-[var(--text-3)] flex items-center gap-1.5 mt-0.5">
              <Users size={13} strokeWidth={2} aria-hidden="true" />
              <span>
                {isAr
                  ? 'مخصص لدعوة أصحاب أعمال آخرين فقط — وليس لإضافة موظفيك.'
                  : isFr
                  ? 'Réservé à l’invitation d’autres chefs d’entreprise — pas à vos employés.'
                  : 'For inviting other business owners only — not your staff team.'}
              </span>
            </p>
          </div>
        </div>

        <AtriumButton
          variant="secondary"
          size="sm"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="shrink-0"
        >
          <RefreshCw
            size={14}
            strokeWidth={2}
            className={isRefreshing ? 'animate-spin' : undefined}
            aria-hidden="true"
          />
          <span>{isAr ? 'تحديث' : isFr ? 'Actualiser' : 'Refresh'}</span>
        </AtriumButton>
      </div>

      {/* 5 Milestone Slots */}
      <div
        data-sq="card"
        data-sq-border="solid"
        className="p-[var(--s4,16px)] bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] flex flex-col gap-[var(--s3,12px)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="t-small font-semibold text-[var(--ink)] tabular-nums">
            {isAr
              ? `${rewardedCount} / ${maxRewards} أشهر مجانية مكتسبة`
              : isFr
              ? `${rewardedCount} / ${maxRewards} mois gratuits gagnés`
              : `${rewardedCount} / ${maxRewards} free months earned`}
          </span>
          {capReached ? (
            <span className="t-cap font-medium text-[var(--ok-fg)]">
              {isAr
                ? 'تم بلوغ الحد الأقصى من المكافآت'
                : isFr
                ? 'Maximum de 5 mois gratuits atteint'
                : 'Maximum 5 free months earned'}
            </span>
          ) : pendingCount > 0 ? (
            <span className="t-cap text-[var(--muted)] tabular-nums">
              {isAr
                ? `${pendingCount} قيد التفعيل`
                : isFr
                ? `${pendingCount} en cours de validation`
                : `${pendingCount} in progress`}
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-5 gap-2" role="list" aria-label="Referral reward slots">
          {Array.from({ length: maxRewards }).map((_, idx) => {
            const unlocked = idx < rewardedCount;
            const pending = !unlocked && idx < rewardedCount + pendingCount;
            return (
              <div
                key={idx}
                role="listitem"
                className={`h-11 rounded-lg border flex items-center justify-center gap-1 t-cap font-semibold tabular-nums transition-colors ${
                  unlocked
                    ? 'bg-[var(--ok-bg,var(--surface-2))] border-[var(--ok-fg)] text-[var(--ok-fg)]'
                    : pending
                    ? 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--ink)]'
                    : 'bg-transparent border-[var(--border)] text-[var(--text-3)]'
                }`}
              >
                {unlocked ? (
                  <CheckCircle2 size={14} strokeWidth={2.2} aria-hidden="true" />
                ) : pending ? (
                  <Clock size={14} strokeWidth={2} aria-hidden="true" />
                ) : null}
                <span>+{idx + 1}</span>
              </div>
            );
          })}
        </div>

        <p className="t-cap text-[var(--text-3)]">
          {isAr
            ? `شروط التأهل خلال ${windowDays} يوماً: تأكيد البريد + ${minDays} أيام نشاط + ${minRecords} سجلات + ${minTx} معاملات (أو تفعيل باقة مدفوعة).`
            : isFr
            ? `Conditions sous ${windowDays} jours : email confirmé + ${minDays} jours actifs + ${minRecords} fiches + ${minTx} opérations (ou activation d’une licence payante).`
            : `Qualifies within ${windowDays} days: verified email + ${minDays} active days + ${minRecords} records + ${minTx} transactions (or paid license activation).`}
        </p>
      </div>

      {/* Share Link & Actions */}
      <div
        data-sq="card"
        data-sq-border="solid"
        className="p-[var(--s4,16px)] bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] flex flex-col gap-[var(--s3,12px)]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div
            dir="ltr"
            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] t-small text-[var(--ink)] font-mono truncate"
          >
            {summary.shareUrl}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <AtriumButton variant="primary" size="sm" onClick={handleCopy}>
              {copied ? (
                <Check size={14} strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Copy size={14} strokeWidth={2} aria-hidden="true" />
              )}
              <span>
                {copied
                  ? isAr
                    ? 'تم النسخ'
                    : isFr
                    ? 'Copié'
                    : 'Copied'
                  : isAr
                  ? 'نسخ الرابط'
                  : isFr
                  ? 'Copier le lien'
                  : 'Copy link'}
              </span>
            </AtriumButton>
            <AtriumButton variant="secondary" size="sm" onClick={handleWhatsAppShare}>
              <MessageCircle size={14} strokeWidth={2} aria-hidden="true" />
              <span>WhatsApp</span>
            </AtriumButton>
            <AtriumButton variant="secondary" size="sm" onClick={handleOpenQr}>
              <QrCode size={14} strokeWidth={2} aria-hidden="true" />
              <span>QR</span>
            </AtriumButton>
          </div>
        </div>
      </div>

      {/* Privacy-Safe Referral Tracker */}
      {items.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h4 className="t-small font-semibold text-[var(--ink)]">
            {isAr ? 'تتبع الدعوات (دون كشف بيانات خاصة)' : isFr ? 'Suivi anonymisé des invitations' : 'Invite Progress (Anonymized)'}
          </h4>
          <div className="flex flex-col gap-2">
            {items.map((item) => {
              const meta = getStatusMeta(item.status, isAr, isFr);
              return (
                <div
                  key={item.id}
                  data-sq="card"
                  data-sq-border="solid"
                  className="p-[var(--s3,12px)] bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="t-small font-semibold text-[var(--ink)]">
                      {isAr
                        ? `عمل #${item.labelIndex}`
                        : isFr
                        ? `Entreprise #${item.labelIndex}`
                        : `Business #${item.labelIndex}`}
                      {item.createdAt ? (
                        <span className="text-[var(--text-3)] font-normal ms-2">
                          {formatShortDate(item.createdAt)}
                        </span>
                      ) : null}
                    </span>
                    <span className="t-cap text-[var(--muted)] tabular-nums">
                      {item.fastTrackedPaid
                        ? isAr
                          ? 'تأهل سريع (باقة مدفوعة)'
                          : isFr
                          ? 'Validé rapidement (licence payante)'
                          : 'Fast-tracked (paid license)'
                        : `${item.activeDaysCount}/${minDays} ${isAr ? 'أيام' : isFr ? 'jours' : 'days'} · ${item.recordsCount}/${minRecords} ${isAr ? 'سجلات' : isFr ? 'fiches' : 'records'} · ${item.transactionsCount}/${minTx} ${isAr ? 'معاملات' : isFr ? 'opérations' : 'tx'}`}
                    </span>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-md t-cap font-semibold inline-flex items-center gap-1 ${meta.className}`}
                  >
                    {item.status === 'pending_review' && (
                      <ShieldAlert size={12} strokeWidth={2} aria-hidden="true" />
                    )}
                    {meta.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="t-cap text-[var(--text-3)]">
          {isAr
            ? 'لا توجد دعوات بعد. شارك رابطك أعلاه لفتح أول شهر مجاني لك.'
            : isFr
            ? 'Aucune invitation pour le moment. Partagez votre lien pour débloquer votre premier mois gratuit.'
            : 'No invites yet. Share your link above to unlock your first free month.'}
        </p>
      )}

      {/* QR Code Modal */}
      {qrOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setQrOpen(false)}
        >
          <div
            data-sq="panel"
            className="bg-[var(--panel)] p-6 max-w-xs w-full flex flex-col items-center gap-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between gap-2">
              <h4 className="t-label font-bold text-[var(--ink)]">
                {isAr ? 'رمز الدعوة QR' : isFr ? 'QR code d’invitation' : 'Invite QR Code'}
              </h4>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="p-1 rounded-md text-[var(--muted)] hover:text-[var(--ink)]"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR ${summary.code}`}
                className="w-56 h-56 rounded-lg bg-white p-2 border border-[var(--border)]"
              />
            ) : (
              <div className="w-56 h-56 rounded-lg bg-[var(--surface-2)] flex items-center justify-center t-cap text-[var(--muted)]">
                {isAr ? 'جاري التوليد...' : isFr ? 'Génération...' : 'Generating...'}
              </div>
            )}
            <span dir="ltr" className="t-small font-mono font-semibold text-[var(--ink)]">
              {summary.code}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
