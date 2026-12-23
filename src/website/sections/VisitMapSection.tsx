import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { MapPin, Navigation, Phone } from 'lucide-react';
import type { SiteModuleConfig } from '../../types';
import {
  buildGoogleMapsDirectionsUrl,
  type MapPinKind,
  type MapPinMarker,
} from '../maps/mapUtils';
import { getWebsiteStrings } from '../resources/i18n';
import { getFormConsentStrings } from '../../config/legalPolicies';
import { SectionShell } from './SectionShell';
import type { SiteRenderContext } from './types';

const LazyLocationGoogleMap = React.lazy(() =>
  import('../maps/LocationGoogleMap').then((m) => ({
    default: m.LocationGoogleMap,
  }))
);

interface VisitMapSectionProps {
  ctx: SiteRenderContext;
  module: SiteModuleConfig;
}

export const VisitMapSection: React.FC<VisitMapSectionProps> = ({
  ctx,
  module,
}) => {
  const s = getWebsiteStrings(ctx.lang);
  const cs = getFormConsentStrings(ctx.lang);
  const locations = ctx.locations;
  const [isClient, setIsClient] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [pinFilter, setPinFilter] = useState<MapPinKind | 'all'>('all');

  useEffect(() => {
    setIsClient(true);
  }, []);

  const extraPins = useMemo<MapPinMarker[]>(() => {
    const raw = ctx.customSections.mapPins;
    if (!Array.isArray(raw)) return [];
    const out: MapPinMarker[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const lat = Number(r.lat);
      const lng = Number(r.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      out.push({
        id: String(r.id || `pin-${out.length}`),
        label: String(r.label || r.name || s.addressLabel),
        subLabel: r.subLabel ? String(r.subLabel) : undefined,
        address: r.address ? String(r.address) : undefined,
        lat,
        lng,
        placeId: r.placeId ? String(r.placeId) : undefined,
        pinKind: (r.pinKind as MapPinKind) || undefined,
      });
    }
    return out;
  }, [ctx.customSections.mapPins, s.addressLabel]);

  const allPins = useMemo<MapPinMarker[]>(() => {
    const list: MapPinMarker[] = locations.map((loc) => ({
      id: loc.id,
      label: loc.name || loc.labelFr || loc.addressFr || s.addressLabel,
      subLabel:
        module.variant === 'clinic_emergency' && !loc.pinKind
          ? s.hoursTitle
          : loc.pinKind?.toUpperCase(),
      address: loc.formattedAddress || loc.address || loc.addressFr,
      lat: loc.lat,
      lng: loc.lng,
      placeId: loc.placeId,
      pinKind:
        loc.pinKind ||
        (module.variant === 'clinic_emergency' && loc.isPrimary === false
          ? 'emergency'
          : ctx.category === 'logistics_delivery'
            ? 'hub'
            : 'branch'),
    }));
    const seen = new Set(list.map((p) => p.id));
    for (const p of extraPins) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        list.push(p);
      }
    }
    return list;
  }, [locations, extraPins, module.variant, ctx.category, s.addressLabel, s.hoursTitle]);

  const availablePinKinds = useMemo(
    () => Array.from(new Set(allPins.map((p) => p.pinKind || 'branch'))),
    [allPins]
  );

  const visiblePins = useMemo(
    () =>
      pinFilter === 'all'
        ? allPins
        : allPins.filter((p) => (p.pinKind || 'branch') === pinFilter),
    [allPins, pinFilter]
  );

  const [selectedLocId, setSelectedLocId] = useState<string>(
    allPins[0]?.id || locations[0]?.id || ''
  );

  const activePin = useMemo(
    () =>
      visiblePins.find((p) => p.id === selectedLocId) ||
      visiblePins[0] ||
      allPins[0],
    [visiblePins, allPins, selectedLocId]
  );

  const activeLoc = useMemo(
    () =>
      locations.find((l) => l.id === activePin?.id) ||
      locations[0] ||
      undefined,
    [locations, activePin?.id]
  );

  const customHours = Array.isArray(ctx.customSections.hoursLines)
    ? (ctx.customSections.hoursLines as Array<{ day: string; value: string }>)
    : [];

  const daySpecs: Array<{
    keys: string[];
    fr: string;
    ar: string;
    en: string;
  }> = [
    { keys: ['saturday', 'sat'], fr: 'SAM', ar: 'السبت', en: 'SAT' },
    { keys: ['sunday', 'sun'], fr: 'DIM', ar: 'الأحد', en: 'SUN' },
    { keys: ['monday', 'mon'], fr: 'LUN', ar: 'الإثنين', en: 'MON' },
    { keys: ['tuesday', 'tue'], fr: 'MAR', ar: 'الثلاثاء', en: 'TUE' },
    { keys: ['wednesday', 'wed'], fr: 'MER', ar: 'الأربعاء', en: 'WED' },
    { keys: ['thursday', 'thu'], fr: 'JEU', ar: 'الخميس', en: 'THU' },
    { keys: ['friday', 'fri'], fr: 'VEN', ar: 'الجمعة', en: 'FRI' },
  ];

  const hoursRows =
    customHours.length > 0
      ? customHours
      : daySpecs
          .map((spec) => {
            const slot = spec.keys
              .map((k) => ctx.site.settings.hours?.[k])
              .find(Boolean);
            if (!slot) return null;
            return {
              day: ctx.lang === 'ar' ? spec.ar : ctx.lang === 'en' ? spec.en : spec.fr,
              value: slot.closed ? s.closedDay : `${slot.open}–${slot.close}`,
            };
          })
          .filter((row): row is { day: string; value: string } => Boolean(row));

  const directionsHref = buildGoogleMapsDirectionsUrl(activePin || activeLoc);
  const phone = activeLoc?.phone || ctx.site.settings.phone;
  const addressText =
    activePin?.address ||
    activeLoc?.formattedAddress ||
    activeLoc?.address ||
    activeLoc?.addressFr ||
    ctx.site.settings.addressFr ||
    s.mapFallbackNote;

  const pinKindLabel = (k: MapPinKind): string => {
    switch (k) {
      case 'property':
        return ctx.lang === 'ar' ? 'عقار' : ctx.lang === 'en' ? 'Property' : 'Biens';
      case 'neighborhood':
        return ctx.lang === 'ar' ? 'الحي' : ctx.lang === 'en' ? 'Neighborhood' : 'Quartiers';
      case 'hub':
        return ctx.lang === 'ar' ? 'مركز' : ctx.lang === 'en' ? 'Hub' : 'Hubs';
      case 'relay':
        return ctx.lang === 'ar' ? 'نقطة تسليم' : ctx.lang === 'en' ? 'Relay' : 'Relais';
      case 'emergency':
        return ctx.lang === 'ar' ? 'طوارئ' : ctx.lang === 'en' ? 'Emergency' : 'Urgences';
      default:
        return ctx.lang === 'ar' ? 'فرع' : ctx.lang === 'en' ? 'Branch' : 'Agence';
    }
  };

  return (
    <SectionShell ctx={ctx} module={module}>
      <div className="atr-cq-visit">
        <div className="flex flex-col gap-5 text-start py-1">
          {availablePinKinds.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setPinFilter('all')}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  pinFilter === 'all'
                    ? 'border-[var(--a)] text-[var(--a)]'
                    : 'border-[var(--mod-line,#E4DCD5)]'
                }`}
                style={pinFilter === 'all' ? undefined : { color: 'var(--mod-muted, #4A443E)' }}
              >
                {s.filterAll}
              </button>
              {availablePinKinds.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setPinFilter(kind)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                    pinFilter === kind
                      ? 'border-[var(--a)] text-[var(--a)]'
                      : 'border-[var(--mod-line,#E4DCD5)]'
                  }`}
                  style={pinFilter === kind ? undefined : { color: 'var(--mod-muted, #4A443E)' }}
                >
                  {pinKindLabel(kind)}
                </button>
              ))}
            </div>
          )}

          {visiblePins.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {visiblePins.map((pin) => (
                <button
                  key={pin.id}
                  type="button"
                  onClick={() => setSelectedLocId(pin.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                    pin.id === activePin?.id
                      ? 'border-[var(--a)] text-[var(--a)]'
                      : 'border-[var(--mod-line,#E4DCD5)]'
                  }`}
                  style={
                    pin.id === activePin?.id ? undefined : { color: 'var(--mod-muted, #4A443E)' }
                  }
                >
                  {pin.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2 text-sm">
            <div className="flex items-start gap-2 font-semibold">
              <MapPin style={{ color: 'var(--a)' }} size={20} strokeWidth={1.8} aria-hidden="true" className="shrink-0 mt-0.5" />
              <span>{addressText}</span>
            </div>
            {phone && (
              <a
                href={`tel:${phone}`}
                className="inline-flex items-center gap-2 text-sm hover:underline"
                style={{ color: 'inherit' }}
              >
                <Phone style={{ color: 'var(--mod-muted, #4A443E)' }} size={20} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
                <span>{phone}</span>
              </a>
            )}
          </div>

          {hoursRows.length > 0 && (
            <div
              className="pt-3 border-t"
              style={{ borderColor: 'var(--mod-line, #E4DCD5)' }}
            >
              <div
                className="text-[11.5px] font-bold uppercase tracking-[0.08em] mb-2"
                style={{ color: 'var(--mod-muted, #4A443E)' }}
              >
                {s.hoursTitle}
              </div>
              <dl className="text-sm">
                {hoursRows.map((row, idx) => (
                  <div
                    key={`${row.day}-${idx}`}
                    className="flex justify-between py-2 border-b"
                    style={{ borderColor: 'var(--mod-line, #E4DCD5)' }}
                  >
                    <dt>{row.day}</dt>
                    <dd className="m-0 font-semibold tabular-nums">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <a
            href={directionsHref}
            target="_blank"
            rel="noopener noreferrer"
            className="btn b1 sm w-full inline-flex items-center justify-center gap-2 no-underline"
          >
            <Navigation size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>{s.directionsCta}</span>
          </a>
        </div>

        <div>
          {isClient && mapLoaded ? (
            <Suspense
              fallback={
                <div
                  className="w-full rounded-[14px] border p-5 flex items-center justify-center text-xs font-medium"
                  style={{
                    height: '360px',
                    borderColor: 'var(--mod-line, #E4DCD5)',
                    background: 'var(--mod-card-bg, #FFFFFF)',
                    color: 'var(--mod-muted, #4A443E)',
                  }}
                >
                  {s.addressLabel}...
                </div>
              }
            >
              <LazyLocationGoogleMap
                locations={[]}
                pins={visiblePins}
                activeLocationId={activePin?.id}
                onSelectLocation={setSelectedLocId}
                lang={ctx.lang}
                accentHex={ctx.accentHex}
                heightPx={360}
              />
            </Suspense>
          ) : (
            <div
              className="w-full rounded-[14px] border p-6 flex flex-col justify-between gap-4 relative overflow-hidden"
              style={{
                height: '360px',
                borderColor: 'rgba(255,255,255,0.12)',
                background: '#0E0B0A',
                color: '#FFFFFF',
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 320 220"
                className="pointer-events-none absolute inset-0 w-full h-full opacity-40"
              >
                <circle cx="160" cy="110" r="34" fill="none" stroke="rgba(255,255,255,0.28)" strokeDasharray="4 4" />
                <circle cx="160" cy="110" r="68" fill="none" stroke="rgba(255,255,255,0.18)" strokeDasharray="4 4" />
                <circle cx="160" cy="110" r="102" fill="none" stroke="rgba(255,255,255,0.1)" />
                <circle cx="160" cy="110" r="8" fill="var(--a-dark, #FBF8F5)" />
              </svg>
              <div className="space-y-2 text-start relative z-10">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-white/80">
                  <MapPin size={20} strokeWidth={1.8} aria-hidden="true" />
                  <span>{activePin?.label || s.addressLabel}</span>
                </div>
                <p className="text-sm leading-relaxed text-white">{addressText}</p>
                <p className="text-xs text-[#CFC4B9] leading-relaxed">{cs.loadMapHint}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 relative z-10">
                <button
                  type="button"
                  onClick={() => setMapLoaded(true)}
                  className="btn b1 inv sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <MapPin size={16} strokeWidth={2} aria-hidden="true" />
                  <span>{cs.loadMapCta}</span>
                </button>
                <a
                  href={directionsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn b1 gh-dark sm inline-flex items-center gap-2 no-underline"
                >
                  <Navigation size={16} strokeWidth={1.8} aria-hidden="true" />
                  <span>{s.directionsCta}</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </SectionShell>
  );
};
