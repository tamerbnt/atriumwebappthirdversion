import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, CheckCircle2, MessageSquare, Share2, X, MapPin, Clock, Download, FileCode2 } from 'lucide-react';
import { LogisticsParcelEvent, LogisticsShipment } from '../../../types';
import { buildPublicTrackingTimeline } from '../../../utils/logisticsDepth';
import { AtriumButton } from '../../ui/AtriumButton';
import { showToast } from '../../../services/store';
import { formatMoney } from '../../../utils/rules';
import { useBusinessCurrency } from '../../../hooks/useIsReadOnlyAuditor';
import { IsoQrSvg, StandardBarcodeSvg } from '../../common/autoid/AutoIdSvg';
import { ShareArtifactModal } from '../../modals/ShareArtifactModal';
import {
  buildVerificationUrl,
  downloadBlobFile,
  exportCompositeCardSvgMarkup,
  renderCardOrLabelPngBlob,
  signAutoIdWithServer,
} from '../../../utils/autoIdEngine';

interface LogisticsTrackingDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  shipment: LogisticsShipment | null;
  events: LogisticsParcelEvent[];
  language: string;
  onLogNotification: (params: {
    parcelId: string;
    trackingCode: string;
    channel: 'whatsapp' | 'email';
    recipientPhone: string;
    notes: string;
  }) => void;
}

