/*
 * Intaglio-style line engraving on a canvas.
 *
 * A shape (a name, a glyph, a bar) is painted white-on-black into a small
 * offscreen mask and blurred. A field of horizontal lines is then drawn over
 * the canvas; each line rises and thickens where the mask is bright, so the
 * shape appears in relief, the way banknote engravers render portraits.
 * Hovering lifts the lines under the pointer like fabric pressed from below,
 * and a click or tap sends a ripple out through the lines. A ripple grows as
 * a scaled copy of its shape (see ripple-shapes.ts).
 */

import { sampleProfile, type RippleProfile } from "./ripple-shapes";

export type PaintMask = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

export type EngravingOptions = {
  /** Distance between engraved lines, in CSS px. */
  gap: number;
  /** How far a line rises over a fully bright part of the mask. */
  amp: number;
  /** Line thickness over empty paper. */
  base: number;
  /** Extra thickness over a fully bright part of the mask. */
  thick: number;
  /** Mask downsampling factor. Higher is cheaper and softer. */
  downsample: number;
  /** Box-blur radius applied to the mask, in mask cells. */
  blur: number;
  /** Amplitude of the seeded "fabric" waves that make every plate different. */
  drape: number;
  /** Radius of the hover bump, in CSS px. */
  pressRadius: number;
  /** How far lines lift under the hover bump and on a ripple crest, in CSS px. */
  lift: number;
  /** Ripple speed, in CSS px per second. */
  rippleSpeed: number;
};

type Wave = { freq: number; phase: number; amp: number; tilt: number };
type Ripple = { x: number; y: number; start: number; profile: RippleProfile | null; min: number; max: number };

const RIPPLE_LIFE_MS = 1800;
const RIPPLE_WIDTH = 26;

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Three passes of a separable box blur approximate a gaussian. */
function blurInPlace(a: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(a.length);
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  const n = 2 * r + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[y * w + clamp(x, w - 1)];
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = s / n;
        s += a[y * w + clamp(x + r + 1, w - 1)] - a[y * w + clamp(x - r, w - 1)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += tmp[clamp(y, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = s / n;
        s += tmp[clamp(y + r + 1, h - 1) * w + x] - tmp[clamp(y - r, h - 1) * w + x];
      }
    }
  }
}

