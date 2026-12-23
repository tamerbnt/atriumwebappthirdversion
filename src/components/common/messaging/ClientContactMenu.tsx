import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Mail,
  MessageCircle,
  Phone,
} from 'lucide-react';
import type { CrmParty } from '../../../types/index';
import { useAtriumActions, useAtriumSelector } from '../../../services/store';
import { normalizePhoneNumber } from '../../../utils/phoneNumber';
import { LivePopoverPanel, popoverClasses } from '../../ui/live/LivePopoverPanel';

export const WhatsAppReadyBadge: React.FC<{
  phone?: string | null;
  language?: 'en' | 'fr' | 'ar';
}> = ({ phone, language = 'en' }) => {
  const norm = useMemo(() => normalizePhoneNumber(phone, 'DZ'), [phone]);
  const isAr = language === 'ar';
  const isEn = language === 'en';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isEn ? en : fr);

  if (!phone || !phone.trim()) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--muted)]">
        <AlertTriangle size={14} aria-hidden="true" />
        <span>{L('No phone', 'Sans téléphone', 'بدون هاتف')}</span>
      </span>
    );
  }

  if (!norm.whatsappReady) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--warn-bg)] text-[var(--warn-fg)] text-xs font-medium">
        <AlertTriangle size={14} aria-hidden="true" />
        <span>{L('Check format', 'Vérifier format', 'تحقق من الصيغة')}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--ok-bg)] text-[var(--ok-fg)] text-xs font-semibold">
      <CheckCircle2 size={14} aria-hidden="true" />
      <span>{L('WhatsApp-ready', 'Prêt WhatsApp', 'جاهز لواتساب')}</span>
    </span>
  );
};

export const ContactConsentCheckbox: React.FC<{
  party: CrmParty;
  language?: 'en' | 'fr' | 'ar';
}> = ({ party, language = 'en' }) => {
  const { upsertCrmParty } = useAtriumActions();
  const isAr = language === 'ar';
  const isEn = language === 'en';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isEn ? en : fr);

  const bothChecked = Boolean(party.consentWhatsapp && party.consentEmail && !party.optOutAll);

  return (
    <label className="flex items-center gap-2.5 min-h-[44px] px-3 py-2 rounded-xl bg-[var(--card)] border border-[var(--line)] cursor-pointer text-xs font-medium text-[var(--ink)]">
      <input
        type="checkbox"
        checked={bothChecked}
        disabled={party.optOutAll}
        onChange={(e) => {
          const checked = e.target.checked;
          upsertCrmParty({
            id: party.id,
            displayName: party.displayName,
            consentWhatsapp: checked,
            consentEmail: checked,
          });
        }}
        className="w-4 h-4 accent-[var(--pri)] shrink-0"
      />
      <span>
        {L(
          'OK to contact by WhatsApp/email',
          'Accord pour contact par WhatsApp/e-mail',
          'موافق على التواصل عبر واتساب / البريد'
        )}
      </span>
    </label>
  );
};

export interface ClientContactMenuProps {
  party?: CrmParty | null;
  phone?: string | null;
  email?: string | null;
  onSelectEmail: () => void;
  onSelectWhatsApp: () => void;
  compact?: boolean;
}

