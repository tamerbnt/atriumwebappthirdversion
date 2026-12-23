import { describe, expect, it } from 'vitest';
import type { BusinessCategory } from '../../types/index';
import {
  CATEGORY_SHORTCUTS,
  GLOBAL_SHORTCUTS,
  TOOLBAR_SHORTCUTS,
  evaluateShortcutAccess,
  filterShortcutsByQuery,
  findShortcutById,
  findShortcutCollisions,
  formatAriaKeyShortcuts,
  formatComboLabel,
  formatComboTokens,
  getPermittedShortcutsForContext,
  hasActiveBlockingOverlay,
  matchesCombo,
  type ShortcutEvaluationContext,
} from '../shortcuts';

const ALL_CATEGORIES = Object.keys(CATEGORY_SHORTCUTS) as BusinessCategory[];

function makeCtx(
  overrides: Partial<ShortcutEvaluationContext> = {}
): ShortcutEvaluationContext {
  return {
    category: 'membership_session',
    activeScreen: 'members',
    resolvedScreen: 'members',
    activeScreenAccessMode: 'full',
    permissionState: {
      currentUser: { id: 'u-1', role: 'owner', roleRank: 100 },
      accountId: 'acc-1',
      businessId: 'biz-1',
      activeMembershipRole: 'owner',
      activePosRole: 'owner',
      activePmRole: 'direction',
      activeMedicalRole: 'medecin_chef',
      activeLegalRole: 'avocat_associe',
      activeGarageRole: 'gerant',
      activeTradingRole: 'gerant',
      activeLogisticsRole: 'gerant',
      activeEducationRole: 'owner',
      activeAppointmentRole: 'owner',
      activeRentalRole: 'owner',
      activeFreelanceRole: 'owner',
      activeRealEstateRole: 'direction',
      activeManufacturingRole: 'gerant',
      activeContractorRole: 'gerant',
      activeAgriRole: 'gerant',
      businessConfig: null,
    },
    capabilities: null,
    isOwner: true,
    isFocusMode: false,
    isTopBarCollapsed: false,
    isEditingInput: false,
    hasBlockingOverlay: false,
    isTransitioning: false,
    ...overrides,
  };
}

