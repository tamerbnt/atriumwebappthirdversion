import type { BusinessCategory } from '../../types/index';
import { CATEGORY_SHOWCASE_LQIP } from './categoryShowcaseLqip';
import posInventoryHero from '../../assets/images/pos_inventory_hero_1797977994157.webp';
import appointmentServiceHero from '../../assets/images/appointment_service_hero_1797977996051.webp';
import medicalClinicHero from '../../assets/images/medical_clinic_hero_1797977996117.webp';
import constructionSiteHero from '../../assets/images/construction_site_hero_1797977998735.webp';
import freelanceStudioHero from '../../assets/images/freelance_studio_hero_1797977998406.webp';
import membershipGymHero from '../../assets/images/membership_gym_hero_1797977999158.webp';
import autoGarageHero from '../../assets/images/auto_garage_hero_1797978259685.webp';
import tradingCommercialHero from '../../assets/images/trading_commercial_hero_1797978260580.webp';
import projectMilestoneHero from '../../assets/images/project_milestone_hero_1797978261961.webp';
import educationCohortHero from '../../assets/images/education_cohort_hero_1797978262782.webp';
import legalAccountingHero from '../../assets/images/legal_accounting_hero_1797978264088.webp';
import realEstateHero from '../../assets/images/real_estate_hero_1797978263248.webp';
import logisticsDeliveryHero from '../../assets/images/logistics_delivery_hero_1797978703995.webp';
import manufacturingProductionHero from '../../assets/images/manufacturing_production_hero_1797978704687.webp';
import rentalBookingHero from '../../assets/images/rental_booking_hero_1797978705727.webp';
import agricultureFarmingHero from '../../assets/images/agriculture_farming_hero_1797978704495.webp';

export interface CategoryShowcaseMeta {
  readonly imageUrl?: string;
  readonly lqip?: string;
  readonly objectPosition?: string;
  readonly promise: {
    readonly en: string;
    readonly fr: string;
    readonly ar: string;
  };
}

/**
 * Editorial showcase photography & short single-line promises for all 16 verticals.
 * All 16 bespoke hero photos are bundled directly via Vite ES imports.
 */
export const CATEGORY_SHOWCASE_META: Record<BusinessCategory, CategoryShowcaseMeta> = {
  pos_inventory: {
    imageUrl: posInventoryHero,
    objectPosition: '50% 24%',
    promise: {
      en: 'Effortless checkout and full control at the counter.',
      fr: 'Encaissement fluide et contrôle total au comptoir.',
      ar: 'بيع سلس وتحكم كامل خلف الصندوق.',
    },
  },
  appointment_service: {
    imageUrl: appointmentServiceHero,
    objectPosition: '50% 20%',
    promise: {
      en: 'Seamless bookings, full focus on your craft.',
      fr: 'Rendez-vous fluides, esprit libre pour votre art.',
      ar: 'مواعيد منظمة وتركيز كامل على حرفتك.',
    },
  },
  medical_clinic: {
    imageUrl: medicalClinicHero,
    objectPosition: '50% 22%',
    promise: {
      en: 'More time for patients, less time on paperwork.',
      fr: 'Plus de temps pour les patients, moins de papier.',
      ar: 'وقت أكثر للمرضى، وعبء أقل للورق.',
    },
  },
  construction_contractor: {
    imageUrl: constructionSiteHero,
    objectPosition: '50% 24%',
    promise: {
      en: 'Every site, team, and milestone under command.',
      fr: 'Chaque chantier, équipe et étape sous contrôle.',
      ar: 'كل ورشة وفريق ومرحلة تحت السيطرة.',
    },
  },
  freelance_solo: {
    imageUrl: freelanceStudioHero,
    objectPosition: '50% 24%',
    promise: {
      en: 'Independent work, structured like a flagship studio.',
      fr: 'Votre indépendance, structurée comme un grand studio.',
      ar: 'عمل حر مُنظّم باحترافية استوديو متكامل.',
    },
  },
  membership_session: {
    imageUrl: membershipGymHero,
    objectPosition: '50% 20%',
    promise: {
      en: 'Energy on the floor, zero friction on memberships.',
      fr: 'L’énergie en salle, zéro friction sur les abonnements.',
      ar: 'طاقة في القاعة، واشتراكات تُدار دون عناء.',
    },
  },
  auto_garage: {
    imageUrl: autoGarageHero,
    objectPosition: '50% 22%',
    promise: {
      en: 'Every repair tracked from intake to key handoff.',
      fr: 'Chaque réparation suivie de l’accueil aux clés.',
      ar: 'متابعة كل إصلاح من الاستلام حتى تسليم المفتاح.',
    },
  },
  trading_commercial: {
    imageUrl: tradingCommercialHero,
    objectPosition: '50% 20%',
    promise: {
      en: 'Bulk orders, stock, and cashflow moving in sync.',
      fr: 'Commandes, stocks et trésorerie toujours alignés.',
      ar: 'الطلبات والمخزون والتدفق المالي في انسجام تام.',
    },
  },
  project_milestone: {
    imageUrl: projectMilestoneHero,
    objectPosition: '50% 24%',
    promise: {
      en: 'Clear phases, aligned teams, on-time delivery.',
      fr: 'Phases claires, équipes alignées, livraisons à l’heure.',
      ar: 'مراحل واضحة، فرق متناغمة، وتسليم في الموعد.',
    },
  },
  education_cohort: {
    imageUrl: educationCohortHero,
    objectPosition: '50% 20%',
    promise: {
      en: 'Focused teaching while cohorts run themselves.',
      fr: 'Enseignez librement, vos cohortes suivent le rythme.',
      ar: 'ركّز على التعليم بينما تنتظم الأفواج تلقائياً.',
    },
  },
  legal_accounting: {
    imageUrl: legalAccountingHero,
    objectPosition: '50% 22%',
    promise: {
      en: 'Precision, trust, and total clarity on every case.',
      fr: 'Rigueur, confiance et clarté sur chaque dossier.',
      ar: 'دقة وثقة ووضوح تام في كل ملف.',
    },
  },
  real_estate: {
    imageUrl: realEstateHero,
    objectPosition: '50% 24%',
    promise: {
      en: 'Elevated properties, effortless client relationships.',
      fr: 'Vos biens valorisés, vos relations clients simplifiées.',
      ar: 'عقارات راقية وإدارة علاقات عملاء بلا تعقيد.',
    },
  },
  logistics_delivery: {
    imageUrl: logisticsDeliveryHero,
    objectPosition: '50% 24%',
    promise: {
      en: 'Fast dispatch, reliable delivery, zero lost parcels.',
      fr: 'Expéditions rapides, livraisons fiables, zéro perte.',
      ar: 'شحن سريع، توصيل موثوق، ولا طرد مفقود.',
    },
  },
  manufacturing_production: {
    imageUrl: manufacturingProductionHero,
    objectPosition: '50% 22%',
    promise: {
      en: 'Consistent quality from raw material to finished batch.',
      fr: 'Qualité constante de la matière première au lot fini.',
      ar: 'جودة ثابتة من المادة الخام إلى المنتج النهائي.',
    },
  },
  rental_booking: {
    imageUrl: rentalBookingHero,
    objectPosition: '50% 24%',
    promise: {
      en: 'Flawless hospitality, every booking ready on time.',
      fr: 'Accueil irréprochable, chaque réservation prête à l’heure.',
      ar: 'ضيافة متقنة وكل حجز جاهز في موعده.',
    },
  },
  agriculture_farming: {
    imageUrl: agricultureFarmingHero,
    objectPosition: '50% 24%',
    promise: {
      en: 'Rooted craft, measured yields, season after season.',
      fr: 'Savoir-faire ancré, récoltes maîtrisées saison après saison.',
      ar: 'خبرة أصيلة ومحاصيل دقيقة موسماً بعد موسم.',
    },
  },
};