export const ClientContactMenu: React.FC<ClientContactMenuProps> = ({
  party,
  phone,
  email,
  onSelectEmail,
  onSelectWhatsApp,
  compact = false,
}) => {
  const language = useAtriumSelector((s) => s.language);
  const isAr = language === 'ar';
  const isEn = language === 'en';
  const L = useCallback(
    (en: string, fr: string, ar: string) => (isAr ? ar : isEn ? en : fr),
    [isAr, isEn]
  );

  const [open, setOpen] = useState(false);
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const setTriggerRef = useCallback((el: HTMLButtonElement | null) => {
    triggerRef.current = el;
    setAnchorEl((prev) => (prev === el ? prev : el));
  }, []);

  const effectivePhone = party?.phoneRaw || party?.phoneE164 || phone || '';
  const effectiveEmail = party?.email || email || '';
  const phoneNorm = useMemo(() => normalizePhoneNumber(effectivePhone, 'DZ'), [effectivePhone]);

  const optedOut = Boolean(party?.optOutAll);
  const emailDisabled = optedOut || !effectiveEmail.trim();
  const waDisabled = optedOut || !phoneNorm.valid || !phoneNorm.waDigits;
  const callDisabled = !effectivePhone.trim();

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  return (
    <div className="relative inline-block">
      <button
        ref={setTriggerRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`min-h-[44px] ${
          compact ? 'px-3 text-xs' : 'px-4 text-sm'
        } rounded-xl bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)] font-semibold inline-flex items-center gap-2 hover:bg-[var(--hover)] focus-visible:outline-2 focus-visible:outline-[var(--pri)] cursor-pointer`}
      >
        <Phone size={16} aria-hidden="true" className="text-[var(--pri)] shrink-0" />
        <span>{L('Contact', 'Contacter', 'تواصل')}</span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          data-atr-chev=""
          className="shrink-0 opacity-75 transition-transform"
        />
      </button>

      <LivePopoverPanel
        anchor={anchorEl}
        open={open}
        role="menu"
        aria-label={L('Contact options', 'Options de contact', 'خيارات التواصل')}
        placement="bottom-start"
        width={260}
        focus="first"
        onRequestClose={handleClose}
      >
        {/* Email */}
        <button
          type="button"
          role="menuitem"
          data-atr-item=""
          tabIndex={-1}
          disabled={emailDisabled}
          onClick={() => {
            setOpen(false);
            onSelectEmail();
            triggerRef.current?.focus();
          }}
          className={`${popoverClasses.item} w-full min-h-[44px] flex items-center justify-between gap-2 text-start text-xs font-semibold disabled:opacity-65 disabled:cursor-not-allowed`}
        >
          <span className="inline-flex items-center gap-2">
            <Mail size={16} aria-hidden="true" className="text-[var(--pri)] shrink-0" />
            <span>{L('Email', 'E-mail', 'البريد الإلكتروني')}</span>
          </span>
          <span className="text-[11px] font-normal text-[var(--muted)] truncate max-w-[120px]">
            {optedOut
              ? L('Opted out', 'Opt-out', 'محظور')
              : effectiveEmail || L('No email', 'Sans e-mail', 'لا يوجد بريد')}
          </span>
        </button>

        {/* WhatsApp */}
        <button
          type="button"
          role="menuitem"
          data-atr-item=""
          tabIndex={-1}
          disabled={waDisabled}
          onClick={() => {
            setOpen(false);
            onSelectWhatsApp();
            triggerRef.current?.focus();
          }}
          className={`${popoverClasses.item} w-full min-h-[44px] flex items-center justify-between gap-2 text-start text-xs font-semibold disabled:opacity-65 disabled:cursor-not-allowed`}
        >
          <span className="inline-flex items-center gap-2">
            <MessageCircle size={16} aria-hidden="true" className="text-[var(--ok-fg)] shrink-0" />
            <span>WhatsApp</span>
          </span>
          <span className="text-[11px] font-normal text-[var(--muted)] truncate max-w-[120px]">
            {optedOut
              ? L('Opted out', 'Opt-out', 'محظور')
              : phoneNorm.valid
              ? L('Open in WhatsApp', 'Ouvrir WhatsApp', 'فتح واتساب')
              : effectivePhone
              ? L('Invalid number', 'Numéro invalide', 'رقم غير صالح')
              : L('No phone', 'Sans tél.', 'بدون هاتف')}
          </span>
        </button>

        {/* Call */}
        {callDisabled ? (
          <button
            type="button"
            role="menuitem"
            data-atr-item=""
            tabIndex={-1}
            disabled
            className={`${popoverClasses.item} w-full min-h-[44px] flex items-center justify-between gap-2 text-start text-xs font-semibold opacity-65 cursor-not-allowed`}
          >
            <span className="inline-flex items-center gap-2">
              <Phone size={16} aria-hidden="true" className="shrink-0" />
              <span>{L('Call', 'Appeler', 'اتصال')}</span>
            </span>
            <span className="text-[11px] font-normal text-[var(--muted)]">
              {L('No phone', 'Sans tél.', 'بدون هاتف')}
            </span>
          </button>
        ) : (
          <a
            role="menuitem"
            data-atr-item=""
            tabIndex={-1}
            href={`tel:${effectivePhone}`}
            onClick={() => setOpen(false)}
            className={`${popoverClasses.item} w-full min-h-[44px] flex items-center justify-between gap-2 text-start text-xs font-semibold text-[var(--ink)]`}
          >
            <span className="inline-flex items-center gap-2">
              <Phone size={16} aria-hidden="true" className="shrink-0" />
              <span>{L('Call', 'Appeler', 'اتصال')}</span>
            </span>
            <span className="text-[11px] font-normal text-[var(--muted)] tabular-nums truncate max-w-[120px]">
              {phoneNorm.formatted || effectivePhone}
            </span>
          </a>
        )}
      </LivePopoverPanel>
    </div>
  );
};
