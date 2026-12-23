import React, { useEffect, useState } from 'react';
import { Check, Globe } from 'lucide-react';
import { AtriumLogo } from '@/atrium/core';
import {
  cancelPasswordSetupAndSignOutAction,
  completeInitialPasswordSetupAction,
  shallowEqualObjects,
  useAtriumActions,
  useAtriumSelector,
} from '../../services/store';
import { t } from '../../utils/i18n';
import { OnboardingBackdrop } from './OnboardingBackdrop';
import { OnboardingShowcaseCard } from './OnboardingShowcaseCard';
import { OnboardingPasswordStep } from './OnboardingPasswordStep';
import { LivePopoverPanel, popoverClasses } from '../ui/live/LivePopoverPanel';

export const CreatePasswordScreen: React.FC = () => {
  const { setLanguage, setSystemDefaultLanguage } = useAtriumActions();
  const { language, isLanguageAuto, pendingPasswordSetupEmail, passwordSetupReason, currentUserEmail } =
    useAtriumSelector(
      (s) => ({
        language: s.language,
        isLanguageAuto: s.isLanguageAuto,
        pendingPasswordSetupEmail: s.pendingPasswordSetupEmail,
        passwordSetupReason: s.passwordSetupReason,
        currentUserEmail: s.currentUser?.email || '',
      }),
      shallowEqualObjects
    );
  const isTempPasswordChange = passwordSetupReason === 'must_change_password';

  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const displayEmail = pendingPasswordSetupEmail || currentUserEmail || '';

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

  const isCompactHeight = viewportHeight < 740;
  const isTightHeight = viewportHeight < 630;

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
            <div
              style={{ '--cascade-base': '20ms' } as React.CSSProperties}
              className="w-full min-h-full flex-1 flex flex-col justify-center lg:flex-row lg:items-stretch lg:justify-between lg:gap-[clamp(48px,5vw,96px)]"
            >
              {/* Left Column: Frameless Showcase Photography */}
              <div
                style={{ '--cascade-idx': 0, '--cascade-step': '46ms', '--cascade-y': '12px', '--cascade-scale': '0.99' } as React.CSSProperties}
                className="onb-cascade-item hidden lg:flex shrink-0 h-full min-h-0 flex-col items-center justify-center"
              >
                <OnboardingShowcaseCard isAr={isAr} />
              </div>

              {/* Right Column: Password Setup Form */}
              <div className="w-full max-w-[560px] lg:flex-1 lg:min-w-[420px] lg:max-w-[560px] mx-auto lg:mx-0 h-full min-h-0 flex flex-col justify-center gap-[clamp(20px,2.8dvh,28px)] py-[clamp(8px,1.5dvh,16px)] overflow-visible">
                {/* Top Row: Brand Anchor + Language Switcher */}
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
                        className="h-[var(--btn-sm-h,32px)] px-[var(--btn-sm-px,12px)] rounded-[var(--r-ctl-sm,10px)] bg-white/[0.06] hover:bg-white/[0.12] [--sq-stroke:rgba(255,255,255,0.14)] text-white t-small font-medium flex items-center gap-[var(--btn-sm-gap,6px)] transition-colors cursor-pointer"
                      >
                        <Globe size={15} strokeWidth={2} className="text-[var(--brand-on-dark)] shrink-0" aria-hidden="true" />
                        <span>{language === 'ar' ? 'العربية' : language === 'fr' ? 'Français' : 'English'}</span>
                        {isLanguageAuto && (
                          <span
                            className="w-[6px] h-[6px] rounded-full bg-emerald-400"
                            title={t('topbar_auto_detected', language)}
                          />
                        )}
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

                  {/* Editorial Header matching Onboarding */}
                  <div className="flex flex-col gap-[clamp(8px,1.1dvh,10px)] items-start text-start">
                    <h1 className="onboarding-title text-[var(--ob-text-heading,#FFF5EE)]">
                      {isTempPasswordChange ? (
                        isAr ? (
                          'تغيير كلمة المرور المؤقتة'
                        ) : isFr ? (
                          'Changez votre mot de passe temporaire'
                        ) : (
                          'Change your temporary password'
                        )
                      ) : isAr ? (
                        <>
                          أنشئ كلمة مرور <span className="text-[var(--ob-amber,#FF8F63)]">Atrium</span>
                        </>
                      ) : isFr ? (
                        <>
                          Créez votre mot de passe <span className="text-[var(--ob-amber,#FF8F63)]">Atrium</span>
                        </>
                      ) : (
                        <>
                          Create your <span className="text-[var(--ob-amber,#FF8F63)]">Atrium</span> password
                        </>
                      )}
                    </h1>
                    {displayEmail && (
                      <span className="t-small font-medium text-[var(--ob-text-muted)]">
                        {displayEmail}
                      </span>
                    )}
                  </div>
                </div>

                <OnboardingPasswordStep
                  language={language}
                  email={displayEmail}
                  onSuccess={async () => {
                    await completeInitialPasswordSetupAction();
                  }}
                  onSignOut={async () => {
                    await cancelPasswordSetupAndSignOutAction();
                  }}
                />
              </div>
            </div>
          </div>
        </main>
      </div>
    </OnboardingBackdrop>
  );
};
