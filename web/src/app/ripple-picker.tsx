"use client";

import { useEffect, useRef, useState } from "react";
import {
  MAX_SAVED_SHAPES,
  profileFromOutline,
  profilePath,
  type RippleProfile,
  type SavedShape,
} from "./ripple-shapes";
import styles from "./home.module.css";

export type PickerShape = { id: string; label: string; profile: RippleProfile };

function ShapeIcon({ profile, size = 18 }: { profile: RippleProfile; size?: number }) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <path d={profilePath(profile, size, 1.5)} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

export function RipplePicker({
  shapes,
  selectedId,
  onSelect,
  saved,
  onSave,
  onDelete,
}: {
  shapes: readonly PickerShape[];
  selectedId: string;
  onSelect: (id: string) => void;
  saved: readonly SavedShape[];
  onSave: (profile: RippleProfile) => void;
  onDelete: (id: string) => void;
}) {
  const [drawing, setDrawing] = useState(false);
  return (
    <div className={styles.picker}>
      <span className={styles.lab}>Ripple</span>
      <div className={styles.shapes} role="group" aria-label="Ripple shape">
        {shapes.map((shape) => (
          <button
            key={shape.id}
            type="button"
            className={styles.shapeButton}
            aria-pressed={shape.id === selectedId}
            aria-label={shape.label}
            title={shape.label}
            onClick={() => onSelect(shape.id)}
          >
            <ShapeIcon profile={shape.profile} />
          </button>
        ))}
        <button type="button" className={`${styles.drawButton} ${styles.lab}`} onClick={() => setDrawing(true)}>
          Draw your own
        </button>
      </div>
      {drawing ? (
        <DrawShapeDialog saved={saved} onSave={onSave} onDelete={onDelete} onClose={() => setDrawing(false)} />
      ) : null}
    </div>
  );
}

const PAD = 280; // drawing pad size, CSS px
const MIN_SPAN = 40; // smallest shape we accept, CSS px

type Point = readonly [number, number];

function DrawShapeDialog({
  saved,
  onSave,
  onDelete,
  onClose,
}: {
  saved: readonly SavedShape[];
  onSave: (profile: RippleProfile) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointsRef = useRef<Point[]>([]);
  const [profile, setProfile] = useState<RippleProfile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const full = saved.length >= MAX_SAVED_SHAPES;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Unmounting removes the dialog from the top layer, so there is no close()
    // in cleanup: calling it would fire onClose and close the dialog for good
    // when React re-runs this effect.
    if (!dialog.open) dialog.showModal();
    const canvas = canvasRef.current;
    if (canvas) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = PAD * dpr;
      canvas.height = PAD * dpr;
      canvas.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }, []);

  const redraw = (closed: boolean) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const pts = pointsRef.current;
    ctx.clearRect(0, 0, PAD, PAD);
    if (pts.length < 2) return;
    ctx.strokeStyle = getComputedStyle(canvas).color;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
    if (closed) ctx.closePath();
    ctx.stroke();
  };

  const at = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * PAD, ((e.clientY - r.top) / r.height) * PAD];
  };

  const finish = () => {
    const pts = pointsRef.current;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const span = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const result = pts.length >= 8 && span >= MIN_SPAN ? profileFromOutline(pts) : null;
    if (!result) {
      setProfile(null);
      setProblem("Draw a bigger closed shape. The ends join up automatically.");
      redraw(false);
      return;
    }
    setProfile(result);
    setProblem(null);
    redraw(true);
  };

  const clear = () => {
    pointsRef.current = [];
    setProfile(null);
    setProblem(null);
    redraw(false);
  };

  return (
    <dialog ref={dialogRef} className={styles.dialog} onClose={onClose} aria-labelledby="draw-ripple-title">
      <div className={styles.dialogHead}>
        <h2 id="draw-ripple-title">Draw a ripple</h2>
        <button type="button" className={styles.lab} onClick={onClose}>
          Close
        </button>
      </div>
      <p className={styles.dialogNote}>
        Draw one closed shape. Clicks on the plate will send ripples in that shape. It is saved in this browser only.
      </p>
      <div className={styles.padRow}>
        <canvas
          ref={canvasRef}
          className={styles.pad}
          aria-label="Drawing pad"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pointsRef.current = [at(e)];
            setProfile(null);
            setProblem(null);
            redraw(false);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const p = at(e);
            const last = pointsRef.current[pointsRef.current.length - 1];
            if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 2) return;
            pointsRef.current.push(p);
            redraw(false);
          }}
          onPointerUp={finish}
        />
        <div className={styles.preview}>
          <span className={styles.lab}>Ripple preview</span>
          <div className={styles.previewBox}>{profile ? <ShapeIcon profile={profile} size={72} /> : null}</div>
        </div>
      </div>
      <p className={styles.problem} role="status">
        {problem ?? (full ? `You have ${MAX_SAVED_SHAPES} shapes saved. Delete one to save another.` : "")}
      </p>
      <div className={styles.dialogActions}>
        <button type="button" className={styles.lab} onClick={clear}>
          Clear
        </button>
        <button
          type="button"
          className={`${styles.lab} ${styles.primary}`}
          disabled={!profile || full}
          onClick={() => {
            if (!profile) return;
            onSave(profile);
            onClose();
          }}
        >
          Save shape
        </button>
      </div>
      {saved.length > 0 ? (
        <div className={styles.savedList}>
          <span className={styles.lab}>Your shapes</span>
          <ul>
            {saved.map((shape, i) => (
              <li key={shape.id}>
                <ShapeIcon profile={shape.profile} size={28} />
                <button type="button" className={styles.lab} onClick={() => onDelete(shape.id)} aria-label={`Delete your shape ${i + 1}`}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </dialog>
  );
}
