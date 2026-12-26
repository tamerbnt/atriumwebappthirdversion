import React from 'react';
import type { BusinessCategory, SiteLocationRecord, WebsiteLanguage } from '../../types';

export interface StudioLocationPickerProps {
  locations: SiteLocationRecord[];
  onChange: (next: SiteLocationRecord[]) => void;
  lang: WebsiteLanguage;
  category: BusinessCategory;
}

export const StudioLocationPicker: React.FC<StudioLocationPickerProps> = ({
  locations,
  onChange,
  lang,
}) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isEn ? en : fr);

  const handleField = (idx: number, key: keyof SiteLocationRecord, value: string) => {
    const next = locations.map((loc, i) => (i === idx ? { ...loc, [key]: value } : loc));
    onChange(next);
  };

  return (
    <div className="space-y-2.5 text-sm">
      {locations.map((loc, idx) => (
        <div
          key={loc.id || idx}
          className="rounded-lg border border-[var(--atr-divider)] bg-[var(--panel)] p-3 space-y-2"
        >
          <input
            type="text"
            className="w-full rounded-md border border-[var(--atr-divider)] bg-transparent px-2.5 py-1.5 text-sm"
            value={loc.labelFr || ''}
            placeholder={L('Location name', 'Nom du lieu', 'اسم الموقع')}
            onChange={(e) => handleField(idx, 'labelFr', e.target.value)}
          />
          <input
            type="text"
            className="w-full rounded-md border border-[var(--atr-divider)] bg-transparent px-2.5 py-1.5 text-sm"
            value={loc.addressFr || ''}
            placeholder={L('Address', 'Adresse', 'العنوان')}
            onChange={(e) => handleField(idx, 'addressFr', e.target.value)}
          />
        </div>
      ))}
    </div>
  );
};
