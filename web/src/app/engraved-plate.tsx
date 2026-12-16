"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Engraving, type EngravingOptions, type PaintMask } from "./engraving";
import { RipplePicker, type PickerShape } from "./ripple-picker";
import { PRESET_SHAPES, savedShapesStore, type RippleProfile } from "./ripple-shapes";
import styles from "./home.module.css";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(REDUCED_MOTION);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}

function fontReady(font: string): Promise<unknown> {
  if (!document.fonts) return Promise.resolve();
  return document.fonts.load(font).then(() => document.fonts.ready);
}

/**
 * Owns one Engraving on a canvas: engraves once `font` has loaded, re-engraves
 * on resize and whenever `seed` or `paintMask` changes, and forwards pointer
 * presses and clicks from the canvas's parent element. Clicks ripple in the
 * shape held by `rippleProfile` (a circle when it is empty).
 */
function useEngraving(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  paintMask: PaintMask,
  options: EngravingOptions,
  seed: number,
  animate: boolean,
  font: string,
  rippleProfile?: React.RefObject<RippleProfile | null>,
): React.RefObject<Engraving | null> {
  const reduced = useReducedMotion();
  const engravingRef = useRef<Engraving | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;

    const engraving = new Engraving(canvas, paintMask, options, reduced);
    engravingRef.current = engraving;
    let disposed = false;
    let ready = false;

    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      engraving.pressAt(...local(e));
    };
    const onLeave = () => engraving.release();
    const onDown = (e: PointerEvent) => {
      if ((e.target as Element).closest("a, button")) return;
      engraving.rippleAt(...local(e), rippleProfile?.current ?? null);
    };
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerleave", onLeave);
    host.addEventListener("pointerdown", onDown);

    let resizeTimer = 0;
    const observer = new ResizeObserver(() => {
      if (!ready) return;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => engraving.engrave(seed, false), 120);
    });

    fontReady(font).then(() => {
      if (disposed) return;
      engraving.engrave(seed, animate);
      ready = true;
      observer.observe(canvas);
    });

    return () => {
      disposed = true;
      window.clearTimeout(resizeTimer);
      observer.disconnect();
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("pointerdown", onDown);
      engraving.dispose();
      engravingRef.current = null;
    };
  }, [canvasRef, paintMask, options, seed, animate, font, reduced, rippleProfile]);

  return engravingRef;
}

const HERO_OPTIONS: EngravingOptions = {
  gap: 4,
  amp: 3,
  base: 0.5,
  thick: 2.9,
  downsample: 2,
  blur: 1,
  drape: 3,
  pressRadius: 90,
  lift: 9,
  rippleSpeed: 520,
};

const WORK_OPTIONS: EngravingOptions = {
  gap: 4.2,
  amp: 6,
  base: 0.45,
  thick: 1.5,
  downsample: 2,
  blur: 2,
  drape: 2.2,
  pressRadius: 34,
  lift: 5,
  rippleSpeed: 220,
};

/** Seeds the fabric drape. Fixed so every visit shows the same plate. */
const HERO_SEED = 417;


export function HeroPlate({
  name,
  fontFamily,
  children,
}: {
  name: string;
  fontFamily: string;
  children: React.ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const font = `800 100px ${fontFamily}`;

  const paint = useMemo<PaintMask>(
    () => (o, W, H) => {
      const narrow = W < 560;
      const lines = narrow ? name.split(" ") : [name];
      o.font = font;
      o.textBaseline = "alphabetic";
      o.textAlign = "center";
      const widest = Math.max(...lines.map((l) => o.measureText(l).width));
      const size = Math.min((100 * W * (narrow ? 0.84 : 0.86)) / widest, H * (narrow ? 0.3 : 0.42));
      o.font = `800 ${size}px ${fontFamily}`;
      const lineHeight = size * 0.92;
      const startY = H / 2 - ((lines.length - 1) * lineHeight) / 2 + size * 0.3;
      lines.forEach((l, i) => o.fillText(l, W / 2, startY + i * lineHeight));
    },
    [name, font, fontFamily],
  );

  const saved = useSyncExternalStore(
    savedShapesStore.subscribe,
    savedShapesStore.getSnapshot,
    savedShapesStore.getServerSnapshot,
  );
  const shapes = useMemo<PickerShape[]>(
    () => [...PRESET_SHAPES, ...saved.map((s, i) => ({ id: s.id, label: `Your shape ${i + 1}`, profile: s.profile }))],
    [saved],
  );
  const [selectedId, setSelectedId] = useState(PRESET_SHAPES[0].id);
  const selected = shapes.find((s) => s.id === selectedId) ?? PRESET_SHAPES[0];

  const profileRef = useRef<RippleProfile | null>(null);
  useEffect(() => {
    profileRef.current = selected.id === "circle" ? null : selected.profile;
  }, [selected]);

  const engravingRef = useEngraving(canvasRef, paint, HERO_OPTIONS, HERO_SEED, true, font, profileRef);

  /** Shows off a shape by rippling it from the middle of the plate. */
  const demo = (profile: RippleProfile) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    engravingRef.current?.rippleAt(canvas.clientWidth / 2, canvas.clientHeight / 2, profile);
  };

  return (
    <div className={styles.plateWrap}>
      <div className={styles.plate}>
        <canvas ref={canvasRef} className={styles.plateCanvas} aria-hidden="true" />
        {children}
        <div className={`${styles.corner} ${styles.br} ${styles.lab}`}>
          <span className={styles.hint}>
            <span className={styles.hintHover}>Hover or click the plate</span>
            <span className={styles.hintTouch}>Tap the plate</span>
          </span>
        </div>
      </div>
      <RipplePicker
        shapes={shapes}
        selectedId={selected.id}
        onSelect={(id) => {
          setSelectedId(id);
          const shape = shapes.find((s) => s.id === id);
          if (shape) demo(shape.profile);
        }}
        saved={saved}
        onSave={(profile) => {
          const id = `custom-${Date.now().toString(36)}`;
          savedShapesStore.write([...saved, { id, profile }]);
          setSelectedId(id);
          demo(profile);
        }}
        onDelete={(id) => savedShapesStore.write(saved.filter((s) => s.id !== id))}
      />
    </div>
  );
}