describe('Unified Keyboard Shortcuts Registry & Security Gate', () => {
  it('has zero duplicate key-combo collisions inside any category/module namespace', () => {
    const collisions = findShortcutCollisions();
    expect(collisions).toEqual([]);
  });

  it('strictly isolates every category shortcut from all 15 other categories', () => {
    for (const ownerCat of ALL_CATEGORIES) {
      const defs = CATEGORY_SHORTCUTS[ownerCat];
      expect(defs.length).toBeGreaterThan(0);

      for (const otherCat of ALL_CATEGORIES) {
        if (otherCat === ownerCat) continue;

        const otherCtx = makeCtx({ category: otherCat });
        for (const def of defs) {
          const access = evaluateShortcutAccess(def, otherCtx, {
            ignoreTransientInputState: true,
          });
          expect(access.allowed).toBe(false);
          expect(access.reason).toBe('category_mismatch');
          expect(findShortcutById(def.id, otherCat)).toBeNull();
        }
      }
    }
  });

  it('never leaks another category shortcut into Guide listing', () => {
    for (const cat of ALL_CATEGORIES) {
      const list = getPermittedShortcutsForContext(makeCtx({ category: cat }));
      for (const def of list) {
        if (def.category !== 'global') {
          expect(def.category).toBe(cat);
        }
      }
    }
  });

  it('blocks mutations and Undo/Redo on view_only screens', () => {
    const primary = TOOLBAR_SHORTCUTS.find((s) => s.id === 'toolbar.primary_action')!;
    const undo = GLOBAL_SHORTCUTS.find((s) => s.id === 'global.undo')!;
    const redo = GLOBAL_SHORTCUTS.find((s) => s.id === 'global.redo')!;

    const viewOnlyCtx = makeCtx({ activeScreenAccessMode: 'view_only' });
    expect(evaluateShortcutAccess(primary, viewOnlyCtx).allowed).toBe(false);
    expect(evaluateShortcutAccess(undo, viewOnlyCtx).allowed).toBe(false);
    expect(evaluateShortcutAccess(redo, viewOnlyCtx).allowed).toBe(false);
    expect(evaluateShortcutAccess(primary, viewOnlyCtx).reason).toBe('view_only_blocked');
  });

  it('blocks mutations and Undo/Redo for read-only auditor roles', () => {
    const primary = TOOLBAR_SHORTCUTS.find((s) => s.id === 'toolbar.primary_action')!;
    const undo = GLOBAL_SHORTCUTS.find((s) => s.id === 'global.undo')!;
    const redo = GLOBAL_SHORTCUTS.find((s) => s.id === 'global.redo')!;

    const auditorCtx = makeCtx({
      category: 'membership_session',
      activeScreenAccessMode: 'full',
      isOwner: false,
      permissionState: {
        currentUser: { id: 'u-aud', role: 'hq_auditor', roleRank: 20 },
        activeMembershipRole: 'hq_auditor',
      },
    });
    expect(evaluateShortcutAccess(primary, auditorCtx).allowed).toBe(false);
    expect(evaluateShortcutAccess(primary, auditorCtx).reason).toBe('read_only_auditor');
    expect(evaluateShortcutAccess(undo, auditorCtx).allowed).toBe(false);
    expect(evaluateShortcutAccess(redo, auditorCtx).allowed).toBe(false);
  });

  it('blocks website publish shortcut when role is inbox-only', () => {
    const publishDef = findShortcutById('mod.website.publish', 'membership_session')!;
    const inboxCtx = makeCtx({
      activeScreen: 'website',
      resolvedScreen: 'website',
      isOwner: false,
      isWebsiteInboxOnly: true,
    });
    const res = evaluateShortcutAccess(publishDef, inboxCtx);
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('website_inbox_only');
  });

  it('respects editing input, blocking overlay, and transition guards', () => {
    const primary = TOOLBAR_SHORTCUTS.find((s) => s.id === 'toolbar.primary_action')!;
    expect(evaluateShortcutAccess(primary, makeCtx({ isEditingInput: true })).allowed).toBe(false);
    expect(evaluateShortcutAccess(primary, makeCtx({ hasBlockingOverlay: true })).allowed).toBe(false);
    expect(evaluateShortcutAccess(primary, makeCtx({ isTransitioning: true })).allowed).toBe(false);
  });

  it('formats OS-aware keycaps and ARIA keyshortcuts accurately', () => {
    expect(formatComboTokens({ alt: true, shift: true, key: 'z' }, true)).toEqual(['⌥', '⇧', 'Z']);
    expect(formatComboLabel({ alt: true, shift: true, key: 'z' }, true)).toBe('⌥⇧Z');
    expect(formatComboLabel({ alt: true, shift: true, key: 'z' }, false)).toBe('Alt+Shift+Z');
    expect(formatComboLabel({ alt: true, shift: true, key: ',' }, false)).toBe('Alt+Shift+,');
    expect(formatAriaKeyShortcuts([{ mod: true, key: 'j' }], true)).toBe('Meta+J');
    expect(formatAriaKeyShortcuts([{ mod: true, key: 'j' }], false)).toBe('Control+J');
  });

  it('matches KeyboardEvents across Chrome-safe chords, macOS Option codes, and QWERTY/AZERTY punctuation', () => {
    const macModJ = { key: 'j', metaKey: true, ctrlKey: false, altKey: false, shiftKey: false } as KeyboardEvent;
    const winModJ = { key: 'j', metaKey: false, ctrlKey: true, altKey: false, shiftKey: false } as KeyboardEvent;
    const macOptK = { key: '˚', code: 'KeyK', metaKey: false, ctrlKey: false, altKey: true, shiftKey: false } as KeyboardEvent;
    const qwertySettings = { key: '<', code: 'Comma', metaKey: false, ctrlKey: false, altKey: true, shiftKey: true } as KeyboardEvent;
    const azertySettings = { key: '?', code: 'Comma', metaKey: false, ctrlKey: false, altKey: true, shiftKey: true } as KeyboardEvent;
    const macFocus = { key: '¸', code: 'KeyZ', metaKey: false, ctrlKey: false, altKey: true, shiftKey: true } as KeyboardEvent;
    const winTopBar = { key: 'B', code: 'KeyB', metaKey: false, ctrlKey: false, altKey: true, shiftKey: true } as KeyboardEvent;
    const pmPayroll = { key: 'P', code: 'KeyP', metaKey: false, ctrlKey: false, altKey: true, shiftKey: true } as KeyboardEvent;

    expect(matchesCombo(macModJ, { mod: true, key: 'j' })).toBe(true);
    expect(matchesCombo(winModJ, { mod: true, key: 'j' })).toBe(true);
    expect(matchesCombo(macOptK, { alt: true, key: 'k' })).toBe(true);
    expect(matchesCombo(qwertySettings, { alt: true, shift: true, key: ',' })).toBe(true);
    expect(matchesCombo(azertySettings, { alt: true, shift: true, key: ',' })).toBe(true);
    expect(matchesCombo(macFocus, { alt: true, shift: true, key: 'z' })).toBe(true);
    expect(matchesCombo(winTopBar, { alt: true, shift: true, key: 'b' })).toBe(true);
    expect(matchesCombo(pmPayroll, { alt: true, shift: true, key: 'p' })).toBe(true);

    // Ensure old Chrome-conflicting bindings are no longer registered for those actions
    expect(findShortcutById('global.search')?.combos).toEqual([{ mod: true, key: 'j' }]);
    expect(findShortcutById('global.focus_mode')?.combos).toEqual([{ alt: true, shift: true, key: 'z' }]);
    expect(findShortcutById('global.toggle_topbar')?.combos).toEqual([{ alt: true, shift: true, key: 'b' }]);
    expect(findShortcutById('nav.settings')?.combos).toEqual([{ alt: true, shift: true, key: ',' }]);
    expect(findShortcutById('cat.pm.payroll', 'project_milestone')?.combos).toEqual([
      { alt: true, shift: true, key: 'p' },
    ]);
    expect(findShortcutById('cat.appointment.kiosk', 'appointment_service')?.dataActions).toEqual([
      'book-appointment',
    ]);
  });

  it('filters shortcuts across EN, FR, and AR queries', () => {
    const all = getPermittedShortcutsForContext(makeCtx({ category: 'membership_session' }));
    expect(filterShortcutsByQuery(all, 'focus', 'en', true).some((s) => s.id === 'global.focus_mode')).toBe(true);
    expect(filterShortcutsByQuery(all, 'concentration', 'fr', true).some((s) => s.id === 'global.focus_mode')).toBe(true);
    expect(filterShortcutsByQuery(all, 'تركيز', 'ar', true).some((s) => s.id === 'global.focus_mode')).toBe(true);
  });

  it('ignores hidden, aria-hidden, inert, and exiting overlays while blocking real open dialogs/popovers', () => {
    const makeEl = (opts: {
      attrs?: Record<string, string>;
      hidden?: boolean;
      inAriaHidden?: boolean;
      inInert?: boolean;
      inExiting?: boolean;
      style?: Partial<CSSStyleDeclaration>;
      computed?: Partial<CSSStyleDeclaration>;
    }) => {
      const attrs = opts.attrs ?? {};
      const el = {
        style: {
          display: opts.style?.display ?? '',
          visibility: opts.style?.visibility ?? '',
          pointerEvents: opts.style?.pointerEvents ?? '',
        },
        ownerDocument: {
          defaultView: {
            getComputedStyle: () => ({
              display: opts.computed?.display ?? 'block',
              visibility: opts.computed?.visibility ?? 'visible',
              pointerEvents: opts.computed?.pointerEvents ?? 'auto',
            }),
          },
        },
        hasAttribute: (name: string) => (name === 'hidden' ? Boolean(opts.hidden) : name in attrs),
        getAttribute: (name: string) => (name in attrs ? attrs[name] : null),
        closest: (selector: string) => {
          if (selector.includes('aria-hidden') && opts.inAriaHidden) return {};
          if (selector.includes('inert') && opts.inInert) return {};
          if (selector.includes('data-exiting') && opts.inExiting) return {};
          return null;
        },
      };
      return el as unknown as HTMLElement;
    };

    const makeDoc = (elements: HTMLElement[]) =>
      ({ querySelectorAll: () => elements } as unknown as Document);

    // Closed Guide card, closed MemberSlideOverInspector, hidden keep-mounted modal, exiting popover
    expect(
      hasActiveBlockingOverlay(
        makeDoc([
          makeEl({ attrs: { role: 'dialog', 'aria-hidden': 'true' } }),
          makeEl({ attrs: { role: 'dialog', 'aria-modal': 'true' }, inAriaHidden: true }),
          makeEl({ attrs: { role: 'dialog', 'aria-modal': 'true' }, computed: { visibility: 'hidden' } }),
          makeEl({ attrs: { role: 'menu' }, style: { pointerEvents: 'none' } }),
          makeEl({ attrs: { role: 'listbox' }, inExiting: true }),
          makeEl({ attrs: { role: 'dialog' }, hidden: true }),
          makeEl({ attrs: { role: 'dialog' }, inInert: true }),
        ])
      )
    ).toBe(false);

    // Real open modal dialog
    expect(hasActiveBlockingOverlay(makeDoc([makeEl({ attrs: { role: 'dialog', 'aria-modal': 'true' } })]))).toBe(true);
    // Real open popover menu
    expect(
      hasActiveBlockingOverlay(
        makeDoc([makeEl({ attrs: { role: 'menu', 'data-atr-popover-open': 'true' } })])
      )
    ).toBe(true);
  });
});
