import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Calendar, Inbox, Plus, Star, Trash2, X } from 'lucide-react';
import { Button, Segmented, Toggle } from '@/atrium/core';
import { EmptyState } from '../../../atrium/components/EmptyState';
import { KineticEmptyStateMotion } from '../../ui/kinetic/KineticEmptyStateMotion';
import { LabelInput } from '../../ui/LabelInput';
import { LabelSelect } from '../../ui/LabelSelect';
import type { BusinessCategory, WebsiteLanguage } from '../../../types';
import { getCategoryBlueprint } from '../../../website/resources/categoryBlueprints';
import { getWebsiteStrings } from '../../../website/resources/i18n';

export type CrudTab =
  | 'plans'
  | 'featureCards'
  | 'steps'
  | 'stats'
  | 'priceRows'
  | 'scheduleSlots'
  | 'milestones'
  | 'testimonials'
  | 'faqs'
  | 'logoStrip'
  | 'galleryLabels'
  | 'blockedDays'
  | 'hours'
  | 'mapPins';

interface CustomSectionsCrudPanelProps {
  customSections: Record<string, unknown>;
  category: BusinessCategory;
  lang: WebsiteLanguage;
  onUpdateCustomSections: (next: Record<string, unknown>) => void;
  hours?: Record<string, { open: string; close: string; closed?: boolean }>;
  onUpdateHours?: (next: Record<string, { open: string; close: string; closed?: boolean }>) => void;
  activeTabOverride?: {
    tab: CrudTab;
    featureTargetKey?: 'featureCards' | 'featureCardsSecondary';
    seq: number;
  } | null;
}

interface PlanEntry {
  id?: string;
  title: string;
  price: number;
  yearlyPrice?: number;
  currency?: string;
  perks?: string[];
  highlighted?: boolean;
}

interface FeatureCardEntry {
  id?: string;
  title: string;
  desc: string;
  tag?: string;
}

interface ScheduleSlotEntry {
  day: string;
  time: string;
  activity: string;
  coach?: string;
}

interface MilestoneEntry {
  code?: string;
  title: string;
  desc: string;
}

interface TestimonialEntry {
  quote: string;
  author: string;
}

interface FaqEntry {
  q: string;
  a: string;
}

interface StepEntry {
  code?: string;
  title: string;
  desc: string;
}

interface StatEntry {
  num: number;
  suffix?: string;
  label: string;
}

interface PriceRowEntry {
  id?: string;
  title: string;
  meta?: string;
  priceNumber?: number;
  currency?: string;
}

interface MapPinEntry {
  id: string;
  label: string;
  subLabel?: string;
  address?: string;
  lat: number;
  lng: number;
  pinKind: 'branch' | 'property' | 'neighborhood' | 'hub' | 'relay' | 'emergency';
}

const HOURS_DAY_SPECS: Array<{
  primaryKey: string;
  altKey: string;
  fr: string;
  ar: string;
  en: string;
}> = [
  { primaryKey: 'sat', altKey: 'saturday', fr: 'Samedi', ar: 'السبت', en: 'Saturday' },
  { primaryKey: 'sun', altKey: 'sunday', fr: 'Dimanche', ar: 'الأحد', en: 'Sunday' },
  { primaryKey: 'mon', altKey: 'monday', fr: 'Lundi', ar: 'الإثنين', en: 'Monday' },
  { primaryKey: 'tue', altKey: 'tuesday', fr: 'Mardi', ar: 'الثلاثاء', en: 'Tuesday' },
  { primaryKey: 'wed', altKey: 'wednesday', fr: 'Mercredi', ar: 'الأربعاء', en: 'Wednesday' },
  { primaryKey: 'thu', altKey: 'thursday', fr: 'Jeudi', ar: 'الخميس', en: 'Thursday' },
  { primaryKey: 'fri', altKey: 'friday', fr: 'Vendredi', ar: 'الجمعة', en: 'Friday' },
];

function reorderList<T>(arr: T[], idx: number, delta: -1 | 1): T[] {
  const target = idx + delta;
  if (target < 0 || target >= arr.length) return arr;
  const copy = [...arr];
  const [picked] = copy.splice(idx, 1);
  copy.splice(target, 0, picked);
  return copy;
}

