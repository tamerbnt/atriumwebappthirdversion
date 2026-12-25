import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  CreditCard,
  FlipHorizontal2,
  GitMerge,
  Mail,
  MessageCircle,
  Plus,
  QrCode,
  Tag,
} from 'lucide-react';
import { Button } from '@/atrium/core';
import { LabelInput } from '../../ui/LabelInput';
import { LabelSelect } from '../../ui/LabelSelect';
import { LiveSwitch } from '../../ui/live/LiveSwitch';
import { BeadTabs } from '../../ui/live/BeadTabs';
import { preloadTabModule, useTabTransition } from '../../../hooks/useTabTransition';
import { TabTransitionPanel } from '../../ui/skeleton/TabTransitionPanel';
import { VerticalTabSkeleton } from '../../ui/skeleton/TabSkeletons';
import {
  buildParty360Summary,
  computePartyRfmScore,
  detectPartyDuplicates,
  normalizeAlgerianPhoneForCrm,
  readGroupBTimelineCache,
} from '../../../utils/crmPartyEngine';
import type {
  CrmLifecycleStage,
  CrmLinkEntityType,
  CrmParty,
  CrmPartyKind,
} from '../../../types/index';
import {
  useAtriumActions,
  useAtriumSelector,
  shallowEqualObjects,
  selectCurrentCrmPartiesFromState,
  selectCurrentCrmPartyLinksFromState,
  selectCurrentCrmPartyNotesFromState,
  selectCurrentCrmFollowUpTasksFromState,
  selectCurrentCrmCommunicationLogsFromState,
  selectCurrentCrmCredentialsFromState,
  selectCurrentCrmPartyRelationshipsFromState,
  selectCurrentPlatformAttachmentsFromState,
  selectCurrentUnifiedDocumentsFromState,
  selectCurrentUnifiedPaymentsFromState,
  selectCurrentCommercialDocsFromState,
  selectCurrentSalesFromState,
  selectCurrentAppointmentsFromState,
  selectCurrentMemberCheckInsFromState,
  selectCurrentRentalBookingsFromState,
  selectCurrentEduEnrollmentsFromState,
  selectCurrentPmProjectsFromState,
  selectCurrentPmPrintOrdersFromState,
  selectCurrentFreelanceInvoicesFromState,
  selectCurrentBusinessConfigFromState,
  selectCurrentBusinessFromState,
  selectCurrentClientCardsFromState,
  selectCurrentClientCardEventsFromState,
  selectCurrentCardBrandingFromState,
  selectCurrentGarageOrdersFromState,
  selectCurrentReLeasesFromState,
  selectCurrentMedicalPrescriptionsFromState,
  selectCurrentChifaClaimsFromState,
  selectCurrentContractorProjectsFromState,
  selectCurrentContractorDgpsFromState,
  selectCurrentLogisticsShipmentsFromState,
  selectCurrentAgriTicketsFromState,
  selectCurrentMfgOrdersFromState,
  selectCurrentLegalMattersFromState,
  selectCurrentNotaryDeedsFromState,
  selectCurrentRewardsPolicyFromState,
  selectCurrentRewardWalletsFromState,
  selectCurrentRewardTiersFromState,
  selectCurrentRewardVouchersFromState,
} from '../../../services/store';
import {
  computeWalletAvailableBalances,
  isRegulatedRewardCategory,
  isRewardsActiveForBusiness,
} from '../../../utils/rewardsEngine';
import { centimesToDzd } from '../../../utils/money';
import { CrmPartyMergeModal } from './CrmPartyMergeModal';
import { ClientSmartPassModal } from '../autoid/ClientSmartPassModal';
import { CardCanvasPreview } from '../cards/CardCanvasPreview';
import { getCardTemplateByKey, normalizeCardNumber } from '../../../lib/cards';
import { resolveCategoryCapabilities } from '../../../utils/categoryCapabilities';
import { SendEmailSidePanel } from '../messaging/SendEmailSidePanel';
import { ClickToWhatsAppButton } from '../messaging/ClickToWhatsAppButton';
import {
  ClientContactMenu,
  ContactConsentCheckbox,
  WhatsAppReadyBadge,
} from '../messaging/ClientContactMenu';
import { generateCardBarcodeSvg, generateCardQrSvg } from '../../../lib/cards/identifiers';

const loadCustomer360SecondaryTabs = () => import('./Customer360SecondaryTabs');
const Customer360SecondaryTabs = React.lazy(() =>
  loadCustomer360SecondaryTabs().then((m) => ({ default: m.Customer360SecondaryTabs }))
);

export interface Customer360PanelProps {
  sourceVertical: string;
  entityType: CrmLinkEntityType;
  entityId: string;
  displayName: string;
  partyKind?: CrmPartyKind;
  phone?: string;
  email?: string;
  nif?: string;
  rc?: string;
  nis?: string;
  ai?: string;
  address?: string;
  wilayaCode?: string;
  notes?: string;
}

type CrmSubView = 'timeline' | 'tasks' | 'comms' | 'vault';