export const LogisticsTrackingDrawer: React.FC<LogisticsTrackingDrawerProps> = ({
  isOpen,
  onClose,
  shipment,
  events,
  language,
  onLogNotification,
}) => {
  const isAr = language === 'ar';
  const isEn = language === 'en';
  const businessCurrency = useBusinessCurrency();
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [customMessage, setCustomMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [signedToken, setSignedToken] = useState('');
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!isOpen || !shipment) {
      setSignedToken('');
      return;
    }
    const fallback = `ATRIUM:PKT:${shipment.trackingCode}`;
    setSignedToken(fallback);
    void signAutoIdWithServer({
      tokenType: 'parcel',
      businessId: shipment.businessId || 'atrium',
      entityId: shipment.id,
      subjectId: shipment.trackingCode,
    }).then((res) => {
      if (!cancelled && res.ok && res.token) {
        setSignedToken(res.token);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, shipment?.id, shipment?.trackingCode, shipment?.businessId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !shipment) return null;

  const shipmentEvents = events.filter(
    (e) => e.parcelId === shipment.id || e.trackingCode === shipment.trackingCode
  );
  const { shareCode, steps } = buildPublicTrackingTimeline(
    shipment,
    shipmentEvents.map((e) => ({
      status: e.status,
      location: e.location,
      notes: e.notes,
      occurredAt: e.occurredAt,
    }))
  );

  const shareUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/?track=${encodeURIComponent(shareCode)}`;
  const verifyUrl = buildVerificationUrl(signedToken || `ATRIUM:PKT:${shipment.trackingCode}`);
  const buildCardParams = () => ({
    title: `${shipment.trackingCode} · ${shipment.recipientName}`,
    subtitle: `${shipment.destinationWilaya} (${shipment.deliveryMode})`,
    badgeText: shipment.status,
    metaLines: [
      `Share Code: ${shareCode}`,
      `Destinataire: ${shipment.recipientName}`,
      `COD: ${formatMoney(shipment.codAmountDzd, businessCurrency)}`,
      `Tracking: ${shareUrl}`,
    ],
    qrValue: verifyUrl,
    barcodeValue: shipment.trackingCode,
    barcodeFormat: 'code128' as const,
    footerText: verifyUrl,
  });
  const handleDownloadPng = async () => {
    const blob = await renderCardOrLabelPngBlob(buildCardParams());
    downloadBlobFile(blob, `awb-${shipment.trackingCode}.png`);
  };
  const handleDownloadSvg = () => {
    const svg = exportCompositeCardSvgMarkup(buildCardParams());
    downloadBlobFile(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `awb-${shipment.trackingCode}.svg`);
  };
  const defaultMsg = isAr
    ? `تتبع طردك ${shipment.trackingCode} (${shareCode}): ${shipment.status} — ${shipment.destinationWilaya}`
    : isEn
    ? `Track your parcel ${shipment.trackingCode} (${shareCode}): ${shipment.status} — ${shipment.destinationWilaya}`
    : `Suivi colis ${shipment.trackingCode} (${shareCode}) : ${shipment.status} — ${shipment.destinationWilaya}`;

  const handleCopyShareLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopied(true);
      showToast(
        isAr
          ? `تم نسخ رابط التتبع ${shareCode}`
          : isEn
          ? `Tracking link ${shareCode} copied`
          : `Lien de tracking ${shareCode} copié`,
        'success'
      );
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast(shareUrl, 'info');
    }
  };

  const handleSendNotice = (e: React.FormEvent) => {
    e.preventDefault();
    const notes = (customMessage || defaultMsg).trim();
    onLogNotification({
      parcelId: shipment.id,
      trackingCode: shipment.trackingCode,
      channel,
      recipientPhone: shipment.recipientPhone,
      notes,
    });
    setCustomMessage('');
    showToast(
      isAr
        ? `تم تسجيل إشعار ${channel.toUpperCase()} للمستلم ${shipment.recipientName}`
        : isEn
        ? `${channel.toUpperCase()} notification logged for ${shipment.recipientName}`
        : `Avis ${channel.toUpperCase()} enregistré pour ${shipment.recipientName}`,
      'success'
    );
  };

  const drawerContent = (
    <div
      className="fixed inset-0 z-[120] bg-black/60 flex items-center justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'تتبع وإشعارات الطرد' : isEn ? 'Parcel Tracking & Notice' : 'Tracking & Avis Destinataire'}
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[var(--pod)] text-[var(--ink)] border-s border-[var(--atr-divider)] w-full max-w-lg h-full flex flex-col shadow-2xl overflow-hidden font-[family-name:var(--font-ui)]">
        {/* Calm two-tier header */}
        <div className="px-5 sm:px-6 pt-4 pb-5 border-b border-[var(--atr-divider)] bg-[var(--card)] shrink-0">
          <div className="flex items-center justify-between gap-3 mb-4">
            <span className="text-[12px] font-medium text-[var(--muted)] tabular-nums">
              {shareCode}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : isEn ? 'Close' : 'Fermer'}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--chip)] text-[var(--ink)] hover:bg-[var(--atr-hl)] transition-colors cursor-pointer shrink-0"
            >
              <X size={15} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <div className="min-w-0 space-y-1.5">
            <h2 className="text-[22px] leading-[1.2] tracking-[-0.02em] font-semibold text-[var(--ink)] break-words">
              {shipment.recipientName}
            </h2>
            <p className="text-[13px] text-[var(--muted)] truncate">
              {shipment.destinationWilaya} · {shipment.deliveryMode} · {shipment.recipientPhone}
            </p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-[12px] text-[var(--muted)]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                <span className="w-[6px] h-[6px] rounded-full bg-[var(--ink)]/60 shrink-0" aria-hidden="true" />
                {shipment.status}
              </span>
              <span aria-hidden="true" className="opacity-40">·</span>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center gap-1 font-mono text-[12px] text-[var(--muted)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                title={isAr ? 'نسخ رابط التتبع' : isEn ? 'Copy tracking link' : 'Copier le lien de suivi'}
              >
                <span>{shipment.trackingCode}</span>
                {copied ? (
                  <CheckCircle2 size={12} strokeWidth={2} className="text-[var(--ok-fg)]" aria-hidden="true" />
                ) : (
                  <Copy size={12} strokeWidth={1.8} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 sm:px-6 py-6 space-y-7">
          {/* Tracking Link & AWB Pass */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
                {isAr ? 'رابط التتبع وبطاقة AWB' : isEn ? 'Tracking link & AWB pass' : 'Lien tracking & passe AWB'}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                <AtriumButton variant="secondary" size="xs" onClick={handleCopyShareLink}>
                  {copied ? <CheckCircle2 size={14} strokeWidth={2} aria-hidden="true" /> : <Copy size={14} strokeWidth={1.8} aria-hidden="true" />}
                  <span>{copied ? (isAr ? 'تم النسخ' : 'Copié') : isAr ? 'نسخ' : isEn ? 'Copy' : 'Copier'}</span>
                </AtriumButton>
                <AtriumButton variant="secondary" size="xs" onClick={() => void handleDownloadPng()} icon={<Download size={14} strokeWidth={1.8} aria-hidden="true" />}>
                  PNG
                </AtriumButton>
                <AtriumButton variant="secondary" size="xs" onClick={handleDownloadSvg} icon={<FileCode2 size={14} strokeWidth={1.8} aria-hidden="true" />}>
                  SVG
                </AtriumButton>
                <AtriumButton variant="primary" size="xs" onClick={() => setShareOpen(true)} icon={<Share2 size={14} strokeWidth={1.8} aria-hidden="true" />}>
                  {isAr ? 'مشاركة' : isEn ? 'Share' : 'Partager'}
                </AtriumButton>
              </div>
            </div>
            <div
              data-sq="card"
              className="flex items-center gap-4 bg-[var(--card)] p-4 rounded-[14px]"
            >
              <div className="p-1.5 rounded-[10px] bg-white border border-black/8 shrink-0">
                <IsoQrSvg value={verifyUrl} sizePx={78} className="w-[78px] h-[78px]" />
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <StandardBarcodeSvg value={shipment.trackingCode} format="code128" height={30} className="w-full h-8" />
                <div className="text-[11px] font-mono break-all text-[var(--muted)]">
                  {shareUrl}
                </div>
              </div>
            </div>
          </section>

          {/* Journey Milestones */}
          <section className="space-y-3">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
              {isAr ? 'مسار الشحنة الزمني' : isEn ? 'Parcel journey' : 'Chronologie d’acheminement'}
            </h3>
            <div className="bg-[var(--card)] rounded-[14px] divide-y divide-[var(--atr-divider)] overflow-hidden">
              {steps.map((step, i) => (
                <div
                  key={`${step.code}_${i}`}
                  className={`px-4 py-3.5 flex items-start justify-between gap-3 ${
                    !step.completed && !step.isCurrent ? 'opacity-55' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        step.isCurrent
                          ? 'bg-[var(--ink)] ring-4 ring-[var(--ink)]/10'
                          : step.completed
                          ? 'bg-[var(--ok-fg)]'
                          : 'bg-[var(--muted)]/40'
                      }`}
                    />
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[14px] font-medium text-[var(--ink)]">
                        {isAr ? step.titleAr : isEn ? step.titleEn : step.titleFr}
                      </div>
                      <div className="text-[12px] text-[var(--muted)] flex items-center gap-1.5">
                        <MapPin size={13} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
                        <span className="truncate">{step.location}</span>
                      </div>
                      {step.notes && (
                        <div className="text-[12px] text-[var(--atr-ink-2)] pt-0.5">
                          {step.notes}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-[var(--muted)] flex items-center gap-1 shrink-0 pt-0.5">
                    <Clock size={12} strokeWidth={1.8} aria-hidden="true" />
                    <span>{step.timestamp ? step.timestamp.slice(0, 16).replace('T', ' ') : '—'}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Recipient Notification */}
          <form onSubmit={handleSendNotice} className="space-y-3.5 pt-2">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--ink)] flex items-center gap-2">
              <MessageSquare size={15} strokeWidth={1.8} className="text-[var(--muted)] shrink-0" aria-hidden="true" />
              <span>
                {isAr ? 'إرسال إشعار للمستلم' : isEn ? 'Send recipient notification' : 'Notifier le destinataire'}
              </span>
            </h3>
            <div className="bg-[var(--card)] rounded-[14px] p-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[12px] font-medium text-[var(--muted)]">
                    {isAr ? 'القناة' : isEn ? 'Channel' : 'Canal'}
                  </span>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as 'whatsapp' | 'email')}
                    className="mt-1.5 w-full rounded-[10px] border border-[var(--atr-divider)] bg-[var(--pod)] text-[var(--ink)] px-3 py-2 text-[13px]"
                  >
                    <option value="whatsapp">WhatsApp ({shipment.recipientPhone})</option>
                    <option value="email">Email ({shipment.recipientName})</option>
                  </select>
                </label>
                <div className="flex flex-col justify-end pb-2">
                  <span className="text-[12px] text-[var(--muted)] truncate">
                    {isAr ? 'العميل:' : isEn ? 'Merchant:' : 'Marchand :'}{' '}
                    <span className="text-[var(--ink)] font-medium">{shipment.merchantName}</span>
                  </span>
                </div>
              </div>
              <label className="block">
                <span className="text-[12px] font-medium text-[var(--muted)]">
                  {isAr ? 'نص الرسالة' : isEn ? 'Message text' : 'Texte du message'}
                </span>
                <textarea
                  rows={2}
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  placeholder={defaultMsg}
                  className="mt-1.5 w-full rounded-[10px] border border-[var(--atr-divider)] bg-[var(--pod)] text-[var(--ink)] px-3 py-2 text-[13px]"
                />
              </label>
              <AtriumButton type="submit" variant="primary" size="md" morph="stay" className="w-full justify-center">
                <MessageSquare size={15} strokeWidth={1.8} aria-hidden="true" />
                <span>
                  {isAr ? 'إرسال وتسجيل الإشعار' : isEn ? 'Send & log notification' : 'Envoyer & journaliser l’avis'}
                </span>
              </AtriumButton>
            </div>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {typeof document !== 'undefined' ? createPortal(drawerContent, document.body) : drawerContent}
      <ShareArtifactModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        language={language as 'fr' | 'en' | 'ar'}
        title={`${shipment.trackingCode} · ${shipment.recipientName}`}
        subtitle={`${shipment.destinationWilaya} · ${shipment.status}`}
        shareText={`${defaultMsg}\n${shareUrl}`}
        verifyUrl={verifyUrl}
        qrValue={verifyUrl}
        pngBlobFactory={() => renderCardOrLabelPngBlob(buildCardParams())}
        svgMarkup={exportCompositeCardSvgMarkup(buildCardParams())}
        filenameBase={`awb-${shipment.trackingCode}`}
        recipientPhone={shipment.recipientPhone}
      />
    </>
  );
};