const ALL_SHOWCASE_CATEGORIES = Object.keys(CATEGORY_SHOWCASE_META) as BusinessCategory[];
const preloadedCategories = new Set<BusinessCategory>();
const decodedCategories = new Set<BusinessCategory>();
let allPreloadScheduled = false;

export function getCategoryShowcaseLqip(category: BusinessCategory): string | undefined {
  return CATEGORY_SHOWCASE_LQIP[category];
}

export function isCategoryPhotoDecoded(category: BusinessCategory): boolean {
  return decodedCategories.has(category);
}

export function preloadCategoryShowcasePhoto(category: BusinessCategory): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  if (decodedCategories.has(category) || preloadedCategories.has(category)) return;
  const url = CATEGORY_SHOWCASE_META[category]?.imageUrl;
  if (!url) return;
  preloadedCategories.add(category);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  const markReady = () => {
    decodedCategories.add(category);
  };
  if (typeof img.decode === 'function') {
    img.decode().then(markReady).catch(() => {
      if (img.complete && img.naturalWidth > 0) {
        markReady();
      } else {
        preloadedCategories.delete(category);
      }
    });
  } else {
    img.onload = markReady;
    img.onerror = () => preloadedCategories.delete(category);
  }
}

/**
 * Silently preloads & decodes all 16 optimized WebP hero photos (~690 KB total)
 * in small non-blocking batches so clicking any category card renders instantly.
 */
export function preloadAllCategoryShowcasePhotos(priorityCategory?: BusinessCategory | null): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  if (priorityCategory) {
    preloadCategoryShowcasePhoto(priorityCategory);
  }
  if (allPreloadScheduled) return;
  allPreloadScheduled = true;

  const remaining = ALL_SHOWCASE_CATEGORIES.filter((cat) => !preloadedCategories.has(cat));
  const batchSize = 4;
  remaining.forEach((cat, idx) => {
    const batch = Math.floor(idx / batchSize);
    if (batch === 0) {
      preloadCategoryShowcasePhoto(cat);
    } else {
      window.setTimeout(() => {
        preloadCategoryShowcasePhoto(cat);
      }, batch * 110);
    }
  });
}