export const CustomSectionsCrudPanel: React.FC<CustomSectionsCrudPanelProps> = ({
  customSections,
  category,
  lang,
  onUpdateCustomSections,
  hours,
  onUpdateHours,
  activeTabOverride,
}) => {
  const s = getWebsiteStrings(lang);
  const L = (en: string, fr: string, ar: string) =>
    lang === 'ar' ? ar : lang === 'fr' ? fr : en;
  const renderListEmpty = (key: string, title: string, description: string) => (
    <div className="min-h-[330px] flex flex-col">
      <KineticEmptyStateMotion motionKey={`crud_empty_${key}`}>
        <EmptyState
          variant="island"
          tone="neutral"
          width={360}
          ghostRows={2}
          icon={<Inbox size={20} strokeWidth={1.8} aria-hidden="true" />}
          title={title}
          description={description}
        />
      </KineticEmptyStateMotion>
    </div>
  );
  const [showAllTabs, setShowAllTabs] = useState(false);

  const relevantTabIds = React.useMemo(() => {
    const bp = getCategoryBlueprint(category);
    const kinds = new Set(bp.defaultModules.filter((m) => m.enabled).map((m) => m.kind));
    const ids = new Set<CrudTab>(['hours']);
    if (kinds.has('plans')) ids.add('plans');
    if (kinds.has('feature_cards')) ids.add('featureCards');
    if (kinds.has('price_list')) ids.add('priceRows');
    if (kinds.has('steps')) ids.add('steps');
    if (kinds.has('stats')) ids.add('stats');
    if (kinds.has('schedule')) ids.add('scheduleSlots');
    if (kinds.has('milestones')) ids.add('milestones');
    if (kinds.has('testimonials')) ids.add('testimonials');
    if (kinds.has('faq')) ids.add('faqs');
    if (kinds.has('logo_strip')) ids.add('logoStrip');
    if (kinds.has('gallery')) ids.add('galleryLabels');
    if (
      kinds.has('availability_calendar') ||
      category === 'rental_booking' ||
      category === 'appointment_service'
    ) {
      ids.add('blockedDays');
    }
    if (kinds.has('visit') || category === 'logistics_delivery') {
      ids.add('mapPins');
    }
    return ids;
  }, [category]);

  const firstRelevantTab: CrudTab = React.useMemo(() => {
    const order: CrudTab[] = [
      'plans',
      'featureCards',
      'priceRows',
      'scheduleSlots',
      'steps',
      'milestones',
      'stats',
      'testimonials',
      'faqs',
      'logoStrip',
      'galleryLabels',
      'blockedDays',
      'mapPins',
      'hours',
    ];
    return order.find((id) => relevantTabIds.has(id)) || 'hours';
  }, [relevantTabIds]);

  const [activeTab, setActiveTab] = useState<CrudTab>(firstRelevantTab);
  const [featureTargetKey, setFeatureTargetKey] = useState<
    'featureCards' | 'featureCardsSecondary'
  >('featureCards');

  useEffect(() => {
    if (!showAllTabs && !relevantTabIds.has(activeTab) && !activeTabOverride) {
      setActiveTab(firstRelevantTab);
    }
  }, [category, relevantTabIds, firstRelevantTab, showAllTabs, activeTab, activeTabOverride]);

  useEffect(() => {
    if (!activeTabOverride) return;
    setActiveTab(activeTabOverride.tab);
    if (!relevantTabIds.has(activeTabOverride.tab)) {
      setShowAllTabs(true);
    }
    if (activeTabOverride.featureTargetKey) {
      setFeatureTargetKey(activeTabOverride.featureTargetKey);
    }
  }, [activeTabOverride, relevantTabIds]);

  // Local creation inputs
  const [newPlanTitle, setNewPlanTitle] = useState('');
  const [newPlanPrice, setNewPlanPrice] = useState('');
  const [newPlanYearly, setNewPlanYearly] = useState('');
  const [newPlanPerks, setNewPlanPerks] = useState('');

  const [newCardTitle, setNewCardTitle] = useState('');
  const [newCardDesc, setNewCardDesc] = useState('');
  const [newCardTag, setNewCardTag] = useState('');

  const [newStepCode, setNewStepCode] = useState('01');
  const [newStepTitle, setNewStepTitle] = useState('');
  const [newStepDesc, setNewStepDesc] = useState('');

  const [newStatNum, setNewStatNum] = useState('100');
  const [newStatSuffix, setNewStatSuffix] = useState('+');
  const [newStatLabel, setNewStatLabel] = useState('');

  const [newPriceTitle, setNewPriceTitle] = useState('');
  const [newPriceMeta, setNewPriceMeta] = useState('');
  const [newPriceAmount, setNewPriceAmount] = useState('');

  const [newSlotDay, setNewSlotDay] = useState('LUN');
  const [newSlotTime, setNewSlotTime] = useState('09:00');
  const [newSlotActivity, setNewSlotActivity] = useState('');
  const [newSlotCoach, setNewSlotCoach] = useState('');

  const [newMileCode, setNewMileCode] = useState('01');
  const [newMileTitle, setNewMileTitle] = useState('');
  const [newMileDesc, setNewMileDesc] = useState('');

  const [newTestiQuote, setNewTestiQuote] = useState('');
  const [newTestiAuthor, setNewTestiAuthor] = useState('');

  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');

  const [newLogoName, setNewLogoName] = useState('');
  const [newGalleryLabel, setNewGalleryLabel] = useState('');

  const [newPinLabel, setNewPinLabel] = useState('');
  const [newPinAddr, setNewPinAddr] = useState('');
  const [newPinLat, setNewPinLat] = useState('');
  const [newPinLng, setNewPinLng] = useState('');
  const [newPinKind, setNewPinKind] = useState<MapPinEntry['pinKind']>(
    category === 'real_estate'
      ? 'property'
      : category === 'logistics_delivery'
        ? 'relay'
        : category === 'medical_clinic'
          ? 'emergency'
          : 'branch'
  );

  const patchKey = (key: string, val: unknown) => {
    onUpdateCustomSections({
      ...customSections,
      [key]: val,
    });
  };

  const plans = (Array.isArray(customSections.plans)
    ? customSections.plans
    : []) as PlanEntry[];
  const featureCards = (Array.isArray(customSections[featureTargetKey])
    ? customSections[featureTargetKey]
    : []) as FeatureCardEntry[];
  const steps = (Array.isArray(customSections.steps)
    ? customSections.steps
    : []) as StepEntry[];
  const stats = (Array.isArray(customSections.stats)
    ? customSections.stats
    : []) as StatEntry[];
  const priceRows = (Array.isArray(customSections.priceRows)
    ? customSections.priceRows
    : []) as PriceRowEntry[];
  const scheduleSlots = (Array.isArray(customSections.scheduleSlots)
    ? customSections.scheduleSlots
    : []) as ScheduleSlotEntry[];
  const milestones = (Array.isArray(customSections.milestones)
    ? customSections.milestones
    : []) as MilestoneEntry[];
  const testimonials = (Array.isArray(customSections.testimonials)
    ? customSections.testimonials
    : []) as TestimonialEntry[];
  const faqs = (Array.isArray(customSections.faqs)
    ? customSections.faqs
    : []) as FaqEntry[];
  const logoStrip = (Array.isArray(customSections.logoStrip)
    ? customSections.logoStrip
    : []) as string[];
  const galleryLabels = (Array.isArray(customSections.galleryLabels)
    ? customSections.galleryLabels
    : []) as string[];
  const blockedDays = new Set<number>(
    Array.isArray(customSections.blockedDays)
      ? (customSections.blockedDays as number[])
      : []
  );
  const mapPins = (Array.isArray(customSections.mapPins)
    ? customSections.mapPins
    : []) as MapPinEntry[];

  const tabOptions: Array<{ id: CrudTab; label: string }> = [
    { id: 'plans', label: lang === 'ar' ? 'الخطط (4)' : lang === 'en' ? 'Plans (4)' : 'Formules (4)' },
    { id: 'featureCards', label: lang === 'ar' ? 'البطاقات والمناطق' : lang === 'en' ? 'Feature Cards' : 'Cartes & Zones' },
    { id: 'priceRows', label: lang === 'ar' ? 'جدول الأسعار' : lang === 'en' ? 'Rate Card' : 'Grille Tarifs' },
    { id: 'steps', label: lang === 'ar' ? 'الخطوات' : lang === 'en' ? 'Steps' : 'Étapes' },
    { id: 'stats', label: lang === 'ar' ? 'الأرقام' : lang === 'en' ? 'Stats' : 'Chiffres' },
    { id: 'scheduleSlots', label: lang === 'ar' ? 'الجدول' : lang === 'en' ? 'Schedule' : 'Planning' },
    { id: 'milestones', label: lang === 'ar' ? 'المراحل' : lang === 'en' ? 'Milestones' : 'Jalons' },
    { id: 'testimonials', label: lang === 'ar' ? 'الشهادات' : lang === 'en' ? 'Testimonials' : 'Témoignages' },
    { id: 'faqs', label: 'FAQ' },
    { id: 'logoStrip', label: lang === 'ar' ? 'الشركاء' : lang === 'en' ? 'Partners' : 'Partenaires' },
    { id: 'galleryLabels', label: lang === 'ar' ? 'بطاقات المعرض' : lang === 'en' ? 'Gallery Cards' : 'Galerie Texte' },
    { id: 'blockedDays', label: lang === 'ar' ? 'التوفر' : lang === 'en' ? 'Calendar' : 'Calendrier' },
    { id: 'hours', label: lang === 'ar' ? 'أوقات العمل' : lang === 'en' ? 'Hours' : 'Horaires' },
    { id: 'mapPins', label: lang === 'ar' ? 'نقاط الخريطة' : lang === 'en' ? 'Map Pins' : 'Points Carte' },
  ];

  const visibleTabs = showAllTabs
    ? tabOptions
    : tabOptions.filter((t) => relevantTabIds.has(t.id) || t.id === activeTab);

  return (
    <div
      data-sq="panel"
      data-sq-border="solid"
      className="rounded-[var(--r-panel,24px)] sq-elev-card p-[var(--card-pad,20px)] bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] text-[var(--ink)] space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="t-card font-semibold text-[var(--ink)]">
          {lang === 'ar'
            ? 'محتوى الأقسام المخصصة'
            : lang === 'en'
              ? 'Section Collections Content'
              : 'Contenu des sections modulaires'}
        </h3>
        {visibleTabs.length < tabOptions.length || showAllTabs ? (
          <button
            type="button"
            onClick={() => setShowAllTabs((prev) => !prev)}
            className="t-small font-semibold text-[var(--brand-text)] hover:underline cursor-pointer"
          >
            {showAllTabs
              ? lang === 'ar'
                ? 'أقسام الفئة فقط'
                : lang === 'en'
                  ? 'Category only'
                  : 'Catégorie seule'
              : lang === 'ar'
                ? `عرض الكل (${tabOptions.length})`
                : lang === 'en'
                  ? `All tabs (${tabOptions.length})`
                  : `Tout afficher (${tabOptions.length})`}
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {visibleTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-2.5 py-1.5 rounded-[8px] border t-small font-semibold transition-colors ${
 activeTab === tab.id
 ? 'border-[var(--pri)] bg-[var(--atr-hl)] text-[var(--ink)]'
 : 'border-[var(--atr-divider)] bg-[var(--chip)] text-[var(--muted)] hover:text-[var(--ink)]'
 }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Plans CRUD (max 4) */}
      {activeTab === 'plans' && (
        <div className="space-y-2.5 t-small">
          <div className="space-y-1.5">
            {plans.length === 0 &&
              renderListEmpty(
                'plans',
                L('No plans yet', 'Aucune formule ajoutée', 'لا توجد باقات بعد'),
                L('Add your first pricing plan below to display it on your site.', 'Ajoutez votre première formule ci-dessous.', 'أضف أول باقة أدناه لعرضها على موقعك.')
              )}
            {plans.map((p, idx) => (
              <div
                key={p.id || idx}
                className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">{p.title}</div>
                  <div className="t-small text-[var(--muted)] tabular-nums">
                    {p.price} {p.currency || 'DZD'} / {s.monthlyLabel} ·{' '}
                    {p.yearlyPrice ?? Math.round(p.price * 0.8)} / {s.yearlyLabel}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    tone={p.highlighted ? 'accent' : 'soft'}
                    size="sm"
                    shape="squircle"
                    iconOnly
                    aria-label="Highlight"
                    onClick={() =>
                      patchKey(
                        'plans',
                        plans.map((item, i) => ({
                          ...item,
                          highlighted: i === idx ? !item.highlighted : false,
                        }))
                      )
                    }
                  >
                    <Star size={16} strokeWidth={2} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    tone="soft"
                    size="sm"
                    shape="squircle"
                    iconOnly
                    disabled={idx === 0}
                    aria-label={s.studioMoveUp}
                    onClick={() => patchKey('plans', reorderList(plans, idx, -1))}
                  >
                    <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    tone="soft"
                    size="sm"
                    shape="squircle"
                    iconOnly
                    disabled={idx >= plans.length - 1}
                    aria-label={s.studioMoveDown}
                    onClick={() => patchKey('plans', reorderList(plans, idx, 1))}
                  >
                    <ArrowDown size={16} strokeWidth={2} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    tone="soft"
                    size="sm"
                    shape="squircle"
                    iconOnly
                    aria-label={s.studioRemoveAvatar}
                    onClick={() =>
                      patchKey(
                        'plans',
                        plans.filter((_, i) => i !== idx)
                      )
                    }
                    className="text-[var(--danger-fg)]"
                  >
                    <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {plans.length < 4 && (
            <div className="p-3 rounded-xl border border-[var(--atr-divider)] bg-[var(--chip)] space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <LabelInput
                  label="Plan title"
                  value={newPlanTitle}
                  onChange={setNewPlanTitle}
                  height={36}
                />
                <LabelInput
                  label={s.monthlyLabel}
                  type="number"
                  value={newPlanPrice}
                  onChange={setNewPlanPrice}
                  height={36}
                />
                <LabelInput
                  label={s.yearlyLabel}
                  type="number"
                  value={newPlanYearly}
                  onChange={setNewPlanYearly}
                  height={36}
                />
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[180px]">
                  <LabelInput
                    label="Perks (comma-separated)"
                    value={newPlanPerks}
                    onChange={setNewPlanPerks}
                    height={36}
                  />
                </div>
                <Button
                  type="button"
                  tone="accent"
                  size="sm"
                  leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
                  onClick={() => {
                    if (!newPlanTitle.trim()) return;
                    const priceNum = Number(newPlanPrice) || 0;
                    const yearlyNum = Number(newPlanYearly) || Math.round(priceNum * 0.8);
                    const next: PlanEntry[] = [
                      ...plans,
                      {
                        id: `plan-${Date.now()}`,
                        title: newPlanTitle.trim(),
                        price: priceNum,
                        yearlyPrice: yearlyNum,
                        currency: undefined,
                        perks: newPlanPerks
                          .split(',')
                          .map((x) => x.trim())
                          .filter(Boolean),
                      },
                    ].slice(0, 4);
                    patchKey('plans', next);
                    setNewPlanTitle('');
                    setNewPlanPerks('');
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Feature Cards Primary / Secondary CRUD */}
      {activeTab === 'featureCards' && (
        <div className="space-y-2.5 t-small">
          <Segmented
            aria-label="Feature cards target"
            size="sm"
            value={featureTargetKey}
            onValueChange={(v) =>
              setFeatureTargetKey(v as 'featureCards' | 'featureCardsSecondary')
            }
            options={[
              { value: 'featureCards', label: 'Primary Cards' },
              { value: 'featureCardsSecondary', label: 'Secondary / Zones' },
            ]}
          />

          <div className="space-y-1.5">
            {featureCards.length === 0 &&
              renderListEmpty(
                'featureCards',
                L('No cards yet', 'Aucune carte ajoutée', 'لا توجد بطاقات بعد'),
                L('Add your first card below to populate this section.', 'Ajoutez votre première carte ci-dessous.', 'أضف أول بطاقة أدناه.')
              )}
            {featureCards.map((c, idx) => (
              <div
                key={c.id || idx}
                className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">
                    {c.title} {c.tag ? `· [${c.tag}]` : ''}
                  </div>
                  <div className="t-small text-[var(--muted)] truncate">{c.desc}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    tone="soft"
                    size="sm"
                    shape="squircle"
                    iconOnly
                    disabled={idx === 0}
                    aria-label={s.studioMoveUp}
                    onClick={() =>
                      patchKey(featureTargetKey, reorderList(featureCards, idx, -1))
                    }
                  >
                    <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    tone="soft"
                    size="sm"
                    shape="squircle"
                    iconOnly
                    disabled={idx >= featureCards.length - 1}
                    aria-label={s.studioMoveDown}
                    onClick={() =>
                      patchKey(featureTargetKey, reorderList(featureCards, idx, 1))
                    }
                  >
                    <ArrowDown size={16} strokeWidth={2} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    tone="soft"
                    size="sm"
                    shape="squircle"
                    iconOnly
                    aria-label={s.studioRemoveAvatar}
                    onClick={() =>
                      patchKey(
                        featureTargetKey,
                        featureCards.filter((_, i) => i !== idx)
                      )
                    }
                    className="text-[var(--danger-fg)]"
                  >
                    <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="p-3 rounded-xl border border-[var(--atr-divider)] bg-[var(--chip)] space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <LabelInput
                label="Card title"
                value={newCardTitle}
                onChange={setNewCardTitle}
                height={36}
              />
              <LabelInput
                label="Badge / Tag"
                value={newCardTag}
                onChange={setNewCardTag}
                height={36}
              />
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[180px]">
                <LabelInput
                  label="Description"
                  value={newCardDesc}
                  onChange={setNewCardDesc}
                  height={36}
                />
              </div>
              <Button
                type="button"
                tone="accent"
                size="sm"
                leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
                onClick={() => {
                  if (!newCardTitle.trim()) return;
                  patchKey(featureTargetKey, [
                    ...featureCards,
                    {
                      id: `fc-${Date.now()}`,
                      title: newCardTitle.trim(),
                      desc: newCardDesc.trim(),
                      tag: newCardTag.trim() || undefined,
                    },
                  ]);
                  setNewCardTitle('');
                  setNewCardDesc('');
                  setNewCardTag('');
                }}
              >
                Add
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Slots CRUD */}
      {activeTab === 'scheduleSlots' && (
        <div className="space-y-2 t-small">
          {scheduleSlots.length === 0 &&
            renderListEmpty(
              'scheduleSlots',
              L('No schedule slots yet', 'Aucun créneau ajouté', 'لا توجد حصص بعد'),
              L('Add your first weekly slot below.', 'Ajoutez votre premier créneau ci-dessous.', 'أضف أول حصة أدناه.')
            )}
          {scheduleSlots.map((sl, idx) => (
            <div
              key={`${sl.day}-${idx}`}
              className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
            >
              <span className="truncate font-medium">
                {sl.day} · {sl.time} — {sl.activity} {sl.coach ? `(${sl.coach})` : ''}
              </span>
              <Button
                type="button"
                tone="soft"
                size="sm"
                shape="squircle"
                iconOnly
                aria-label={s.studioRemoveAvatar}
                onClick={() =>
                  patchKey(
                    'scheduleSlots',
                    scheduleSlots.filter((_, i) => i !== idx)
                  )
                }
                className="text-[var(--danger-fg)] shrink-0"
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </Button>
            </div>
          ))}
          <div className="p-3 rounded-xl border border-[var(--atr-divider)] bg-[var(--chip)] space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <LabelInput
                label="Day (LUN)"
                value={newSlotDay}
                onChange={setNewSlotDay}
                height={36}
              />
              <LabelInput
                label="Time (09:00)"
                value={newSlotTime}
                onChange={setNewSlotTime}
                height={36}
              />
              <LabelInput
                label="Coach"
                value={newSlotCoach}
                onChange={setNewSlotCoach}
                height={36}
              />
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[160px]">
                <LabelInput
                  label="Activity"
                  value={newSlotActivity}
                  onChange={setNewSlotActivity}
                  height={36}
                />
              </div>
              <Button
                type="button"
                tone="accent"
                size="sm"
                leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
                onClick={() => {
                  if (!newSlotActivity.trim()) return;
                  patchKey('scheduleSlots', [
                    ...scheduleSlots,
                    {
                      day: newSlotDay.trim() || 'LUN',
                      time: newSlotTime.trim() || '09:00',
                      activity: newSlotActivity.trim(),
                      coach: newSlotCoach.trim() || undefined,
                    },
                  ]);
                  setNewSlotActivity('');
                  setNewSlotCoach('');
                }}
              >
                Add
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Milestones CRUD */}
      {activeTab === 'milestones' && (
        <div className="space-y-2 t-small">
          {milestones.length === 0 &&
            renderListEmpty(
              'milestones',
              L('No milestones yet', 'Aucun jalon ajouté', 'لا توجد مراحل بعد'),
              L('Add your first milestone below.', 'Ajoutez votre premier jalon ci-dessous.', 'أضف أول مرحلة أدناه.')
            )}
          {milestones.map((m, idx) => (
            <div
              key={`${m.title}-${idx}`}
              className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
            >
              <span className="truncate font-medium">
                [{m.code || idx + 1}] {m.title} — {m.desc}
              </span>
              <Button
                type="button"
                tone="soft"
                size="sm"
                shape="squircle"
                iconOnly
                aria-label={s.studioRemoveAvatar}
                onClick={() =>
                  patchKey(
                    'milestones',
                    milestones.filter((_, i) => i !== idx)
                  )
                }
                className="text-[var(--danger-fg)] shrink-0"
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </Button>
            </div>
          ))}
          <div className="p-3 rounded-xl border border-[var(--atr-divider)] bg-[var(--chip)] space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <LabelInput
                label="Code (01)"
                value={newMileCode}
                onChange={setNewMileCode}
                height={36}
              />
              <LabelInput
                label="Title"
                value={newMileTitle}
                onChange={setNewMileTitle}
                height={36}
              />
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[160px]">
                <LabelInput
                  label="Description"
                  value={newMileDesc}
                  onChange={setNewMileDesc}
                  height={36}
                />
              </div>
              <Button
                type="button"
                tone="accent"
                size="sm"
                leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
                onClick={() => {
                  if (!newMileTitle.trim()) return;
                  patchKey('milestones', [
                    ...milestones,
                    {
                      code:
                        newMileCode.trim() ||
                        String(milestones.length + 1).padStart(2, '0'),
                      title: newMileTitle.trim(),
                      desc: newMileDesc.trim(),
                    },
                  ]);
                  setNewMileTitle('');
                  setNewMileDesc('');
                }}
              >
                Add
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Testimonials CRUD */}
      {activeTab === 'testimonials' && (
        <div className="space-y-2 t-small">
          {testimonials.length === 0 &&
            renderListEmpty(
              'testimonials',
              L('No testimonials yet', 'Aucun avis client', 'لا توجد آراء بعد'),
              L('Add your first customer quote below.', 'Ajoutez votre premier témoignage ci-dessous.', 'أضف أول رأي عميل أدناه.')
            )}
          {testimonials.map((t, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
            >
              <span className="truncate">
                “{t.quote}” — <strong>{t.author}</strong>
              </span>
              <Button
                type="button"
                tone="soft"
                size="sm"
                shape="squircle"
                iconOnly
                aria-label={s.studioRemoveAvatar}
                onClick={() =>
                  patchKey(
                    'testimonials',
                    testimonials.filter((_, i) => i !== idx)
                  )
                }
                className="text-[var(--danger-fg)] shrink-0"
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </Button>
            </div>
          ))}
          <div className="p-3 rounded-xl border border-[var(--atr-divider)] bg-[var(--chip)] flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[160px]">
              <LabelInput
                label="Client quote"
                value={newTestiQuote}
                onChange={setNewTestiQuote}
                height={36}
              />
            </div>
            <div className="w-36">
              <LabelInput
                label="Author"
                value={newTestiAuthor}
                onChange={setNewTestiAuthor}
                height={36}
              />
            </div>
            <Button
              type="button"
              tone="accent"
              size="sm"
              leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
              onClick={() => {
                if (!newTestiQuote.trim()) return;
                patchKey('testimonials', [
                  ...testimonials,
                  {
                    quote: newTestiQuote.trim(),
                    author: newTestiAuthor.trim() || 'Client',
                  },
                ]);
                setNewTestiQuote('');
                setNewTestiAuthor('');
              }}
            >
              Add
            </Button>
          </div>
        </div>
      )}

      {/* FAQs CRUD */}
      {activeTab === 'faqs' && (
        <div className="space-y-2 t-small">
          {faqs.length === 0 &&
            renderListEmpty(
              'faqs',
              L('No FAQ entries yet', 'Aucune question ajoutée', 'لا توجد أسئلة بعد'),
              L('Add your first question & answer below.', 'Ajoutez votre première question ci-dessous.', 'أضف أول سؤال وجواب أدناه.')
            )}
          {faqs.map((f, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
            >
              <span className="truncate font-medium">
                Q: {f.q} — A: {f.a}
              </span>
              <Button
                type="button"
                tone="soft"
                size="sm"
                shape="squircle"
                iconOnly
                aria-label={s.studioRemoveAvatar}
                onClick={() =>
                  patchKey(
                    'faqs',
                    faqs.filter((_, i) => i !== idx)
                  )
                }
                className="text-[var(--danger-fg)] shrink-0"
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </Button>
            </div>
          ))}
          <div className="p-3 rounded-xl border border-[var(--atr-divider)] bg-[var(--chip)] flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[140px]">
              <LabelInput
                label="Question"
                value={newFaqQ}
                onChange={setNewFaqQ}
                height={36}
              />
            </div>
            <div className="flex-1 min-w-[140px]">
              <LabelInput
                label="Answer"
                value={newFaqA}
                onChange={setNewFaqA}
                height={36}
              />
            </div>
            <Button
              type="button"
              tone="accent"
              size="sm"
              leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
              onClick={() => {
                if (!newFaqQ.trim() || !newFaqA.trim()) return;
                patchKey('faqs', [...faqs, { q: newFaqQ.trim(), a: newFaqA.trim() }]);
                setNewFaqQ('');
                setNewFaqA('');
              }}
            >
              Add
            </Button>
          </div>
        </div>
      )}

      {/* Logo Strip CRUD */}
      {activeTab === 'logoStrip' && (
        <div className="space-y-2 t-small">
          <div className="flex flex-wrap gap-1.5">
            {logoStrip.length === 0 &&
              renderListEmpty(
                'logoStrip',
                L('No partner logos yet', 'Aucun partenaire ajouté', 'لا توجد شعارات بعد'),
                L('Add your first partner or client name below.', 'Ajoutez votre premier partenaire ci-dessous.', 'أضف أول شريك أدناه.')
              )}
            {logoStrip.map((lbl, idx) => (
              <span
                key={`${lbl}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)] font-medium"
              >
                <span>{lbl}</span>
                <button
                  type="button"
                  onClick={() =>
                    patchKey(
                      'logoStrip',
                      logoStrip.filter((_, i) => i !== idx)
                    )
                  }
                  aria-label={s.studioRemoveAvatar}
                  className="text-[var(--danger-fg)] hover:opacity-80"
                >
                  <X size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[180px]">
              <LabelInput
                label="Partner / Brand label"
                value={newLogoName}
                onChange={setNewLogoName}
                height={36}
              />
            </div>
            <Button
              type="button"
              tone="accent"
              size="sm"
              leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
              onClick={() => {
                if (!newLogoName.trim()) return;
                patchKey('logoStrip', [...logoStrip, newLogoName.trim()]);
                setNewLogoName('');
              }}
            >
              Add
            </Button>
          </div>
        </div>
      )}

      {/* Blocked Calendar Days Toggle Grid */}
      {activeTab === 'blockedDays' && (
        <div className="space-y-2 t-small">
          <div className="flex items-center gap-1.5 text-[var(--muted)]">
            <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>Click days to block/unblock availability</span>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => {
              const isBlocked = blockedDays.has(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => {
                    const next = new Set(blockedDays);
                    if (isBlocked) next.delete(day);
                    else next.add(day);
                    patchKey(
                      'blockedDays',
                      Array.from(next).sort((a, b) => a - b)
                    );
                  }}
                  className={`h-8 rounded-[8px] font-bold border t-small tabular-nums transition-colors ${
                          isBlocked
                            ? 'bg-[var(--danger-bg)] border-[var(--danger-bdr)] text-[var(--danger-fg)] line-through'
                            : 'bg-[var(--ok-bg)] border-[color-mix(in_srgb,var(--ok-fg)_25%,transparent)] text-[var(--ok-fg)]'
 }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Steps CRUD */}
      {activeTab === 'steps' && (
        <div className="space-y-2 t-small">
          {steps.length === 0 &&
            renderListEmpty(
              'steps',
              L('No steps yet', 'Aucune étape ajoutée', 'لا توجد خطوات بعد'),
              L('Add your first process step below.', 'Ajoutez votre première étape ci-dessous.', 'أضف أول خطوة أدناه.')
            )}
          {steps.map((st, idx) => (
            <div
              key={`${st.title}-${idx}`}
              className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
            >
              <span className="truncate font-medium">
                [{st.code || String(idx + 1).padStart(2, '0')}] {st.title} — {st.desc}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  tone="soft"
                  size="sm"
                  shape="squircle"
                  iconOnly
                  disabled={idx === 0}
                  aria-label={s.studioMoveUp}
                  onClick={() => patchKey('steps', reorderList(steps, idx, -1))}
                >
                  <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  tone="soft"
                  size="sm"
                  shape="squircle"
                  iconOnly
                  disabled={idx >= steps.length - 1}
                  aria-label={s.studioMoveDown}
                  onClick={() => patchKey('steps', reorderList(steps, idx, 1))}
                >
                  <ArrowDown size={16} strokeWidth={2} aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  tone="soft"
                  size="sm"
                  shape="squircle"
                  iconOnly
                  aria-label={s.studioRemoveAvatar}
                  onClick={() =>
                    patchKey(
                      'steps',
                      steps.filter((_, i) => i !== idx)
                    )
                  }
                  className="text-[var(--danger-fg)]"
                >
                  <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
          <div className="p-3 rounded-xl border border-[var(--atr-divider)] bg-[var(--chip)] space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <LabelInput
                label="Code (01)"
                value={newStepCode}
                onChange={setNewStepCode}
                height={36}
              />
              <LabelInput
                label="Step title"
                value={newStepTitle}
                onChange={setNewStepTitle}
                height={36}
              />
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[160px]">
                <LabelInput
                  label="Description"
                  value={newStepDesc}
                  onChange={setNewStepDesc}
                  height={36}
                />
              </div>
              <Button
                type="button"
                tone="accent"
                size="sm"
                leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
                onClick={() => {
                  if (!newStepTitle.trim()) return;
                  patchKey('steps', [
                    ...steps,
                    {
                      code:
                        newStepCode.trim() ||
                        String(steps.length + 1).padStart(2, '0'),
                      title: newStepTitle.trim(),
                      desc: newStepDesc.trim(),
                    },
                  ]);
                  setNewStepCode(String(steps.length + 2).padStart(2, '0'));
                  setNewStepTitle('');
                  setNewStepDesc('');
                }}
              >
                Add
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Stats Band CRUD (max 4) */}
      {activeTab === 'stats' && (
        <div className="space-y-2 t-small">
          {stats.length === 0 &&
            renderListEmpty(
              'stats',
              L('No key metrics yet', 'Aucun chiffre clé', 'لا توجد إحصائيات بعد'),
              L('Add your first stat below (up to 4).', 'Ajoutez votre premier indicateur ci-dessous.', 'أضف أول رقم أدناه.')
            )}
          {stats.map((st, idx) => (
            <div
              key={`${st.label}-${idx}`}
              className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
            >
              <span className="truncate font-semibold tabular-nums">
                {st.num}
                {st.suffix || ''} — {st.label}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  tone="soft"
                  size="sm"
                  shape="squircle"
                  iconOnly
                  disabled={idx === 0}
                  aria-label={s.studioMoveUp}
                  onClick={() => patchKey('stats', reorderList(stats, idx, -1))}
                >
                  <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  tone="soft"
                  size="sm"
                  shape="squircle"
                  iconOnly
                  disabled={idx >= stats.length - 1}
                  aria-label={s.studioMoveDown}
                  onClick={() => patchKey('stats', reorderList(stats, idx, 1))}
                >
                  <ArrowDown size={16} strokeWidth={2} aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  tone="soft"
                  size="sm"
                  shape="squircle"
                  iconOnly
                  aria-label={s.studioRemoveAvatar}
                  onClick={() =>
                    patchKey(
                      'stats',
                      stats.filter((_, i) => i !== idx)
                    )
                  }
                  className="text-[var(--danger-fg)]"
                >
                  <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
          {stats.length < 4 && (
            <div className="p-3 rounded-xl border border-[var(--atr-divider)] bg-[var(--chip)] flex flex-wrap items-end gap-2">
              <div className="w-24">
                <LabelInput
                  label="Number"
                  type="number"
                  value={newStatNum}
                  onChange={setNewStatNum}
                  height={36}
                />
              </div>
              <div className="w-20">
                <LabelInput
                  label="Suffix (+, %)"
                  value={newStatSuffix}
                  onChange={setNewStatSuffix}
                  height={36}
                />
              </div>
              <div className="flex-1 min-w-[140px]">
                <LabelInput
                  label="Metric label"
                  value={newStatLabel}
                  onChange={setNewStatLabel}
                  height={36}
                />
              </div>
              <Button
                type="button"
                tone="accent"
                size="sm"
                leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
                onClick={() => {
                  const num = Number(newStatNum);
                  if (!newStatLabel.trim() || !Number.isFinite(num)) return;
                  patchKey(
                    'stats',
                    [
                      ...stats,
                      {
                        num,
                        suffix: newStatSuffix.trim() || undefined,
                        label: newStatLabel.trim(),
                      },
                    ].slice(0, 4)
                  );
                  setNewStatLabel('');
                }}
              >
                Add
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Price List / Rate Card CRUD */}
      {activeTab === 'priceRows' && (
        <div className="space-y-2 t-small">
          {priceRows.length === 0 &&
            renderListEmpty(
              'priceRows',
              L('No price rows yet', 'Aucun tarif ajouté', 'لا توجد أسعار بعد'),
              L('Add your first service rate below.', 'Ajoutez votre premier tarif ci-dessous.', 'أضف أول سعر أدناه.')
            )}
          {priceRows.map((row, idx) => (
            <div
              key={row.id || `${row.title}-${idx}`}
              className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
            >
              <div className="min-w-0">
                <div className="font-semibold truncate">{row.title}</div>
                <div className="t-small text-[var(--muted)] tabular-nums truncate">
                  {row.priceNumber || 0} {row.currency || 'DZD'}
                  {row.meta ? ` · ${row.meta}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  tone="soft"
                  size="sm"
                  shape="squircle"
                  iconOnly
                  disabled={idx === 0}
                  aria-label={s.studioMoveUp}
                  onClick={() =>
                    patchKey('priceRows', reorderList(priceRows, idx, -1))
                  }
                >
                  <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  tone="soft"
                  size="sm"
                  shape="squircle"
                  iconOnly
                  disabled={idx >= priceRows.length - 1}
                  aria-label={s.studioMoveDown}
                  onClick={() =>
                    patchKey('priceRows', reorderList(priceRows, idx, 1))
                  }
                >
                  <ArrowDown size={16} strokeWidth={2} aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  tone="soft"
                  size="sm"
                  shape="squircle"
                  iconOnly
                  aria-label={s.studioRemoveAvatar}
                  onClick={() =>
                    patchKey(
                      'priceRows',
                      priceRows.filter((_, i) => i !== idx)
                    )
                  }
                  className="text-[var(--danger-fg)]"
                >
                  <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
          <div className="p-3 rounded-xl border border-[var(--atr-divider)] bg-[var(--chip)] space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <LabelInput
                label="Item / Service name"
                value={newPriceTitle}
                onChange={setNewPriceTitle}
                height={36}
              />
              <LabelInput
                label="Price (DZD)"
                type="number"
                value={newPriceAmount}
                onChange={setNewPriceAmount}
                height={36}
              />
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[160px]">
                <LabelInput
                  label="Subtitle / Details (optional)"
                  value={newPriceMeta}
                  onChange={setNewPriceMeta}
                  height={36}
                />
              </div>
              <Button
                type="button"
                tone="accent"
                size="sm"
                leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
                onClick={() => {
                  if (!newPriceTitle.trim()) return;
                  patchKey('priceRows', [
                    ...priceRows,
                    {
                      id: `pr-${Date.now()}`,
                      title: newPriceTitle.trim(),
                      meta: newPriceMeta.trim() || undefined,
                      priceNumber: Math.max(0, Number(newPriceAmount) || 0),
                      currency: 'DZD',
                    },
                  ]);
                  setNewPriceTitle('');
                  setNewPriceMeta('');
                }}
              >
                Add
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Gallery Text Captions CRUD */}
      {activeTab === 'galleryLabels' && (
        <div className="space-y-2 t-small">
          <div className="flex flex-wrap gap-1.5">
            {galleryLabels.length === 0 &&
              renderListEmpty(
                'galleryLabels',
                L('No captions yet', 'Aucune légende ajoutée', 'لا توجد عناوين بعد'),
                L('Add your first gallery caption below.', 'Ajoutez votre première légende ci-dessous.', 'أضف أول عنوان أدناه.')
              )}
            {galleryLabels.map((lbl, idx) => (
              <span
                key={`${lbl}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)] font-medium"
              >
                <span>{lbl}</span>
                <button
                  type="button"
                  onClick={() =>
                    patchKey(
                      'galleryLabels',
                      galleryLabels.filter((_, i) => i !== idx)
                    )
                  }
                  aria-label={s.studioRemoveAvatar}
                  className="text-[var(--danger-fg)] hover:opacity-80"
                >
                  <X size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[180px]">
              <LabelInput
                label="Gallery card caption (for motif tiles)"
                value={newGalleryLabel}
                onChange={setNewGalleryLabel}
                height={36}
              />
            </div>
            <Button
              type="button"
              tone="accent"
              size="sm"
              leading={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
              onClick={() => {
                if (!newGalleryLabel.trim()) return;
                patchKey('galleryLabels', [...galleryLabels, newGalleryLabel.trim()]);
                setNewGalleryLabel('');
              }}
            >
              Add
            </Button>
          </div>
        </div>
      )}

      {/* Opening Hours Weekly Editor */}
      {activeTab === 'hours' && (
        <div className="space-y-2 t-small">
          {HOURS_DAY_SPECS.map((spec) => {
            const currentHours = hours || {};
            const activeKey = currentHours[spec.primaryKey]
              ? spec.primaryKey
              : currentHours[spec.altKey]
                ? spec.altKey
                : spec.primaryKey;
            const slot = currentHours[activeKey] || {
              open: '09:00',
              close: '18:00',
              closed: false,
            };
            const updateDay = (patch: Partial<{ open: string; close: string; closed?: boolean }>) => {
              if (!onUpdateHours) return;
              onUpdateHours({
                ...currentHours,
                [activeKey]: {
                  open: slot.open || '09:00',
                  close: slot.close || '18:00',
                  closed: slot.closed,
                  ...patch,
                },
              });
            };
            const dayLabel = lang === 'ar' ? spec.ar : lang === 'en' ? spec.en : spec.fr;
            return (
              <div
                key={spec.primaryKey}
                className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
              >
                <div className="flex items-center gap-2 min-w-[110px]">
                  <Toggle
                    size="sm"
                    checked={!slot.closed}
                    onCheckedChange={(openNow) => updateDay({ closed: !openNow })}
                    aria-label={dayLabel}
                  />
                  <span className="font-semibold">{dayLabel}</span>
                </div>
                {slot.closed ? (
                  <span className="t-small font-semibold text-[var(--danger-fg)]">
                    {s.closedDay}
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      value={slot.open || '09:00'}
                      onChange={(e) => updateDay({ open: e.target.value })}
                      className="h-8 px-2 rounded-[8px] border border-[var(--atr-divider)] bg-[var(--card)] text-[var(--ink)] t-small tabular-nums"
                    />
                    <span className="opacity-60">–</span>
                    <input
                      type="time"
                      value={slot.close || '18:00'}
                      onChange={(e) => updateDay({ close: e.target.value })}
                      className="h-8 px-2 rounded-[8px] border border-[var(--atr-divider)] bg-[var(--card)] text-[var(--ink)] t-small tabular-nums"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Vertical Map Pins CRUD (Properties, Neighborhoods, Hubs, Relay Zones, Emergency) */}
      {activeTab === 'mapPins' && (
        <div className="space-y-2 t-small">
          {mapPins.length === 0 &&
            renderListEmpty(
              'mapPins',
              L('No locations pinned yet', 'Aucun lieu épinglé', 'لا توجد مواقع بعد'),
              L('Add your first map pin or branch below.', 'Ajoutez votre premier emplacement ci-dessous.', 'أضف أول موقع أدناه.')
            )}
          {mapPins.map((pin, idx) => (
            <div
              key={pin.id || idx}
              className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] border border-[var(--atr-divider)] bg-[var(--panel)] text-[var(--ink)]"
            >
              <div className="min-w-0">
                <div className="font-semibold truncate">
                  [{pin.pinKind}] {pin.label}
                </div>
                <div className="t-small tabular-nums text-[var(--muted)]">
                  {pin.lat.toFixed(4)}, {pin.lng.toFixed(4)}{' '}
                  {pin.address ? `· ${pin.address}` : ''}
                </div>
              </div>
              <Button
                type="button"
                tone="soft"
                size="sm"
                shape="squircle"
                iconOnly
                aria-label={s.studioRemoveAvatar}
                onClick={() =>
                  patchKey(
                    'mapPins',
                    mapPins.filter((_, i) => i !== idx)
                  )
                }
                className="text-[var(--danger-fg)] shrink-0"
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </Button>
            </div>
          ))}
          <div className="p-3 rounded-xl border border-[var(--atr-divider)] bg-[var(--chip)] space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <LabelSelect
                label="Pin Kind"
                value={newPinKind}
                onChange={(val) => setNewPinKind(val as MapPinEntry['pinKind'])}
                height={36}
                options={[
                  { value: 'property', label: 'Property' },
                  { value: 'neighborhood', label: 'Neighborhood' },
                  { value: 'hub', label: 'Hub' },
                  { value: 'relay', label: 'Relay Zone' },
                  { value: 'emergency', label: 'Emergency' },
                  { value: 'branch', label: 'Branch' },
                ]}
              />
              <LabelInput
                label="Pin label"
                value={newPinLabel}
                onChange={setNewPinLabel}
                height={36}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
              <LabelInput
                label="Address / Details"
                value={newPinAddr}
                onChange={setNewPinAddr}
                height={36}
              />
              <LabelInput
                label="Lat"
                type="number"
                step="0.0001"
                value={newPinLat}
                onChange={setNewPinLat}
                height={36}
              />
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <LabelInput
                    label="Lng"
                    type="number"
                    step="0.0001"
                    value={newPinLng}
                    onChange={setNewPinLng}
                    height={36}
                  />
                </div>
                <Button
                  type="button"
                  tone="accent"
                  size="sm"
                  iconOnly
                  shape="squircle"
                  aria-label="Add pin"
                  onClick={() => {
                    const lat = Number(newPinLat);
                    const lng = Number(newPinLng);
                    if (
                      !newPinLabel.trim() ||
                      !Number.isFinite(lat) ||
                      !Number.isFinite(lng)
                    ) {
                      return;
                    }
                    patchKey('mapPins', [
                      ...mapPins,
                      {
                        id: `pin-${Date.now()}`,
                        label: newPinLabel.trim(),
                        address: newPinAddr.trim() || undefined,
                        lat,
                        lng,
                        pinKind: newPinKind,
                      },
                    ]);
                    setNewPinLabel('');
                    setNewPinAddr('');
                  }}
                >
                  <Plus size={16} strokeWidth={2} aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