export type Glyph = "book" | "hourglass" | "arch" | "fall" | "braces";

function paintGlyph(glyph: Glyph, fontFamily: string): PaintMask {
  return (o, W, H) => {
    switch (glyph) {
      case "book": {
        const cx = W / 2, cy = H * 0.52, s = W * 0.34;
        o.beginPath();
        o.moveTo(cx, cy - s * 0.55);
        o.quadraticCurveTo(cx - s * 0.6, cy - s * 0.8, cx - s * 1.1, cy - s * 0.5);
        o.lineTo(cx - s * 1.1, cy + s * 0.55);
        o.quadraticCurveTo(cx - s * 0.6, cy + s * 0.25, cx, cy + s * 0.5);
        o.quadraticCurveTo(cx + s * 0.6, cy + s * 0.25, cx + s * 1.1, cy + s * 0.55);
        o.lineTo(cx + s * 1.1, cy - s * 0.5);
        o.quadraticCurveTo(cx + s * 0.6, cy - s * 0.8, cx, cy - s * 0.55);
        o.fill();
        return;
      }
      case "hourglass": {
        const cx = W / 2, cy = H / 2, s = W * 0.3;
        o.fillRect(cx - s, cy - s * 1.55, s * 2, s * 0.16);
        o.fillRect(cx - s, cy + s * 1.4, s * 2, s * 0.16);
        o.beginPath();
        o.moveTo(cx - s * 0.82, cy - s * 1.38);
        o.lineTo(cx + s * 0.82, cy - s * 1.38);
        o.quadraticCurveTo(cx + s * 0.7, cy - s * 0.3, cx + s * 0.1, cy);
        o.quadraticCurveTo(cx + s * 0.7, cy + s * 0.3, cx + s * 0.82, cy + s * 1.38);
        o.lineTo(cx - s * 0.82, cy + s * 1.38);
        o.quadraticCurveTo(cx - s * 0.7, cy + s * 0.3, cx - s * 0.1, cy);
        o.quadraticCurveTo(cx - s * 0.7, cy - s * 0.3, cx - s * 0.82, cy - s * 1.38);
        o.fill();
        return;
      }
      case "arch": {
        const cx = W / 2, by = H * 0.82, s = W * 0.3;
        o.beginPath();
        o.moveTo(cx - s, by);
        o.lineTo(cx - s, by - s * 1.4);
        o.arc(cx, by - s * 1.4, s, Math.PI, 0);
        o.lineTo(cx + s, by);
        o.closePath();
        o.fill();
        o.globalCompositeOperation = "destination-out";
        o.beginPath();
        o.moveTo(cx - s * 0.55, by);
        o.lineTo(cx - s * 0.55, by - s * 1.3);
        o.arc(cx, by - s * 1.3, s * 0.55, Math.PI, 0);
        o.lineTo(cx + s * 0.55, by);
        o.fill();
        o.globalCompositeOperation = "source-over";
        return;
      }
      case "fall": {
        const s = W * 0.3;
        o.fillRect(0, H * 0.3, W * 0.42, s * 0.2);
        o.fillRect(W * 0.62, H * 0.3, W, s * 0.2);
        o.fillRect(0, H * 0.72, W * 0.22, s * 0.2);
        o.fillRect(W * 0.44, H * 0.72, W, s * 0.2);
        o.beginPath();
        o.arc(W * 0.52, H * 0.5, s * 0.32, 0, Math.PI * 2);
        o.fill();
        return;
      }
      case "braces": {
        o.font = `400 ${W * 0.62}px ${fontFamily}`;
        o.textAlign = "center";
        o.textBaseline = "middle";
        o.fillText("{ }", W / 2, H * 0.5);
        return;
      }
    }
  };
}

export function WorkPlate({ glyph, index, fontFamily }: { glyph: Glyph; index: number; fontFamily: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paint = useMemo(() => paintGlyph(glyph, fontFamily), [glyph, fontFamily]);
  useEngraving(canvasRef, paint, WORK_OPTIONS, 2919 + index, false, `400 40px ${fontFamily}`);
  return <canvas ref={canvasRef} className={styles.workCanvas} aria-hidden="true" />;
}
