import { motion } from '../../motion/env';
import { Spring } from '../../motion/spring';
import { Body, wake, unschedule } from '../../motion/loop';
import { f } from '../../motion/liquid';
import type { Side } from './position';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * A floating panel that fills like a vessel, and one blob that follows the pointer between rows.
 *
 *  - level `lv` (0 → 1) is a soft spring; it overshoots slightly, which sloshes the panel past its
 *    full height for a moment (scaleY) before it settles.
 *  - the hover blob is three springs: position, height and opacity. Its height grows with its own
 *    speed, so it stretches while it travels between distant rows.
 *
 * Closed and settled, the body calls `onClosed` so React can unmount the panel.
 */
export class PanelBody implements Body {
  open = false;
  side: Side = 'down';
  lv = new Spring(0, 90);
  hy = new Spring(0, 420, 0.55);
  hh = new Spring(0, 300, 0.7);
  ho = new Spring(0, 300, 1);
  /** [top, height] of the hovered row, or null */
  hover: [number, number] | null = null;
  H = 0;
  R = 20;

  constructor(
    readonly panel: HTMLElement,
    readonly hl: HTMLElement,
    readonly chev: HTMLElement | null,
    readonly onClosed: () => void,
  ) {}

  measure(): void {
    this.H = this.panel.offsetHeight;
    this.R = parseFloat(getComputedStyle(this.panel).borderTopLeftRadius) || 20;
  }

  setOpen(v: boolean): void {
    if (this.open === v) return;
    this.open = v;
    const instant =
      motion.instant ||
      (typeof document !== 'undefined' &&
        document.documentElement.getAttribute('data-atr-motion') === 'off');
    if (v) {
      this.measure();
      if (instant) {
        this.snap();
        this.render();
        return;
      }
      // make it focusable at once; the clip-path keeps it invisible until the first frames
      this.render();
    } else {
      this.hover = null;
      if (instant) {
        this.snap();
        this.render();
        this.onClosed();
        return;
      }
    }
    wake(this);
  }

  setHover(row: [number, number] | null): void {
    if (row && (!this.hover || this.ho.x < 0.05)) {
      // blob appears in place instead of flying in from wherever it last was
      this.hy.x = row[0];
      this.hy.v = 0;
      this.hh.x = row[1];
      this.hh.v = 0;
    }
    this.hover = row;
    wake(this);
  }

  private aim(): void {
    this.lv.t = this.open ? 1 : 0;
    if (this.hover) {
      this.hy.t = this.hover[0];
      this.hh.t = this.hover[1];
    }
    this.ho.t = this.open && this.hover ? 1 : 0;
  }

  step(dt: number): void {
    this.aim();
    this.lv.step(dt);
    this.hy.step(dt);
    this.hh.step(dt);
    this.ho.step(dt);
  }

  render(): void {
    const lv = this.lv.x;
    const p = this.panel.style;
    if (lv < 0.003 && !this.open) {
      p.visibility = 'hidden';
      p.opacity = '0';
      if (this.chev) this.chev.style.transform = '';
      return;
    }
    p.visibility = 'visible';
    // Keep clipPath='none' so box-shadow is never sliced off or flashed on settle
    p.clipPath = 'none';
    const lvSettledOpen = this.open && Math.abs(lv - 1) < 0.002 && Math.abs(this.lv.v) < 0.02;
    p.opacity = lvSettledOpen ? '1' : f(clamp(lv, 0, 1));
    if (lvSettledOpen) {
      p.transform = '';
    } else {
      const yOffset = (1 - clamp(lv, 0, 1.15)) * (this.side === 'down' ? -6 : 6);
      const sc = clamp(0.97 + lv * 0.03, 0.95, 1.015);
      p.transform = `translate3d(0, ${f(yOffset)}px, 0) scale(${f(sc)})`;
    }
    const h = this.hl.style;
    h.opacity = f(clamp(this.ho.x, 0, 1));
    h.height = `${f(Math.max(0, this.hh.x) + clamp(Math.abs(this.hy.v) * 0.03, 0, 10))}px`;
    h.transform = `translateY(${f(this.hy.x - clamp(Math.abs(this.hy.v) * 0.015, 0, 5))}px)`;
    if (this.chev) this.chev.style.transform = `rotate(${f(clamp(lv, 0, 1.2) * 180)}deg)`;
  }

  settled(): boolean {
    return this.lv.calm() && this.hy.calm() && this.hh.calm() && this.ho.calm();
  }

  snap(): void {
    this.aim();
    this.lv.snap();
    this.hy.snap();
    this.hh.snap();
    this.ho.snap();
  }

  isVisible(): boolean {
    return this.panel.isConnected;
  }

  onSleep(): void {
    if (!this.open) this.onClosed();
  }

  dispose(): void {
    unschedule(this);
  }
}
