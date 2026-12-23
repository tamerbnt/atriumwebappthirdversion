import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageCircle,
  QrCode,
  Settings,
  X,
} from 'lucide-react';
import { KineticModalShell } from '../ui/kinetic/KineticModalShell';
import { V7ModalHaloArtwork } from '../common/V7MembershipArtwork';
import { resolveMembershipUpgradeContext } from '../../utils/membershipUpgradeContext';
import {
  shallowEqualObjects,
  useAtriumSelector,
  selectCurrentBusinessFromState,
} from '../../services/store';
import type { ReferralSummaryResponse } from '../../lib/supabase/services/referralService';

export interface ReferralInviteModalProps {
  isOpen: boolean;
  summary: ReferralSummaryResponse | null;
  onClose: () => void;
  onDontShowAgain: () => void;
  onOpenSettings: () => void;
}

export const ReferralInviteModal: React.FC<ReferralInviteModalProps> = ({
  isOpen,
  summary,
  onClose,
  onDontShowAgain,
  onOpenSettings,
}) => {
  const titleId = useId();
  const { subscription, currentBusiness, language, motionTier } = useAtriumSelector(
    (s) => ({
      subscription: s.subscription,
      currentBusiness: selectCurrentBusinessFromState(s),
      language: s.language,
      motionTier: s.motionTier,
    }),
    shallowEqualObjects
  );

  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const isRtl = isAr;

  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const visualCtx = useMemo(
    () =>
      resolveMembershipUpgradeContext({
        subscription,
        businesses: [],
        branches: [],
        devices: [],
        staff: [],
        category: currentBusiness?.category || 'membership_session',
        reason: 'general',
        language,
      }),
    [subscription, currentBusiness?.category, language]
  );

  useEffect(() => {
    if (!isOpen) {
      setShowQr(false);
      setCopied(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !showQr || !summary?.shareUrl) return;
    let active = true;
    void QRCode.toDataURL(summary.shareUrl, { width: 220, margin: 2 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [isOpen, showQr, summary?.shareUrl]);

  const handleCopy = useCallback(async () => {
    if (!summary?.shareUrl) return;
    try {
      await navigator.clipboard.writeText(summary.shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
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

  if (!summary?.visible || !summary.code || !summary.shareUrl) {
    return null;
  }

  const maxRewards = summary.maxRewards ?? 5;
  const rewardedCount = Math.min(maxRewards, summary.rewardedCount ?? 0);
  const pendingCount = summary.pendingCount ?? 0;
  const remaining = Math.max(0, maxRewards - rewardedCount);
  const rewardDays = summary.rewardDays ?? 30;
  const closeLabel = isAr ? 'إغلاق' : isFr ? 'Fermer' : 'Close';

  return (
    <KineticModalShell
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-[468px]"
      zIndexClass="z-[9990]"
      ariaLabelledBy={titleId}
      dir={isRtl ? 'rtl' : 'ltr'}
      scrimClassName="bg-black/78"
    >
      <div
        data-sq="panel"
        data-sq-border="solid"
        data-referral-invite-modal="true"
        style={
          {
            backgroundColor: '#100D0B',
            '--sq-stroke': 'rgba(251, 248, 245, 0.12)',
          } as React.CSSProperties
        }
        className="relative w-full max-h-[90dvh] overflow-hidden rounded-[24px] text-[#FBF8F5] shadow-[0_32px_90px_rgba(0,0,0,0.85)]"
      >
        {/* Top-corner close button matching DesktopUpgradeModal */}
        <button
          type="button"
          data-no-liquid="true"
          onClick={onClose}
          aria-label={closeLabel}
          className="absolute top-3.5 right-3.5 rtl:right-auto rtl:left-3.5 z-20 w-10 h-10 rounded-full flex items-center justify-center text-[#CFC6BC] hover:text-[#FBF8F5] bg-[#100D0B]/75 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#FBF8F5] focus-visible:outline-offset-2"
        >
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>

        <div className="max-h-[90dvh] overflow-y-auto overflow-x-hidden flex flex-col">
          {/* Obsidian Halo Artwork matching DesktopUpgradeModal */}
          <V7ModalHaloArtwork
            category={visualCtx.category}
            haloPalette={visualCtx.haloPalette}
            accentHex={visualCtx.accentHex}
            motionTier={motionTier}
            isRtl={isRtl}
            isCelebration={rewardedCount > 0}
            className="h-[196px] sm:h-[220px] relative z-[3]"
          />

          <div className="px-6 sm:px-8 pb-6 -mt-3 relative z-10 flex flex-col items-center text-center">
            <p className="mb-2 text-[12px] font-medium tracking-[0.015em] text-[#B9AFA4] max-w-[36ch]">
              {isAr
                ? 'برنامج دعوة أصحاب الأعمال · ليس للموظفين'
                : isFr
                ? 'Programme entre chefs d’entreprise · pas pour les employés'
                : 'Business-owner referral · not for staff invites'}
            </p>

            {/* One-Accent-Word Uppercase Headline matching DesktopUpgradeModal */}
            <h2
              id={titleId}
              style={{
                fontFamily: isRtl
                  ? "'Cairo', 'Barlow Condensed', sans-serif"
                  : "'Barlow Condensed', 'Inter', sans-serif",
                textWrap: 'balance',
              }}
              className="text-[32px] sm:text-[40px] font-bold leading-[1.04] tracking-[0.025em] uppercase text-[#FBF8F5]"
            >
              {isAr ? (
                <>
                  <span>اكسب حتى </span>
                  <span style={{ color: visualCtx.accentHex }}>{remaining} أشهر</span>
                  <span> مجاناً</span>
                </>
              ) : isFr ? (
                <>
                  <span>GAGNEZ </span>
                  <span style={{ color: visualCtx.accentHex }}>{remaining} MOIS</span>
                  <span> OFFERTS</span>
                </>
              ) : (
                <>
                  <span>EARN </span>
                  <span style={{ color: visualCtx.accentHex }}>{remaining} FREE</span>
                  <span> MONTHS</span>
                </>
              )}
            </h2>

            <p className="mt-2.5 text-[14px] leading-[1.55] text-[#B9AFA4] max-w-[38ch]">
              {isAr
                ? `ادعُ أصحاب أعمال آخرين إلى Atrium. عن كل عمل جديد يستخدم التطبيق فعلياً، تحصل على +${rewardDays} يوماً في Essential.`
                : isFr
                ? `Invitez d’autres entreprises sur Atrium. Pour chaque nouvelle entreprise active, vous recevez +${rewardDays} jours sur Essential.`
                : `Invite other business owners to Atrium. For each new active business, you unlock +${rewardDays} days on Essential.`}
            </p>

            {/* 5 Milestone Slots */}
            <div className="mt-5 w-full grid grid-cols-5 gap-2" aria-label="Referral progress slots">
              {Array.from({ length: maxRewards }).map((_, idx) => {
                const unlocked = idx < rewardedCount;
                const pending = !unlocked && idx < rewardedCount + pendingCount;
                return (
                  <div
                    key={idx}
                    className={`h-10 rounded-[10px] border flex items-center justify-center gap-1 text-[12px] font-semibold tabular-nums ${
                      unlocked
                        ? 'bg-white/15 border-white/40 text-[#FBF8F5]'
                        : pending
                        ? 'bg-white/8 border-white/20 text-[#FBF8F5]/80'
                        : 'bg-white/[0.03] border-white/10 text-[#B9AFA4]/60'
                    }`}
                  >
                    {unlocked ? (
                      <CheckCircle2 size={13} strokeWidth={2.2} aria-hidden="true" />
                    ) : pending ? (
                      <Clock size={12} strokeWidth={2} aria-hidden="true" />
                    ) : null}
                    <span>+{idx + 1}</span>
                  </div>
                );
              })}
            </div>

            {showQr ? (
              <div className="mt-5 w-full flex flex-col items-center gap-3 p-4 rounded-[14px] bg-white/5 border border-white/10">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR ${summary.code}`}
                    className="w-44 h-44 rounded-[10px] bg-white p-2"
                  />
                ) : (
                  <div className="w-44 h-44 rounded-[10px] bg-white/10 flex items-center justify-center text-[12px] text-[#B9AFA4]">
                    {isAr ? 'جاري التوليد...' : isFr ? 'Génération...' : 'Generating...'}
                  </div>
                )}
                <span dir="ltr" className="text-[12px] font-mono text-[#FBF8F5] tracking-wider">
                  {summary.code}
                </span>
              </div>
            ) : null}

            {/* Primary Glowing CTA matching DesktopUpgradeModal */}
            <div className="mt-5 flex flex-col items-center gap-2.5 w-full">
              <button
                type="button"
                data-no-liquid="true"
                data-sound="select"
                data-referral-modal-copy="true"
                onClick={handleCopy}
                style={{
                  backgroundColor: '#FBF8F5',
                  color: '#100D0B',
                  boxShadow: `0 0 38px -4px ${visualCtx.accentHex}90, 0 14px 30px -10px rgba(0, 0, 0, 0.88)`,
                }}
                className="w-full min-h-[54px] px-6 py-3 rounded-[14px] text-[15px] font-bold tracking-[0.01em] inline-flex items-center justify-center gap-2.5 cursor-pointer transition-transform duration-150 hover:scale-[1.015] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-[#FBF8F5] focus-visible:outline-offset-2"
              >
                {copied ? (
                  <Check size={18} strokeWidth={2.4} aria-hidden="true" />
                ) : (
                  <Copy size={17} strokeWidth={2.1} aria-hidden="true" />
                )}
                <span>
                  {copied
                    ? isAr
                      ? 'تم نسخ رابط الدعوة!'
                      : isFr
                      ? 'Lien copié !'
                      : 'Invite Link Copied!'
                    : isAr
                    ? 'نسخ رابط الدعوة'
                    : isFr
                    ? 'Copier le lien d’invitation'
                    : 'Copy Invite Link'}
                </span>
              </button>

              {/* Secondary quick share row */}
              <div className="w-full grid grid-cols-3 gap-2">
                <button
                  type="button"
                  data-no-liquid="true"
                  onClick={handleWhatsAppShare}
                  className="min-h-[42px] px-2 rounded-[10px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[12px] font-medium text-[#FBF8F5] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <MessageCircle size={14} strokeWidth={2} aria-hidden="true" />
                  <span>WhatsApp</span>
                </button>
                <button
                  type="button"
                  data-no-liquid="true"
                  onClick={() => setShowQr((v) => !v)}
                  className="min-h-[42px] px-2 rounded-[10px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[12px] font-medium text-[#FBF8F5] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <QrCode size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{showQr ? (isAr ? 'إخفاء' : isFr ? 'Masquer' : 'Hide QR') : 'QR'}</span>
                </button>
                <button
                  type="button"
                  data-no-liquid="true"
                  onClick={onOpenSettings}
                  className="min-h-[42px] px-2 rounded-[10px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[12px] font-medium text-[#FBF8F5] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Settings size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{isAr ? 'التفاصيل' : isFr ? 'Suivi' : 'Details'}</span>
                </button>
              </div>

              {/* Don't show again option */}
              <button
                type="button"
                data-no-liquid="true"
                data-referral-modal-dismiss-forever="true"
                onClick={onDontShowAgain}
                className="mt-1 min-h-[36px] px-3 text-[12px] font-medium text-[#B9AFA4]/80 hover:text-[#FBF8F5] transition-colors cursor-pointer rounded-[8px]"
              >
                {isAr
                  ? 'لا تعرض هذه النافذة مجدداً'
                  : isFr
                  ? 'Ne plus afficher'
                  : "Don't show again"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </KineticModalShell>
  );
};