export const Customer360Panel: React.FC<Customer360PanelProps> = ({
  sourceVertical,
  entityType,
  entityId,
  displayName,
  partyKind,
  phone,
  email,
  nif,
  rc,
  nis,
  ai,
  address,
  wilayaCode,
}) => {
  const {
    language,
    currentBranchId,
    currentBusiness,
    currentBusinessConfig,
    currentUser,
    parties,
    links,
    notes,
    tasks,
    comms,
    credentials,
    vaultBadgeCount,
    unifiedDocuments,
    unifiedPayments,
    commercialDocs,
    sales,
    appointments,
    checkIns,
    rentalBookings,
    eduEnrollments,
    pmProjects,
    pmPrintOrders,
    freelanceInvoices,
    clientCards,
    clientCardEvents,
    cardBranding,
    storeGarageOrders,
    storeReLeases,
    storeMedicalPrescriptions,
    storeChifaClaims,
    storeContractorProjects,
    storeContractorDgps,
    storeLogisticsShipments,
    storeAgriTickets,
    storeMfgOrders,
    storeLegalMatters,
    storeNotaryDeeds,
    rewardsPolicy,
    rewardWallets,
    rewardTiers,
    rewardVouchers,
  } = useAtriumSelector(
    (s) => {
      const linksList = selectCurrentCrmPartyLinksFromState(s);
      const activeLink = linksList.find(
        (l) => l.entityType === entityType && l.entityId === entityId && !l.deletedAt
      );
      const linkedPartyId = activeLink?.partyId;
      const relsCount = linkedPartyId
        ? selectCurrentCrmPartyRelationshipsFromState(s).filter(
            (r) => r.parentPartyId === linkedPartyId || r.childPartyId === linkedPartyId
          ).length
        : 0;
      const attCount = selectCurrentPlatformAttachmentsFromState(s).filter(
        (a) => a.entityId === entityId || (linkedPartyId ? a.entityId === linkedPartyId : false)
      ).length;
      return {
        language: s.language,
        currentBranchId: s.currentBranchId,
        currentBusiness: selectCurrentBusinessFromState(s),
        currentBusinessConfig: selectCurrentBusinessConfigFromState(s),
        currentUser: s.currentUser,
        parties: selectCurrentCrmPartiesFromState(s),
        links: linksList,
        notes: selectCurrentCrmPartyNotesFromState(s),
        tasks: selectCurrentCrmFollowUpTasksFromState(s),
        comms: selectCurrentCrmCommunicationLogsFromState(s),
        credentials: selectCurrentCrmCredentialsFromState(s),
        vaultBadgeCount: relsCount + attCount,
        unifiedDocuments: selectCurrentUnifiedDocumentsFromState(s),
        unifiedPayments: selectCurrentUnifiedPaymentsFromState(s),
        commercialDocs: selectCurrentCommercialDocsFromState(s),
        sales: selectCurrentSalesFromState(s),
        appointments: selectCurrentAppointmentsFromState(s),
        checkIns: selectCurrentMemberCheckInsFromState(s),
        rentalBookings: selectCurrentRentalBookingsFromState(s),
        eduEnrollments: selectCurrentEduEnrollmentsFromState(s),
        pmProjects: selectCurrentPmProjectsFromState(s),
        pmPrintOrders: selectCurrentPmPrintOrdersFromState(s),
        freelanceInvoices: selectCurrentFreelanceInvoicesFromState(s),
        clientCards: selectCurrentClientCardsFromState(s),
        clientCardEvents: selectCurrentClientCardEventsFromState(s),
        cardBranding: selectCurrentCardBrandingFromState(s),
        storeGarageOrders: selectCurrentGarageOrdersFromState(s),
        storeReLeases: selectCurrentReLeasesFromState(s),
        storeMedicalPrescriptions: selectCurrentMedicalPrescriptionsFromState(s),
        storeChifaClaims: selectCurrentChifaClaimsFromState(s),
        storeContractorProjects: selectCurrentContractorProjectsFromState(s),
        storeContractorDgps: selectCurrentContractorDgpsFromState(s),
        storeLogisticsShipments: selectCurrentLogisticsShipmentsFromState(s),
        storeAgriTickets: selectCurrentAgriTicketsFromState(s),
        storeMfgOrders: selectCurrentMfgOrdersFromState(s),
        storeLegalMatters: selectCurrentLegalMattersFromState(s),
        storeNotaryDeeds: selectCurrentNotaryDeedsFromState(s),
        rewardsPolicy: selectCurrentRewardsPolicyFromState(s),
        rewardWallets: selectCurrentRewardWalletsFromState(s),
        rewardTiers: selectCurrentRewardTiersFromState(s),
        rewardVouchers: selectCurrentRewardVouchersFromState(s),
      };
    },
    shallowEqualObjects
  );

  const {
    ensurePartyForEntity,
    upsertCrmParty,
    upsertCrmCredential,
    revokeCrmCredential,
    issueClientCard,
    showToast,
  } = useAtriumActions();

  const isAr = language === 'ar';
  const isEn = language === 'en';
  const L = useCallback(
    (en: string, fr: string, ar: string) => (isAr ? ar : isEn ? en : fr),
    [isAr, isEn]
  );
  const capabilities = useMemo(
    () =>
      resolveCategoryCapabilities(
        sourceVertical || currentBusiness?.category,
        currentUser?.role,
        currentBusinessConfig
      ),
    [sourceVertical, currentBusiness?.category, currentUser?.role, currentBusinessConfig]
  );

  const [subView, setSubView] = useState<CrmSubView>('timeline');
  const tabTransition = useTabTransition(subView, {
    kind: 'bead',
    resetKey: `${entityType}:${entityId}`,
  });
  const displaySubView = tabTransition.settledTab;
  const [mergeTarget, setMergeTarget] = useState<CrmParty | null>(null);
  const [isSmartPassOpen, setIsSmartPassOpen] = useState(false);
  const [isEmailPanelOpen, setIsEmailPanelOpen] = useState(false);
  const [drawerCardSide, setDrawerCardSide] = useState<'front' | 'back'>('front');
  const [drawerCardCopied, setDrawerCardCopied] = useState(false);
  const [isIssuingDrawerCard, setIsIssuingDrawerCard] = useState(false);

  // Tags & Lifecycle State
  const [newTagInput, setNewTagInput] = useState('');
  const [lostReasonInput, setLostReasonInput] = useState('');

  // Resolve or lazily ensure linked CrmParty for this vertical record
  const matchedLink = useMemo(
    () =>
      links.find(
        (l) => l.entityType === entityType && l.entityId === entityId && !l.deletedAt
      ),
    [links, entityType, entityId]
  );

  const activeParty = useMemo(() => {
    if (!matchedLink) return null;
    return parties.find((p) => p.id === matchedLink.partyId && !p.deletedAt) || null;
  }, [matchedLink, parties]);

  useEffect(() => {
    if (!entityId || activeParty) return;
    ensurePartyForEntity({
      sourceVertical,
      entityType,
      entityId,
      partyKind,
      displayName,
      phone,
      email,
      nif,
      rc,
      nis,
      ai,
      address,
      wilayaCode,
    });
  }, [
    entityId,
    activeParty,
    sourceVertical,
    entityType,
    partyKind,
    displayName,
    phone,
    email,
    nif,
    rc,
    nis,
    ai,
    address,
    wilayaCode,
    ensurePartyForEntity,
  ]);

  useEffect(() => {
    if (activeParty?.lostReason !== undefined) {
      setLostReasonInput(activeParty.lostReason || '');
    }
  }, [activeParty?.id, activeParty?.lostReason]);

  const phoneNorm = useMemo(
    () => normalizeAlgerianPhoneForCrm(activeParty?.phoneRaw || phone),
    [activeParty?.phoneRaw, phone]
  );

  const duplicates = useMemo(() => {
    if (!activeParty) return [];
    return detectPartyDuplicates(
      {
        id: activeParty.id,
        businessId: activeParty.businessId,
        displayName: activeParty.displayName,
        phone: activeParty.phoneRaw,
        email: activeParty.email,
        nif: activeParty.nif,
        sharedPhoneGroup: activeParty.sharedPhoneGroup,
      },
      parties
    );
  }, [activeParty, parties]);

  const groupBCache = useMemo(() => {
    const legacy = readGroupBTimelineCache(currentBranchId);
    return {
      garageOrders: storeGarageOrders.length > 0 ? storeGarageOrders : legacy.garageOrders,
      reLeases: storeReLeases.length > 0 ? storeReLeases : legacy.reLeases,
      medicalPrescriptions:
        storeMedicalPrescriptions.length > 0
          ? storeMedicalPrescriptions
          : legacy.medicalPrescriptions,
      chifaClaims: storeChifaClaims.length > 0 ? storeChifaClaims : legacy.chifaClaims,
      contractorProjects:
        storeContractorProjects.length > 0 ? storeContractorProjects : legacy.contractorProjects,
      contractorDgps: storeContractorDgps.length > 0 ? storeContractorDgps : legacy.contractorDgps,
      logisticsShipments:
        storeLogisticsShipments.length > 0 ? storeLogisticsShipments : legacy.logisticsShipments,
      agriTickets: storeAgriTickets.length > 0 ? storeAgriTickets : legacy.agriTickets,
      mfgOrders: storeMfgOrders.length > 0 ? storeMfgOrders : legacy.mfgOrders,
      legalMatters: storeLegalMatters.length > 0 ? storeLegalMatters : legacy.legalMatters,
      notaryDeeds: storeNotaryDeeds.length > 0 ? storeNotaryDeeds : legacy.notaryDeeds,
    };
  }, [
    currentBranchId,
    activeParty?.id,
    storeGarageOrders,
    storeReLeases,
    storeMedicalPrescriptions,
    storeChifaClaims,
    storeContractorProjects,
    storeContractorDgps,
    storeLogisticsShipments,
    storeAgriTickets,
    storeMfgOrders,
    storeLegalMatters,
    storeNotaryDeeds,
  ]);

  const summary = useMemo(() => {
    if (!activeParty) return null;
    return buildParty360Summary({
      party: activeParty,
      links,
      unifiedDocuments,
      unifiedPayments,
      commercialDocs,
      sales,
      appointments,
      checkIns,
      rentalBookings,
      eduEnrollments,
      pmProjects,
      pmPrintOrders,
      freelanceInvoices,
      garageOrders: groupBCache.garageOrders,
      reLeases: groupBCache.reLeases,
      medicalPrescriptions: groupBCache.medicalPrescriptions,
      chifaClaims: groupBCache.chifaClaims,
      contractorProjects: groupBCache.contractorProjects,
      contractorDgps: groupBCache.contractorDgps,
      logisticsShipments: groupBCache.logisticsShipments,
      agriTickets: groupBCache.agriTickets,
      mfgOrders: groupBCache.mfgOrders,
      legalMatters: groupBCache.legalMatters,
      notaryDeeds: groupBCache.notaryDeeds,
      notes,
      tasks,
      communications: comms,
    });
  }, [
    activeParty,
    links,
    unifiedDocuments,
    unifiedPayments,
    commercialDocs,
    sales,
    appointments,
    checkIns,
    rentalBookings,
    eduEnrollments,
    pmProjects,
    pmPrintOrders,
    freelanceInvoices,
    groupBCache,
    notes,
    tasks,
    comms,
  ]);

  const rfm = useMemo(() => {
    if (!summary) return null;
    return computePartyRfmScore({
      timeline: summary.timeline,
      totalBilledDzd: summary.totalBilledDzd,
    });
  }, [summary]);

  const partyNotes = useMemo(
    () => (activeParty ? notes.filter((n) => n.partyId === activeParty.id && !n.deletedAt) : []),
    [notes, activeParty]
  );
  const partyTasks = useMemo(
    () => (activeParty ? tasks.filter((t) => t.partyId === activeParty.id && !t.deletedAt) : []),
    [tasks, activeParty]
  );
  const partyComms = useMemo(
    () => (activeParty ? comms.filter((c) => c.partyId === activeParty.id) : []),
    [comms, activeParty]
  );

  const handleSubTabChange = useCallback((val: string) => {
    setSubView(val as CrmSubView);
  }, []);

  const handleTabHover = useCallback((val: string) => {
    if (val !== 'timeline') {
      preloadTabModule(loadCustomer360SecondaryTabs);
    }
  }, []);

  const timelineCount = summary?.timeline.length ?? 0;
  const partyTasksCount = partyTasks.length;
  const partyCommsCount = partyComms.length;
  const beadTabOptions = useMemo(
    () => [
      {
        value: 'timeline',
        label: L('Timeline', 'Fil', 'السجل'),
        count: timelineCount,
      },
      {
        value: 'tasks',
        label: L('Tasks', 'Relances', 'المهام'),
        count: partyTasksCount,
      },
      {
        value: 'comms',
        label: L('Messages', 'Messages', 'الرسائل'),
        count: partyCommsCount,
      },
      {
        value: 'vault',
        label: L('Vault & Wallet', 'Coffre & Réseau', 'المحفظة والملفات'),
        count: vaultBadgeCount,
      },
    ],
    [L, timelineCount, partyTasksCount, partyCommsCount, vaultBadgeCount]
  );

  const activePartyId = activeParty?.id || null;
  const activeWallet = useMemo(
    () =>
      activePartyId
        ? rewardWallets.find((w) => w.partyId === activePartyId && !w.deletedAt) || null
        : null,
    [rewardWallets, activePartyId]
  );
  const walletAvail = useMemo(() => computeWalletAvailableBalances(activeWallet), [activeWallet]);
  const activeVouchersCount = useMemo(
    () =>
      activePartyId
        ? rewardVouchers.filter(
            (v) =>
              v.partyId === activePartyId &&
              v.status === 'active' &&
              v.usedCount < v.maxUses &&
              !v.deletedAt
          ).length
        : 0,
    [rewardVouchers, activePartyId]
  );

  if (!activeParty || !summary || !rfm) {
    return (
      <div className="p-4 text-center t-small text-[var(--muted)]">
        {L('Loading Customer 360° profile…', 'Chargement du profil 360°…', 'جاري تحميل الملف الموحد…')}
      </div>
    );
  }

  const entityCreds = credentials.filter(
    (c) => (c.entityId === entityId || c.partyId === activeParty.id) && c.status === 'active'
  );
  const avoirDzd = activeWallet
    ? centimesToDzd(walletAvail.availableAvoirCentimes)
    : Math.round((activeParty.walletBalanceCentimes || 0) / 100);
  const promoCreditDzd = centimesToDzd(walletAvail.availableCreditCentimes);
  const pointsAvail = activeWallet ? walletAvail.availablePoints : activeParty.loyaltyPoints || 0;
  const activeTier = activeWallet?.currentTierId
    ? rewardTiers.find((t) => t.id === activeWallet.currentTierId && !t.deletedAt) || null
    : null;
  const isRegulatedLocked =
    isRegulatedRewardCategory(currentBusiness?.category) && !rewardsPolicy?.regulatedVerticalUnlocked;
  const isRewardsActive = isRewardsActiveForBusiness(currentBusiness?.category, rewardsPolicy);
  const walletBalanceDzd = avoirDzd;

  const handleAddTag = () => {
    const clean = newTagInput.trim();
    if (!clean) return;
    const nextTags = Array.from(new Set([...(activeParty.tags || []), clean]));
    upsertCrmParty({
      id: activeParty.id,
      displayName: activeParty.displayName,
      tags: nextTags,
    });
    setNewTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    upsertCrmParty({
      id: activeParty.id,
      displayName: activeParty.displayName,
      tags: (activeParty.tags || []).filter((t) => t !== tagToRemove),
    });
  };

  const rfmTextCls =
    rfm.tier === 'champion' || rfm.tier === 'loyal'
      ? 'text-[var(--ok-fg)]'
      : rfm.tier === 'at_risk' || rfm.tier === 'dormant'
      ? 'text-[var(--danger-fg,var(--atr-danger))]'
      : 'text-[var(--info-fg)]';

  const sectionHeadingCls =
    'm-0 mb-2.5 text-[13px] font-semibold leading-[1.3] tracking-[-0.01em] rtl:tracking-normal normal-case text-[var(--muted)]';

  return (
    <div data-testid="customer-360-panel" className="flex flex-col gap-6 sm:gap-8 select-text">
      {/* Duplicate Detection Banner */}
      {duplicates.length > 0 && (
        <div
          data-testid="crm-duplicate-banner"
          data-sq="card"
          data-sq-border="none"
          className="p-4 rounded-2xl bg-[var(--warn-bg)] border border-[var(--warn-bdr)] space-y-3"
        >
          <div className="flex items-start gap-2.5 text-[var(--warn-fg)] font-medium text-[13px] leading-[1.4]">
            <AlertTriangle size={16} strokeWidth={1.85} aria-hidden="true" className="shrink-0 mt-0.5" />
            <span>
              {duplicates[0].isSharedFamilyPhone
                ? L(
                    'Shared phone number detected across profiles (kept separate by family policy).',
                    'Numéro partagé détecté sur d’autres fiches (séparé par défaut si famille).',
                    'تم رصد رقم هاتف مشترك مع ملف آخر.'
                  )
                : L(
                    'Potential duplicate CRM profile detected (same NIF, email, or phone).',
                    'Doublon potentiel détecté (même NIF, e-mail ou téléphone).',
                    'تم اكتشاف ملف مكرر محتمل (نفس NIF أو البريد أو الهاتف).'
                  )}
            </span>
          </div>
          <div className="space-y-2">
            {duplicates.slice(0, 3).map((dup) => (
              <div
                key={dup.party.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[var(--panel)] text-[var(--ink)] text-[13.5px]"
              >
                <div className="min-w-0">
                  <span className="font-medium block truncate">{dup.party.displayName}</span>
                  <span className="text-[12px] text-[var(--muted)] tabular-nums">
                    {dup.reasons.join(' · ')}
                  </span>
                </div>
                <Button
                  type="button"
                  tone="soft"
                  size={32}
                  leading={<GitMerge size={14} strokeWidth={2} aria-hidden="true" />}
                  onClick={() => setMergeTarget(dup.party)}
                >
                  {L('Merge', 'Fusionner', 'دمج')}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 360 KPI Summary — generous 2/3-column grid so figures never squeeze */}
      <section>
        <h3 className={sectionHeadingCls}>{L('Summary', 'Synthèse', 'ملخص')}</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <div data-sq="card" data-sq-border="none" className="bg-[var(--panel)] text-[var(--ink)] px-4 py-3.5 border-0">
            <div className="text-[12px] text-[var(--muted)] leading-[1.3]">{L('Billed', 'Facturé', 'المفوتر')}</div>
            <div className="mt-1 text-[17px] font-semibold tracking-[-0.02em] rtl:tracking-normal tabular-nums leading-[1.2]">
              {summary.totalBilledDzd.toLocaleString('en-US')} DA
            </div>
          </div>
          <div data-sq="card" data-sq-border="none" className="bg-[var(--panel)] text-[var(--ink)] px-4 py-3.5 border-0">
            <div className="text-[12px] text-[var(--muted)] leading-[1.3]">{L('Paid', 'Encaissé', 'المدفوع')}</div>
            <div className="mt-1 text-[17px] font-semibold tracking-[-0.02em] rtl:tracking-normal tabular-nums leading-[1.2] text-[var(--ok-fg)]">
              {summary.totalPaidDzd.toLocaleString('en-US')} DA
            </div>
          </div>
          <div data-sq="card" data-sq-border="none" className="bg-[var(--panel)] text-[var(--ink)] px-4 py-3.5 border-0">
            <div className="text-[12px] text-[var(--muted)] leading-[1.3]">{L('Balance', 'Solde dû', 'الرصيد')}</div>
            <div
              className={`mt-1 text-[17px] font-semibold tracking-[-0.02em] rtl:tracking-normal tabular-nums leading-[1.2] ${
                summary.openBalanceDzd > 0 ? 'text-[var(--warn-fg)]' : 'text-[var(--ink)]'
              }`}
            >
              {summary.openBalanceDzd.toLocaleString('en-US')} DA
            </div>
          </div>
          <div data-sq="card" data-sq-border="none" className="bg-[var(--panel)] text-[var(--ink)] px-4 py-3.5 border-0">
            <div className="text-[12px] text-[var(--muted)] leading-[1.3]">
              {isRegulatedLocked
                ? L('Prepaid Avoir', 'Avoir Prépayé', 'الرصيد المسبق')
                : L('Wallet & Rewards', 'Avoir & Fidélité', 'المحفظة والمكافآت')}
            </div>
            <div className="mt-1 text-[17px] font-semibold tracking-[-0.02em] rtl:tracking-normal tabular-nums leading-[1.2]">
              {avoirDzd.toLocaleString('en-US')} DA
            </div>
            {!isRegulatedLocked && isRewardsActive && (
              <div className="mt-0.5 text-[11.5px] text-[var(--muted)] tabular-nums truncate">
                +{promoCreditDzd.toLocaleString('en-US')} DA · {pointsAvail} pts
                {activeTier ? ` · ${activeTier.name}` : ''}
                {walletAvail.stampsCount > 0 || activeVouchersCount > 0
                  ? ` · ${walletAvail.stampsCount}★/${activeVouchersCount}🎫`
                  : ''}
              </div>
            )}
          </div>
          <div data-sq="card" data-sq-border="none" className="bg-[var(--panel)] text-[var(--ink)] px-4 py-3.5 border-0">
            <div className="text-[12px] text-[var(--muted)] leading-[1.3]">{L('Open tasks', 'Relances', 'المهام')}</div>
            <div className="mt-1 text-[17px] font-semibold tracking-[-0.02em] rtl:tracking-normal tabular-nums leading-[1.2]">
              {summary.openTasksCount}
            </div>
          </div>
          <div data-sq="card" data-sq-border="none" className="bg-[var(--panel)] text-[var(--ink)] px-4 py-3.5 border-0">
            <div className="text-[12px] text-[var(--muted)] leading-[1.3]">{L('Loyalty score', 'Score RFM', 'تقييم RFM')}</div>
            <div className={`mt-1 text-[17px] font-semibold tracking-[-0.02em] rtl:tracking-normal tabular-nums leading-[1.2] inline-flex items-center gap-1.5 ${rfmTextCls}`}>
              <span>{rfm.score}/100</span>
            </div>
            <div className="mt-0.5 text-[11.5px] text-[var(--muted)] capitalize">
              {rfm.tier.replace('_', ' ')}
            </div>
          </div>
        </div>
      </section>

      {/* Contact & Channels */}
      <section>
        <h3 className={sectionHeadingCls}>{L('Contact & channels', 'Contact & canaux', 'التواصل والقنوات')}</h3>
        <div
          data-sq="card"
          data-sq-border="none"
          className="card bg-[var(--panel)] text-[var(--ink)] px-4 sm:px-5 py-4 space-y-4 border-0"
        >
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[14px]">
              <span className="font-medium text-[var(--ink)] tabular-nums">
                {phoneNorm.valid && phoneNorm.e164
                  ? `${phoneNorm.e164} · ${phoneNorm.operator}`
                  : activeParty.phoneRaw || L('No phone', 'Sans téléphone', 'بدون هاتف')}
              </span>
              <span aria-hidden="true" className="text-[var(--muted)] opacity-45">·</span>
              <WhatsAppReadyBadge
                phone={activeParty.phoneRaw || activeParty.phoneE164 || phone}
                language={isAr ? 'ar' : isEn ? 'en' : 'fr'}
              />
            </div>

            {(activeParty.sharedPhoneGroup || summary.linkedVerticals.length > 0) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[var(--muted)]">
                {activeParty.sharedPhoneGroup && (
                  <span>{L('Shared family line', 'Ligne familiale partagée', 'رقم عائلي مشترك')}</span>
                )}
                {activeParty.sharedPhoneGroup && summary.linkedVerticals.length > 0 && (
                  <span aria-hidden="true" className="opacity-45">·</span>
                )}
                {summary.linkedVerticals.length > 0 && (
                  <span className="capitalize">
                    {summary.linkedVerticals.map((v) => v.replace('_', ' ')).join(' · ')}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--atr-divider)]">
            <ClientContactMenu
              compact
              party={activeParty}
              phone={activeParty.phoneRaw || phone}
              email={activeParty.email || email}
              onSelectEmail={() => setIsEmailPanelOpen(true)}
              onSelectWhatsApp={() => {
                setSubView('comms');
              }}
            />
            <button
              type="button"
              onClick={() => setIsEmailPanelOpen(true)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--card)] border-0 text-[13px] font-medium text-[var(--ink)] inline-flex items-center gap-2 hover:bg-[var(--hover)] focus-visible:outline-2 focus-visible:outline-[var(--pri)] cursor-pointer transition-colors"
            >
              <Mail size={15} strokeWidth={1.8} aria-hidden="true" className="text-[var(--muted)] shrink-0" />
              <span>{L('Send email', 'Envoyer e-mail', 'إرسال بريد')}</span>
            </button>
            <ClickToWhatsAppButton
              compact
              party={activeParty}
              phone={activeParty.phoneRaw || phone}
              recipientName={activeParty.displayName}
              onOpenEmailFallback={() => setIsEmailPanelOpen(true)}
            />
            {capabilities.supportsClientCardStudio && (
              <Button
                type="button"
                tone="soft"
                size={40}
                leading={<QrCode size={15} strokeWidth={1.85} aria-hidden="true" />}
                onClick={() => setIsSmartPassOpen(true)}
              >
                {L('Smart Pass', 'Carte QR / NFC', 'بطاقة QR / NFC')}
                {entityCreds.length > 0 ? ` (${entityCreds.length})` : ''}
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Profile, Pipeline & Tags */}
      <section>
        <h3 className={sectionHeadingCls}>{L('Profile & tags', 'Profil & étiquettes', 'الملف والوسوم')}</h3>
        <div
          data-sq="card"
          data-sq-border="none"
          className="card bg-[var(--panel)] text-[var(--ink)] px-4 sm:px-5 py-4 space-y-4 border-0"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <LabelSelect
              field="crmLifecycleStage"
              label={L('Pipeline Stage', 'Cycle de vie', 'مرحلة العميل')}
              value={activeParty.lifecycleStage || 'customer'}
              onChange={(v) =>
                upsertCrmParty({
                  id: activeParty.id,
                  displayName: activeParty.displayName,
                  lifecycleStage: v as CrmLifecycleStage,
                })
              }
              options={[
                { value: 'lead', label: L('Lead / Prospect', 'Prospect', 'عميل محتمل') },
                { value: 'qualified', label: L('Qualified', 'Qualifié', 'مؤهل') },
                { value: 'customer', label: L('Active Client', 'Client Actif', 'عميل نشط') },
                { value: 'vip', label: 'VIP / Champion' },
                { value: 'at_risk', label: L('At Risk', 'À risque', 'معرض للفقدان') },
                { value: 'churned', label: L('Churned / Lost', 'Perdu / Inactif', 'مفقود / متوقف') },
              ]}
            />
            <LabelSelect
              field="crmPrefLanguage"
              label={L('Preferred Lang', 'Langue préférée', 'اللغة المفضلة')}
              value={activeParty.preferredLanguage}
              onChange={(v) =>
                upsertCrmParty({
                  id: activeParty.id,
                  displayName: activeParty.displayName,
                  preferredLanguage: v as 'fr' | 'ar' | 'en',
                })
              }
              options={[
                { value: 'fr', label: 'Français' },
                { value: 'ar', label: 'العربية' },
                { value: 'en', label: 'English' },
              ]}
            />
          </div>

          {activeParty.lifecycleStage === 'churned' && (
            <div className="flex items-end gap-2 pt-3 border-t border-[var(--atr-divider)]">
              <div className="flex-1">
                <LabelInput
                  field="crmLostReason"
                  label={L('Loss Reason', 'Motif de perte', 'سبب التوقف')}
                  value={lostReasonInput}
                  onChange={setLostReasonInput}
                  placeholder={L('Price, competitor, relocated…', 'Prix, concurrence…', 'السعر، المنافسة…')}
                />
              </div>
              <Button
                type="button"
                tone="soft"
                size={36}
                onClick={() =>
                  upsertCrmParty({
                    id: activeParty.id,
                    displayName: activeParty.displayName,
                    lostReason: lostReasonInput,
                  })
                }
              >
                {L('Save', 'Enregistrer', 'حفظ')}
              </Button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--atr-divider)]">
            <div className="min-w-0">
              <div className="text-[14px] text-[var(--ink)]">{L('Shared phone line', 'Téléphone partagé', 'رقم هاتف مشترك')}</div>
              <div className="text-[12px] text-[var(--muted)]">{L('Keep family profiles separate', 'Séparer les fiches familiales', 'إبقاء ملفات العائلة منفصلة')}</div>
            </div>
            <LiveSwitch
              checked={Boolean(activeParty.sharedPhoneGroup)}
              aria-label={L('Shared family phone', 'Téléphone familial partagé', 'رقم عائلي مشترك')}
              onCheckedChange={(checked) =>
                upsertCrmParty({
                  id: activeParty.id,
                  displayName: activeParty.displayName,
                  sharedPhoneGroup: checked,
                })
              }
            />
          </div>

          {/* Tags Editor */}
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--atr-divider)]">
            {(activeParty.tags || []).map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--card)] text-[var(--ink)] text-[12.5px] font-medium"
              >
                <Tag size={12} strokeWidth={1.85} aria-hidden="true" className="text-[var(--muted)] shrink-0" />
                <span>{tag}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  className="text-[var(--muted)] hover:text-[var(--atr-danger)] cursor-pointer leading-none ms-0.5"
                  aria-label={`Remove tag ${tag}`}
                >
                  ×
                </button>
              </span>
            ))}
            <div className="inline-flex items-center gap-1.5">
              <input
                type="text"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder={L('+ Add tag', '+ Tag / Seg.', '+ وسم')}
                className="w-32 px-3 py-1 rounded-full bg-[var(--card)] text-[var(--ink)] text-[12.5px] outline-none border-0 placeholder:text-[var(--muted)]"
              />
              {newTagInput.trim() && (
                <Button type="button" tone="soft" size={28} onClick={handleAddTag}>
                  <Plus size={14} strokeWidth={2} aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Digital Card Studio Preview */}
      {capabilities.supportsClientCardStudio && (() => {
        const matchingCards = clientCards.filter(
          (c) => c.clientId === entityId || (activeParty?.id && c.clientId === activeParty.id)
        );
        const issuedCard =
          matchingCards.find((c) => c.status === 'active') || matchingCards[0] || null;
        const previewTemplate = getCardTemplateByKey(
          issuedCard?.templateKey || cardBranding.defaultTemplateKey
        );
        const previewNumber =
          issuedCard?.cardNumber || normalizeCardNumber(undefined, `${entityId}:${activeParty.id}`);
        const previewQr =
          issuedCard?.qrShortUrl || activeParty.cardToken || '';
        const lastCardEvent = issuedCard
          ? clientCardEvents.find((ev) => ev.cardId === issuedCard.id)
          : undefined;
        const cardStatus = issuedCard?.status || 'draft';
        const statusTextCls =
          cardStatus === 'active'
            ? 'text-[var(--ok-fg)]'
            : cardStatus === 'revoked' || cardStatus === 'lost' || cardStatus === 'expired'
            ? 'text-[var(--atr-danger)]'
            : 'text-[var(--muted)]';

        return (
          <section>
            <h3 className={sectionHeadingCls}>{L('Digital card', 'Carte digitale', 'البطاقة الرقمية')}</h3>
            <div
              data-sq="card"
              data-sq-border="none"
              className="card bg-[var(--panel)] text-[var(--ink)] p-4 sm:p-5 flex flex-col sm:flex-row items-center sm:items-start gap-5 border-0"
            >
              <div className="shrink-0">
                <CardCanvasPreview
                  templateKey={previewTemplate.key}
                  side={drawerCardSide}
                  brandHex={issuedCard?.brandHex || cardBranding.brandHex}
                  logoUrl={issuedCard?.logoUrl ?? cardBranding.logoUrl}
                  logoHasTransparency={
                    issuedCard?.logoHasTransparency ?? cardBranding.logoHasTransparency
                  }
                  logoEngraved={issuedCard?.logoEngraved ?? cardBranding.logoEngraved}
                  businessName={issuedCard?.displayName || cardBranding.displayName}
                  clientName={activeParty.displayName}
                  cardNumber={previewNumber}
                  kindLabel={issuedCard?.kindLabel || previewTemplate.defaultSampleKind}
                  returnAddress={cardBranding.returnAddress}
                  returnPhone={cardBranding.returnPhone}
                  validUntil={issuedCard?.validUntil || undefined}
                  qrPayload={previewQr}
                  nfcFitted={issuedCard ? issuedCard.nfcFitted : Boolean(entityCreds.some((c) => c.credentialType === 'nfc_uid' && c.status === 'active'))}
                  locale={isAr ? 'ar' : isEn ? 'en' : 'fr'}
                  baseLogoStyle={issuedCard?.baseLogoStyle ?? cardBranding.baseLogoStyle}
                  baseTypography={issuedCard?.baseTypography ?? cardBranding.baseTypography}
                  baseUppercase={issuedCard?.baseUppercase ?? cardBranding.baseUppercase}
                  widthPx={220}
                  lazy={false}
                  instanceId={`crm_drawer_${entityId}`}
                />
              </div>

              <div className="flex-1 min-w-0 space-y-3 w-full">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-semibold text-[var(--ink)] truncate">
                      {isAr ? previewTemplate.nameAr : isEn ? previewTemplate.name : previewTemplate.nameFr}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium shrink-0 ${statusTextCls}`}>
                      <i className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
                      {cardStatus === 'active'
                        ? L('Active', 'Active', 'نشطة')
                        : cardStatus === 'revoked'
                        ? L('Revoked', 'Révoquée', 'ملغاة')
                        : cardStatus === 'expired'
                        ? L('Expired', 'Expirée', 'منتهية')
                        : L('Draft', 'Brouillon', 'مسودة')}
                    </span>
                  </div>
                  <div className="text-[12.5px] tabular-nums text-[var(--muted)]">
                    #{previewNumber}
                    {issuedCard?.nfcUid ? ` · NFC ${issuedCard.nfcUid}` : ''}
                  </div>
                  {lastCardEvent && (
                    <div className="text-[12px] text-[var(--muted)] truncate pt-0.5">
                      {L('Last event', 'Dernier événement', 'آخر حدث')}: {lastCardEvent.type} ·{' '}
                      {new Date(lastCardEvent.at).toLocaleDateString(isAr ? 'ar-DZ' : isEn ? 'en-US' : 'fr-FR')}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    tone="soft"
                    size={32}
                    onClick={() => setDrawerCardSide((s) => (s === 'front' ? 'back' : 'front'))}
                  >
                    <FlipHorizontal2 size={14} strokeWidth={2} aria-hidden="true" className="me-1.5" />
                    {drawerCardSide === 'front'
                      ? L('Flip', 'Verso', 'عرض الخلف')
                      : L('Front', 'Recto', 'عرض الأمام')}
                  </Button>

                  {issuedCard?.qrShortUrl && (
                    <Button
                      type="button"
                      tone="soft"
                      size={32}
                      onClick={() => {
                        try {
                          void navigator.clipboard?.writeText(issuedCard.qrShortUrl || '');
                        } catch (err) {
                          void err;
                        }
                        setDrawerCardCopied(true);
                        showToast({
                          type: 'success',
                          title: L('Card URL copied', 'Lien carte copié', 'تم نسخ الرابط'),
                          message: issuedCard.qrShortUrl || '',
                        });
                        setTimeout(() => setDrawerCardCopied(false), 1800);
                      }}
                    >
                      {drawerCardCopied ? (
                        <Check size={14} strokeWidth={2} aria-hidden="true" className="me-1.5" />
                      ) : (
                        <Copy size={14} strokeWidth={2} aria-hidden="true" className="me-1.5" />
                      )}
                      {L('Copy URL', 'Copier lien', 'نسخ الرابط')}
                    </Button>
                  )}

                  {!issuedCard && (
                    <Button
                      type="button"
                      tone="accent"
                      size={32}
                      disabled={isIssuingDrawerCard}
                      onClick={() => {
                        setIsIssuingDrawerCard(true);
                        void issueClientCard({
                          clientId: entityId,
                          clientName: activeParty.displayName,
                          vertical: sourceVertical,
                          templateKey: cardBranding.defaultTemplateKey,
                          brandHex: cardBranding.brandHex,
                          displayName: cardBranding.displayName,
                          baseLogoStyle: cardBranding.baseLogoStyle,
                          baseTypography: cardBranding.baseTypography,
                          baseUppercase: cardBranding.baseUppercase,
                        })
                          .then((created) => {
                            showToast({
                              type: 'success',
                              title: L('Card Issued', 'Carte émise', 'تم إصدار البطاقة'),
                              message: `#${created.cardNumber}`,
                            });
                          })
                          .finally(() => setIsIssuingDrawerCard(false));
                      }}
                    >
                      <QrCode size={14} strokeWidth={2} aria-hidden="true" className="me-1.5" />
                      {L('Issue Card', 'Émettre carte', 'إصدار بطاقة')}
                    </Button>
                  )}

                  <Button
                    type="button"
                    tone={issuedCard ? 'accent' : 'soft'}
                    size={32}
                    onClick={() => setIsSmartPassOpen(true)}
                  >
                    <CreditCard size={14} strokeWidth={2} aria-hidden="true" className="me-1.5" />
                    {L('Card Studio', 'Studio Carte', 'استوديو البطاقة')}
                  </Button>
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Communication Consent — clean grouped list rows */}
      <section>
        <h3 className={sectionHeadingCls}>{L('Communication consent', 'Préférences de contact', 'موافقات التواصل')}</h3>
        <div
          data-sq="card"
          data-sq-border="none"
          className="card bg-[var(--panel)] text-[var(--ink)] px-4 sm:px-5 py-1 border-0"
        >
          <div className="py-1 border-b border-[var(--atr-divider)]">
            <ContactConsentCheckbox
              party={activeParty}
              language={isAr ? 'ar' : isEn ? 'en' : 'fr'}
            />
          </div>
          <div className="flex items-center justify-between gap-3 py-3 border-b border-[var(--atr-divider)]">
            <span className="text-[14px] text-[var(--ink)]">WhatsApp</span>
            <LiveSwitch
              checked={activeParty.consentWhatsapp && !activeParty.optOutAll}
              disabled={activeParty.optOutAll}
              aria-label="WhatsApp consent"
              onCheckedChange={(v) =>
                upsertCrmParty({
                  id: activeParty.id,
                  displayName: activeParty.displayName,
                  consentWhatsapp: v,
                })
              }
            />
          </div>
          <div className="flex items-center justify-between gap-3 py-3 border-b border-[var(--atr-divider)]">
            <span className="text-[14px] text-[var(--ink)]">Email</span>
            <LiveSwitch
              checked={activeParty.consentEmail && !activeParty.optOutAll}
              disabled={activeParty.optOutAll}
              aria-label="Email consent"
              onCheckedChange={(v) =>
                upsertCrmParty({
                  id: activeParty.id,
                  displayName: activeParty.displayName,
                  consentEmail: v,
                })
              }
            />
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <span className="text-[14px] font-medium text-[var(--atr-danger)]">
              {L('Opt-out all', 'Refuser tout contact', 'حظر جميع الرسائل')}
            </span>
            <LiveSwitch
              checked={activeParty.optOutAll}
              aria-label={L('Opt-out all communications', 'Refuser toute communication', 'إيقاف جميع الرسائل')}
              onCheckedChange={(v) =>
                upsertCrmParty({
                  id: activeParty.id,
                  displayName: activeParty.displayName,
                  optOutAll: v,
                })
              }
            />
          </div>
        </div>
      </section>

      {/* Sub-navigation */}
      <div className="pt-1 space-y-4">
        <BeadTabs calm
          variant="compact"
          value={subView}
          onValueChange={handleSubTabChange}
          onTransitionSettle={tabTransition.notifySettled}
          onTabHover={handleTabHover}
          aria-label={L('Customer 360 views', 'Vues CRM 360', 'أقسام CRM 360')}
          options={beadTabOptions}
        />

      <TabTransitionPanel
        isSwitching={tabTransition.isSwitching}
        revealKey={tabTransition.revealKey}
        skeleton={
          <VerticalTabSkeleton
            preset={tabTransition.activeTab === 'vault' ? 'collection_grid' : 'collection_table'}
            rowCount={4}
            cardCount={4}
          />
        }
      >
      {/* TAB 1: Timeline 360 */}
      {displaySubView === 'timeline' && (
        <div
          data-sq="card"
          data-sq-border="none"
          className="card bg-[var(--panel)] text-[var(--ink)] px-4 sm:px-5 py-1 border-0"
        >
          {summary.timeline.length === 0 ? (
            <p className="py-8 text-center text-[13.5px] text-[var(--muted)] m-0">
              {L(
                'No cross-vertical interactions recorded yet.',
                'Aucune interaction inter-modules enregistrée pour ce tiers.',
                'لا توجد تعاملات مسجلة بعد.'
              )}
            </p>
          ) : (
            summary.timeline.slice(0, 20).map((item) => {
              const isEmailComm =
                item.kind === 'communication' && item.title.toUpperCase().startsWith('EMAIL');
              const isWaComm =
                item.kind === 'communication' && item.title.toUpperCase().startsWith('WHATSAPP');
              const timeLabel = item.date && item.date.length > 10
                ? `${item.date.slice(0, 10)} ${item.date.slice(11, 16)}`
                : item.date?.slice(0, 10) || '—';
              return (
                <div
                  key={item.id}
                  className="atr-cv-auto flex justify-between items-start gap-3 py-3.5 border-b last:border-b-0 border-[var(--atr-divider)] text-[14px] leading-[1.35]"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {isEmailComm && (
                      <Mail
                        size={15}
                        strokeWidth={1.8}
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-[var(--muted)]"
                      />
                    )}
                    {isWaComm && (
                      <MessageCircle
                        size={15}
                        strokeWidth={1.8}
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-[var(--ok-fg)]"
                      />
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-medium text-[var(--ink)] truncate">
                        {isWaComm && item.status === 'sent'
                          ? L('WhatsApp sent', 'WhatsApp envoyé', 'تم إرسال واتساب') +
                            ` · ${item.title.replace(/^WHATSAPP\s*·\s*/i, '')}`
                          : item.title}
                      </div>
                      {item.subtitle && (
                        <div className="text-[13px] text-[var(--muted)] truncate">{item.subtitle}</div>
                      )}
                      <small className="block text-[12px] tabular-nums text-[var(--muted)] opacity-85">
                        {timeLabel}
                        {item.vertical ? ` · ${item.vertical.replace('_', ' ')}` : ''}
                      </small>
                    </div>
                  </div>
                  <div className="text-end shrink-0 space-y-0.5">
                    {item.amountDzd !== undefined && (
                      <div className="font-medium tabular-nums text-[13.5px] text-[var(--ink)]">
                        {Math.round(item.amountDzd).toLocaleString('en-US')} DA
                      </div>
                    )}
                    {item.status && (
                      <div className="text-[12px] text-[var(--muted)] capitalize">
                        {item.status}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {displaySubView !== 'timeline' && (
        <Customer360SecondaryTabs
          subView={displaySubView}
          activeParty={activeParty}
          sourceVertical={sourceVertical}
          entityType={entityType}
          entityId={entityId}
          displayName={displayName}
          phoneNorm={phoneNorm}
          language={language}
          partyNotes={partyNotes}
          partyTasks={partyTasks}
          partyComms={partyComms}
        />
      )}
      </TabTransitionPanel>
      </div>

      <CrmPartyMergeModal
        isOpen={Boolean(mergeTarget)}
        onClose={() => setMergeTarget(null)}
        sourceParty={mergeTarget}
        targetParty={activeParty}
        onMerged={() => setMergeTarget(null)}
      />

      {capabilities.supportsClientCardStudio && (
      <ClientSmartPassModal
        isOpen={isSmartPassOpen}
        onClose={() => setIsSmartPassOpen(false)}
        locale={isAr ? 'ar' : isEn ? 'en' : 'fr'}
        subject={{
          id: entityId,
          vertical: sourceVertical,
          businessId: activeParty.businessId,
          branchName: currentBusiness?.name,
          fullName: activeParty.displayName,
          roleLabel: activeParty.partyKind.toUpperCase(),
          subtitle: activeParty.wilayaCode ? `Wilaya ${activeParty.wilayaCode}` : undefined,
          phone: activeParty.phoneE164 || activeParty.phoneRaw,
          qrToken: activeParty.cardToken,
        }}
        credentials={entityCreds}
        onBindCredential={async ({ type, value, label }) => {
          upsertCrmCredential({
            partyId: activeParty.id,
            sourceVertical,
            entityId,
            credentialType: type,
            credentialValue: value,
            label,
          });
          if (type === 'qr') {
            upsertCrmParty({
              id: activeParty.id,
              displayName: activeParty.displayName,
              cardToken: value,
            });
          }
        }}
        onRevokeCredential={async (credIdOrType) => {
          revokeCrmCredential(credIdOrType, 'Revoked in Customer 360');
        }}
        showToast={(msg) =>
          showToast({
            type: 'success',
            title: L('Smart Pass', 'Carte Client', 'البطاقة الذكية'),
            message: msg,
          })
        }
      />
      )}

      {(() => {
        const matchingCards = clientCards.filter(
          (c) => c.clientId === entityId || c.clientId === activeParty.id
        );
        const activeCard =
          matchingCards.find((c) => c.status === 'active') || matchingCards[0] || null;
        const tokenFromUrl =
          activeCard?.qrShortUrl?.split('/c/')[1]?.split(/[?#]/)[0] ||
          activeParty.cardToken ||
          null;
        const renderTpl = getCardTemplateByKey(
          activeCard?.templateKey || cardBranding.defaultTemplateKey
        );
        const cardNumber =
          activeCard?.cardNumber || normalizeCardNumber(undefined, `${entityId}:${activeParty.id}`);
        const qrTarget = activeCard?.qrShortUrl || (tokenFromUrl ? `/c/${tokenFromUrl}` : '');
        const renderInputs =
          tokenFromUrl && qrTarget
            ? {
                front: {
                  templateKey: renderTpl.key,
                  side: 'front' as const,
                  brandHex: activeCard?.brandHex || cardBranding.brandHex,
                  brandEffectiveHex: activeCard?.brandHex || cardBranding.brandHex,
                  logo: (activeCard?.logoUrl ?? cardBranding.logoUrl)
                    ? {
                        url: (activeCard?.logoUrl ?? cardBranding.logoUrl) as string,
                        hasTransparency: Boolean(
                          activeCard?.logoHasTransparency ?? cardBranding.logoHasTransparency
                        ),
                        engraved: Boolean(activeCard?.logoEngraved ?? cardBranding.logoEngraved),
                      }
                    : null,
                  businessName: activeCard?.displayName || cardBranding.displayName,
                  clientName: activeParty.displayName,
                  clientNumber: cardNumber,
                  kindLabel: activeCard?.kindLabel || renderTpl.defaultSampleKind,
                  validUntil: activeCard?.validUntil || undefined,
                  returnAddress: cardBranding.returnAddress,
                  returnPhone: cardBranding.returnPhone,
                  qrSvg: generateCardQrSvg(qrTarget),
                  nfc: { fitted: Boolean(activeCard?.nfcFitted ?? true) },
                  locale: (isAr ? 'ar' : isEn ? 'en' : 'fr') as 'en' | 'fr' | 'ar',
                  baseLogoStyle: activeCard?.baseLogoStyle ?? cardBranding.baseLogoStyle,
                  baseTypography: activeCard?.baseTypography ?? cardBranding.baseTypography,
                  baseUppercase: activeCard?.baseUppercase ?? cardBranding.baseUppercase,
                },
                back: {
                  templateKey: renderTpl.key,
                  side: 'back' as const,
                  brandHex: activeCard?.brandHex || cardBranding.brandHex,
                  brandEffectiveHex: activeCard?.brandHex || cardBranding.brandHex,
                  logo: (activeCard?.logoUrl ?? cardBranding.logoUrl)
                    ? {
                        url: (activeCard?.logoUrl ?? cardBranding.logoUrl) as string,
                        hasTransparency: Boolean(
                          activeCard?.logoHasTransparency ?? cardBranding.logoHasTransparency
                        ),
                        engraved: Boolean(activeCard?.logoEngraved ?? cardBranding.logoEngraved),
                      }
                    : null,
                  businessName: activeCard?.displayName || cardBranding.displayName,
                  clientName: activeParty.displayName,
                  clientNumber: cardNumber,
                  kindLabel: activeCard?.kindLabel || renderTpl.defaultSampleKind,
                  validUntil: activeCard?.validUntil || undefined,
                  returnAddress: cardBranding.returnAddress,
                  returnPhone: cardBranding.returnPhone,
                  qrSvg: '',
                  barcodeSvg: generateCardBarcodeSvg(cardNumber),
                  nfc: { fitted: Boolean(activeCard?.nfcFitted ?? true) },
                  locale: (isAr ? 'ar' : isEn ? 'en' : 'fr') as 'en' | 'fr' | 'ar',
                  baseLogoStyle: activeCard?.baseLogoStyle ?? cardBranding.baseLogoStyle,
                  baseTypography: activeCard?.baseTypography ?? cardBranding.baseTypography,
                  baseUppercase: activeCard?.baseUppercase ?? cardBranding.baseUppercase,
                },
              }
            : null;
        return (
          <SendEmailSidePanel
            isOpen={isEmailPanelOpen}
            onClose={() => setIsEmailPanelOpen(false)}
            party={activeParty}
            recipientEmail={activeParty.email || email}
            recipientName={activeParty.displayName}
            businessId={activeParty.businessId}
            branchId={currentBranchId}
            cardToken={tokenFromUrl}
            cardCodeText={cardNumber}
            cardRenderInputs={renderInputs}
          />
        );
      })()}
    </div>
  );
};
