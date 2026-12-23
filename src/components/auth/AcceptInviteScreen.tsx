import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Check, Globe, KeyRound, LogOut } from 'lucide-react';
import { AtriumLogo } from '@/atrium/core';
import {
  acceptStaffInviteAction,
  cancelPendingInviteAndSignOutAction,
  shallowEqualObjects,
  useAtriumActions,
  useAtriumSelector,
} from '../../services/store';
import { t } from '../../utils/i18n';
import { OnboardingBackdrop } from './OnboardingBackdrop';
import { OnboardingShowcaseCard } from './OnboardingShowcaseCard';
import { LabelInput } from '../ui/LabelInput';
import { AtriumButton } from '../ui/AtriumButton';
import { LivePopoverPanel, popoverClasses } from '../ui/live/LivePopoverPanel';

export const AcceptInviteScreen: React.FC<{ onAccepted?: () => void }> = ({ onAccepted }) => {
  const { setLanguage, setSystemDefaultLanguage } = useAtriumActions();
  const { language, isLanguageAuto, pendingInvite } = useAtriumSelector(
    (s) => ({
      language: s.language,
      isLanguageAuto: s.isLanguageAuto,
      pendingInvite: s.pendingInvite,
    }),
    shallowEqualObjects
  );

  const isAr = language === 'ar';
  const isFr = language === 'fr';

  const [inviteCode, setInviteCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [langAnchorEl, setLangAnchorEl] = useState<HTMLButtonElement | null>(null);
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 900
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportHeight(window.innerHeight);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Pre-fill invite code if present in the URL query string (?invite=... or ?token=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const token = (params.get('invite') || params.get('invite_token') || '').trim();
      if (token) setInviteCode(token);
    } catch {
      // ignore URL errors
    }
  }, []);

  const isCompactHeight = viewportHeight < 740;
  const isTightHeight = viewportHeight < 630;

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const trimmed = inviteCode.trim();
    if (!trimmed) {
      setError(
        isAr
          ? 'يرجى إدخال رمز الدعوة المرسل إلى بريدك الإلكتروني.'
          : isFr
          ? 'Veuillez saisir le code d’invitation reçu par e-mail.'
          : 'Please enter the invitation code sent to your email.'
      );
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await acceptStaffInviteAction(trimmed);
      if (!res.ok) {
        setError(
          res.error ||
            (isAr
              ? 'رمز الدعوة غير صالح أو منتهي الصلاحية.'
              : isFr
              ? 'Code d’invitation invalide ou expiré.'
              : 'Invalid or expired invitation code.')
        );
        return;
      }
      onAccepted?.();
    } catch (err: any) {
      setError(
        err?.message ||
          (isAr
            ? 'تعذر قبول الدعوة حالياً.'
            : isFr
            ? 'Impossible d’accepter l’invitation pour le moment.'
            : 'Unable to accept your invitation right now.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <OnboardingBackdrop
      variant="light"
      stageMode="auth"
      ribPitch={14}
      blur={3}
      dir={isAr ? 'rtl' : 'ltr'}
      className="selection:bg-[var(--pri)] selection:text-[var(--on-pri)]"
    >
      <div className="relative z-10 flex-1 min-h-0 w-full flex flex-col">
        <main
          className={`relative w-full max-w-[1520px] mx-auto px-[clamp(16px,3vw,44px)] pt-[clamp(8px,1.5dvh,20px)] ${
            !isTightHeight ? 'pb-[clamp(8px,1.5dvh,20px)] overflow-visible' : 'pb-[32px] overflow-y-auto'
          } flex-1 min-h-0 flex flex-col items-center`}
        >
          <div className="relative w-full min-h-0 flex-1 flex flex-col max-h-[860px] my-auto">
            <div className="w-full min-h-full flex-1 flex flex-col justify-center lg:flex-row lg:items-stretch lg:justify-between lg:gap-[clamp(48px,5vw,96px)]">
              <div className="hidden lg:flex shrink-0 h-full min-h-0 flex-col items-center justify-center">
                <OnboardingShowcaseCard isAr={isAr} />
              </div>

              <div className="w-full max-w-[560px] lg:flex-1 lg:min-w-[420px] lg:max-w-[560px] mx-auto lg:mx-0 h-full min-h-0 flex flex-col justify-center gap-[clamp(20px,2.8dvh,28px)] py-[clamp(8px,1.5dvh,16px)] overflow-visible">
                <div className="flex flex-col gap-[clamp(16px,2.2dvh,22px)] shrink-0">
                  <div className="flex items-center justify-between gap-3">
                    <AtriumLogo variant="horizontal" tone="on-white" height={isCompactHeight ? 32 : 40} />

                    <div className="relative z-30">
                      <button
                        ref={setLangAnchorEl}
                        type="button"
                        data-sq="ctl-sm"
                        data-sq-border="solid"
                        aria-haspopup="menu"
                        aria-expanded={langMenuOpen}
                        onClick={() => setLangMenuOpen((v) => !v)}
                        className="h-[var(--btn-sm-h,32px)] px-[var(--btn-sm-px,12px)] rounded-[var(--r-ctl-sm,10px)] bg-white/[0.06] hover:bg-white/[0.12] [--sq-stroke:rgba(255,255,255,0.14)] text-white t-small font-medium flex items-center gap-[var(--btn-sm-gap,6px)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Globe size={15} strokeWidth={2} className="text-[var(--brand-on-dark)] shrink-0" aria-hidden="true" />
                        <span>{language === 'ar' ? 'العربية' : language === 'fr' ? 'Français' : 'English'}</span>
                      </button>

                      <LivePopoverPanel
                        anchor={langAnchorEl}
                        open={langMenuOpen}
                        role="menu"
                        theme="light"
                        placement="bottom-end"
                        width={192}
                        focus="first"
                        onRequestClose={() => setLangMenuOpen(false)}
                      >
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={isLanguageAuto}
                          data-atr-item=""
                          tabIndex={-1}
                          onClick={() => {
                            setSystemDefaultLanguage();
                            setLangMenuOpen(false);
                          }}
                          className={`${popoverClasses.item} w-full flex items-center justify-between text-start`}
                        >
                          <span>{t('settings_system_default', language)}</span>
                          {isLanguageAuto && <Check size={15} strokeWidth={2} aria-hidden="true" />}
                        </button>
                        <div className={popoverClasses.hr} role="separator" />
                        {(['en', 'fr', 'ar'] as const).map((code) => (
                          <button
                            key={code}
                            type="button"
                            role="menuitemradio"
                            aria-checked={!isLanguageAuto && language === code}
                            data-atr-item=""
                            tabIndex={-1}
                            onClick={() => {
                              setLanguage(code, false);
                              setLangMenuOpen(false);
                            }}
                            className={`${popoverClasses.item} w-full flex items-center justify-between text-start`}
                          >
                            <span>
                              {code === 'en' ? 'English (US)' : code === 'fr' ? 'Français' : 'العربية (RTL)'}
                            </span>
                            {!isLanguageAuto && language === code && (
                              <Check size={15} strokeWidth={2} aria-hidden="true" />
                            )}
                          </button>
                        ))}
                      </LivePopoverPanel>
                    </div>
                  </div>

                  <div className="flex flex-col gap-[clamp(8px,1.1dvh,10px)] items-start text-start">
                    <h1 className="onboarding-title text-[var(--ob-text-heading,#FFF5EE)]">
                      {isAr
                        ? 'قبول دعوة الفريق'
                        : isFr
                        ? 'Accepter votre invitation'
                        : 'Accept your invitation'}
                    </h1>
                    {(pendingInvite?.accountName || pendingInvite?.email) && (
                      <div className="t-small text-[var(--ob-text-muted)] flex flex-wrap items-center gap-2">
                        {pendingInvite.accountName && <span className="font-semibold text-[var(--ob-text-heading)]">{pendingInvite.accountName}</span>}
                        {pendingInvite.email && <span>{pendingInvite.email}</span>}
                        {pendingInvite.role && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[var(--ob-accent-fg)]">{pendingInvite.role}</span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <form onSubmit={handleAccept} className="flex flex-col gap-4">
                  {error && (
                    <div
                      role="alert"
                      data-testid="invite-accept-error"
                      data-sq="ctl"
                      data-sq-border="solid"
                      className="px-[var(--s3,12px)] py-[var(--s2,8px)] rounded-[var(--r-ctl,12px)] bg-[var(--danger-bg)] text-[var(--danger-fg)] [--sq-stroke:var(--danger-bdr)] t-small font-medium flex items-center gap-2"
                    >
                      <AlertCircle size={16} strokeWidth={2} aria-hidden="true" className="shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <LabelInput
                    field="inviteCode"
                    label={
                      isAr
                        ? 'رمز الدعوة'
                        : isFr
                        ? 'Code d’invitation'
                        : 'Invitation code'
                    }
                    value={inviteCode}
                    onChange={(val) => {
                      setInviteCode(String(val));
                      if (error) setError(null);
                    }}
                    prefix={
                      <span className="inline-flex items-center justify-center shrink-0 text-[var(--ob-amber,#E88B38)]">
                        <KeyRound size={20} strokeWidth={1.8} aria-hidden="true" />
                      </span>
                    }
                    height={48}
                    corner={12}
                  />

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                    <AtriumButton
                      type="submit"
                      variant="primary"
                      size="lg"
                      disabled={isSubmitting}
                      className="flex-1 min-h-[46px] whitespace-nowrap"
                    >
                      <span className="inline-flex items-center justify-center gap-2">
                        <span>
                          {isSubmitting
                            ? isAr
                              ? 'جارٍ التحقق...'
                              : isFr
                              ? 'Vérification...'
                              : 'Activating...'
                            : isAr
                            ? 'قبول الدعوة والمتابعة'
                            : isFr
                            ? 'Accepter et continuer'
                            : 'Accept & continue'}
                        </span>
                        <ArrowRight size={17} strokeWidth={2} className={isAr ? 'rotate-180' : ''} aria-hidden="true" />
                      </span>
                    </AtriumButton>

                    <button
                      type="button"
                      data-ob-btn="surface"
                      disabled={isSubmitting}
                      onClick={() => void cancelPendingInviteAndSignOutAction()}
                      className="min-h-[46px] px-4 rounded-[12px] t-small font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <LogOut size={16} strokeWidth={1.9} aria-hidden="true" />
                      <span>{isAr ? 'تسجيل الخروج' : isFr ? 'Déconnexion' : 'Sign out'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </main>
      </div>
    </OnboardingBackdrop>
  );
};