export class Engraving {
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private mask = new Float32Array(0);
  private maskW = 0;
  private maskH = 0;
  private waves: Wave[] = [];
  private reveal = 1;
  private press = { x: 0, y: 0, k: 0, target: 0 };
  private ripples: Ripple[] = [];
  private frame = 0;
  private looping = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private paintMask: PaintMask,
    private opt: EngravingOptions,
    private reducedMotion: boolean,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Engraving needs a 2D canvas context");
    this.ctx = ctx;
  }

  /** Rebuild the mask for the canvas's current size, then draw. */
  engrave(seed: number, animate: boolean) {
    this.build(seed);
    cancelAnimationFrame(this.frame);
    this.looping = false;
    if (!animate || this.reducedMotion) {
      this.reveal = 1;
      this.draw();
      return;
    }
    // One orchestrated moment: the burin crosses the plate once.
    const start = performance.now();
    const duration = 1300;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      this.reveal = 1 - Math.pow(1 - t, 4);
      this.draw();
      if (t < 1) this.frame = requestAnimationFrame(step);
      else this.wake();
    };
    this.frame = requestAnimationFrame(step);
  }

  pressAt(x: number, y: number) {
    this.press.x = x;
    this.press.y = y;
    this.press.target = 1;
    this.wake();
  }

  release() {
    this.press.target = 0;
    this.wake();
  }

  /** Sends a ripple from (x, y). Without a profile the ripple is a circle. */
  rippleAt(x: number, y: number, profile: RippleProfile | null = null) {
    if (this.reducedMotion) return;
    let min = 1;
    let max = 1;
    if (profile) {
      min = Infinity;
      max = 0;
      for (const v of profile) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    this.ripples.push({ x, y, start: performance.now(), profile, min, max });
    if (this.ripples.length > 6) this.ripples.shift();
    this.wake();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.looping = false;
  }

  /** Runs the animation loop only while something is moving. */
  private wake() {
    if (this.reveal < 1) return; // the reveal loop is already drawing
    if (this.reducedMotion) {
      this.press.k = this.press.target;
      this.draw();
      return;
    }
    if (this.looping) return;
    this.looping = true;
    const step = (now: number) => {
      const p = this.press;
      p.k += (p.target - p.k) * 0.18;
      this.ripples = this.ripples.filter((r) => now - r.start < RIPPLE_LIFE_MS);
      this.draw(now);
      if (Math.abs(p.target - p.k) > 0.005 || this.ripples.length > 0) {
        this.frame = requestAnimationFrame(step);
      } else {
        this.looping = false;
      }
    };
    this.frame = requestAnimationFrame(step);
  }

  private build(seed: number) {
    const { canvas, opt } = this;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = canvas.clientWidth;
    this.height = canvas.clientHeight;
    canvas.width = Math.round(this.width * this.dpr);
    canvas.height = Math.round(this.height * this.dpr);

    const ds = opt.downsample;
    this.maskW = Math.max(2, Math.ceil(this.width / ds));
    this.maskH = Math.max(2, Math.ceil(this.height / ds));
    const off = document.createElement("canvas");
    off.width = this.maskW;
    off.height = this.maskH;
    const o = off.getContext("2d");
    if (!o) throw new Error("Engraving needs a 2D canvas context for its mask");
    o.fillStyle = "#000";
    o.fillRect(0, 0, this.maskW, this.maskH);
    o.fillStyle = "#fff";
    o.save();
    o.scale(1 / ds, 1 / ds);
    this.paintMask(o, this.width, this.height);
    o.restore();

    const data = o.getImageData(0, 0, this.maskW, this.maskH).data;
    this.mask = new Float32Array(this.maskW * this.maskH);
    for (let i = 0; i < this.mask.length; i++) this.mask[i] = data[i * 4] / 255;
    blurInPlace(this.mask, this.maskW, this.maskH, opt.blur);

    const rand = mulberry32(seed);
    // Small plates get a gentler drape so the relief stays readable.
    const drape = opt.drape * Math.min(1, Math.max(0.35, this.width / 900));
    this.waves = Array.from({ length: 3 }, () => ({
      freq: 0.004 + rand() * 0.01,
      phase: rand() * Math.PI * 2,
      amp: drape * (0.4 + rand()),
      tilt: (rand() - 0.5) * 0.006,
    }));
  }

  private sample(x: number, y: number): number {
    const ds = this.opt.downsample;
    const fx = x / ds;
    const fy = y / ds;
    const x0 = Math.max(0, Math.min(this.maskW - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(this.maskH - 2, Math.floor(fy)));
    const u = Math.min(1, Math.max(0, fx - x0));
    const v = Math.min(1, Math.max(0, fy - y0));
    const m = this.mask;
    const w = this.maskW;
    const a = m[y0 * w + x0];
    const b = m[y0 * w + x0 + 1];
    const c = m[(y0 + 1) * w + x0];
    const d = m[(y0 + 1) * w + x0 + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  private draw(now = performance.now()) {
    const { ctx, opt, width, height, press } = this;
    const ripples = this.ripples.map((r) => {
      const age = (now - r.start) / 1000;
      const radius = age * opt.rippleSpeed;
      return {
        ...r,
        radius,
        strength: Math.pow(1 - (age * 1000) / RIPPLE_LIFE_MS, 2),
        // Points outside this band can't be near the front, so they skip the angle lookup.
        near: radius * r.min - 3 * RIPPLE_WIDTH,
        far: radius * r.max + 3 * RIPPLE_WIDTH,
      };
    });
    const twoW2 = 2 * RIPPLE_WIDTH * RIPPLE_WIDTH;
    const ink = getComputedStyle(this.canvas).color;
    const step = 2;
    const limit = width * this.reveal;
    const pressR2 = 2 * opt.pressRadius * opt.pressRadius;
    const top: number[] = [];
    const bottom: number[] = [];

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = ink;

    // Tighter line spacing on small plates keeps letter edges crisp.
    const gap = opt.gap * Math.min(1, Math.max(0.75, width / 1000));
    for (let y0 = gap * 0.75; y0 < height + opt.amp; y0 += gap) {
      top.length = 0;
      bottom.length = 0;
      for (let x = 0; x <= limit + step; x += step) {
        let drape = 0;
        for (const wv of this.waves) drape += Math.sin(x * wv.freq + y0 * wv.tilt * 40 + wv.phase) * wv.amp;
        const m = this.sample(x, y0);
        let bump = 0;
        if (press.k > 0.01) {
          const dx = x - press.x;
          const dy = y0 - press.y;
          bump += press.k * Math.exp(-(dx * dx + dy * dy) / pressR2);
        }
        for (const r of ripples) {
          const dx = x - r.x;
          const dy = y0 - r.y;
          const dist = Math.hypot(dx, dy);
          if (dist < r.near || dist > r.far) continue;
          const front = r.profile ? r.radius * sampleProfile(r.profile, Math.atan2(dy, dx)) : r.radius;
          const d = dist - front;
          bump += r.strength * Math.exp(-(d * d) / twoW2);
        }
        bump = Math.min(1.4, bump);
        const y = y0 + drape * 0.25 - m * opt.amp - bump * opt.lift;
        const w = opt.base + m * opt.thick + bump * opt.base * 1.6;
        top.push(x, y - w / 2);
        bottom.push(x, y + w / 2);
      }
      ctx.beginPath();
      ctx.moveTo(top[0], top[1]);
      for (let i = 2; i < top.length; i += 2) ctx.lineTo(top[i], top[i + 1]);
      for (let i = bottom.length - 2; i >= 0; i -= 2) ctx.lineTo(bottom[i], bottom[i + 1]);
      ctx.closePath();
      ctx.fill();
    }
  }
}
