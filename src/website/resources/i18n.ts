import type { WebsiteLanguage } from '../../types';

export function formatMoney(
  amount: number,
  currency = 'DZD',
  lang: WebsiteLanguage = 'fr'
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat(lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR', {
    maximumFractionDigits: 0,
  }).format(safe);
  const cur = (currency || 'DZD').toUpperCase();
  if (cur === 'DZD') return lang === 'ar' ? `${formatted} دج` : `${formatted} DA`;
  if (cur === 'EUR') return `${formatted} €`;
  return `${formatted} ${cur}`;
}

export function getWebsiteStrings(lang: WebsiteLanguage = 'fr') {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isEn ? en : fr);

  return {
    nav: L('Navigation', 'Navigation', 'التنقل'),
    bookNow: L('Book now', 'Réserver', 'احجز الآن'),
    requestQuote: L('On request', 'Sur devis', 'عند الطلب'),
    emptySection: L('No items added yet.', 'Aucun élément ajouté.', 'لا توجد عناصر بعد.'),
    addItem: L('Add', 'Ajouter', 'إضافة'),
    save: L('Save', 'Enregistrer', 'حفظ'),
    cancel: L('Cancel', 'Annuler', 'إلغاء'),
    close: L('Close', 'Fermer', 'إغلاق'),
    remove: L('Remove', 'Supprimer', 'حذف'),
    search: L('Search', 'Rechercher', 'بحث'),
    all: L('All', 'Tout', 'الكل'),
    send: L('Send', 'Envoyer', 'إرسال'),
    sent: L('Sent', 'Envoyé', 'تم الإرسال'),
    loading: L('Loading...', 'Chargement...', 'جار التحميل...'),
    branchSwitcher: L('locations', 'agences', 'فروع'),
    studioModuleBgInherit: L('Inherit global', 'Hériter du thème', 'وراثة العام'),
    studioModuleBgLight: L('Pure light', 'Clair pur', 'فاتح نقي'),
    studioModuleBgAlt: L('Warm surface', 'Surface alternée', 'سطح دافئ'),
    studioModuleBgDark: L('Dark contrast', 'Sombre contrasté', 'داكن متباين'),
    studioModuleBgTint: L('Accent tint', 'Teinte accent', 'تدرج لوني'),
    studioModuleBgHairline: L('Hairline card', 'Carte épurée', 'بطاقة مؤطرة'),
    studioLocationSearch: L('Locations & Map', 'Adresses & Carte', 'المواقع والخريطة'),
    studioStaffAvatarsTitle: L('Team & Avatars', 'Équipe & Avatars', 'الفريق والصور'),
    studioEmptySectionsBadge: L('Empty sections', 'Sections vides', 'أقسام فارغة'),
    studioFillAllEmpty: L('Fill empty sections', 'Remplir les sections vides', 'ملء الأقسام الفارغة'),
    studioPreviewTitle: L('Live Preview', 'Aperçu en direct', 'معاينة مباشرة'),
    studioOpenLive: L('Open live site', 'Ouvrir le site', 'فتح الموقع'),
    studioUnpublished: L('Unpublished changes', 'Modifications non publiées', 'تغييرات غير منشورة'),
    studioPublished: L('Published', 'Publié', 'منشور'),
    studioDesktop: L('Desktop', 'Bureau', 'حاسوب'),
    studioTablet: L('Tablet', 'Tablette', 'لوحي'),
    studioMobile: L('Mobile', 'Mobile', 'هاتف'),
    hours: L('Hours', 'Horaires', 'أوقات العمل'),
    closed: L('Closed', 'Fermé', 'مغلق'),
    contact: L('Contact', 'Contact', 'اتصال'),
    address: L('Address', 'Adresse', 'العنوان'),
    phone: L('Phone', 'Téléphone', 'الهاتف'),
    email: L('Email', 'Email', 'البريد الإلكتروني'),
    whatsapp: L('WhatsApp', 'WhatsApp', 'واتساب'),
    pricing: L('Pricing', 'Tarifs', 'الأسعار'),
    features: L('Highlights', 'Points forts', 'المميزات'),
    faq: L('FAQ', 'FAQ', 'الأسئلة الشائعة'),
    testimonials: L('Testimonials', 'Témoignages', 'آراء العملاء'),
    gallery: L('Gallery', 'Galerie', 'المعرض'),
    team: L('Team', 'Équipe', 'الفريق'),
    location: L('Location', 'Localisation', 'الموقع'),
    submit: L('Submit', 'Envoyer', 'إرسال'),
    orderNow: L('Order now', 'Commander', 'اطلب الآن'),
    addToCart: L('Add to cart', 'Ajouter au panier', 'أضف للسلة'),
    cart: L('Cart', 'Panier', 'السلة'),
    total: L('Total', 'Total', 'المجموع'),
    checkout: L('Checkout', 'Valider', 'تأكيد'),
    apply: L('Apply', 'Appliquer', 'تطبيق'),
    voucherCode: L('Promo code', 'Code promo', 'رمز الخصم'),
    invalidVoucher: L('Invalid code', 'Code invalide', 'رمز غير صالح'),
    quantity: L('Qty', 'Qté', 'الكمية'),
    fullName: L('Full name', 'Nom complet', 'الاسم الكامل'),
    notes: L('Notes', 'Notes', 'ملاحظات'),
    wilaya: L('Wilaya', 'Wilaya', 'الولاية'),
    commune: L('Commune', 'Commune', 'البلدية'),
    deliveryFee: L('Delivery fee', 'Frais de livraison', 'رسوم التوصيل'),
    subtotal: L('Subtotal', 'Sous-total', 'المجموع الفرعي'),
    successSubmit: L('Request sent successfully.', 'Demande envoyée avec succès.', 'تم إرسال الطلب بنجاح.'),
    errorSubmit: L('Could not send request.', 'Impossible d’envoyer la demande.', 'تعذر إرسال الطلب.'),
    ...({} as Record<string, string>),
  } as Record<string, string>;
}
