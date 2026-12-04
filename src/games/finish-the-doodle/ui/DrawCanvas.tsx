"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, Undo2 } from "lucide-react";
import { DOODLE_COLOURS, type Stroke } from "../protocol";

const SIZES = [{ w: 12, label: "Thin" }, { w: 28, label: "Thick" }] as const;
const MAX_POINTS = 7500;

/**
 * Draw on the starter outline (brief §3.5 DrawCanvas): colours, two brush sizes, undo,
 * start over and "I'm done!". Sends what's there automatically just before time runs out.
 */
export function DrawCanvas({
  outline,
  endsAt,
  onDone,
}: {
  outline: string;
  endsAt: number | null;
  onDone: (strokes: Stroke[]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [colour, setColour] = useState(0);
  const [width, setWidth] = useState<number>(SIZES[0].w);
  const current = useRef<Stroke | null>(null);
  const sent = useRef(false);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;

  const send = useCallback(() => {
    if (sent.current) return;
    sent.current = true;
    onDone(strokesRef.current);
  }, [onDone]);

  // Hand in whatever is drawn just before the clock runs out
  useEffect(() => {
    if (endsAt === null) return;
    const id = setTimeout(send, Math.max(0, endsAt - Date.now() - 800));
    return () => clearTimeout(id);
  }, [endsAt, send]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, 1000, 1000);
    ctx.save();
    ctx.scale(10, 10);
    ctx.setLineDash([2.4, 2]);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = "#9C8B72";
    ctx.lineCap = "round";
    ctx.stroke(new Path2D(outline));
    ctx.restore();
    const all = current.current ? [...strokesRef.current, current.current] : strokesRef.current;
    for (const s of all) {
      ctx.strokeStyle = DOODLE_COLOURS[s.c];
      ctx.lineWidth = s.w;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(s.p[0], s.p[1]);
      for (let i = 2; i + 1 < s.p.length; i += 2) ctx.lineTo(s.p[i], s.p[i + 1]);
      if (s.p.length === 2) ctx.lineTo(s.p[0] + 0.1, s.p[1]);
      ctx.stroke();
    }
  }, [outline]);

  useEffect(redraw, [redraw, strokes]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000))),
      Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000))),
    ];
  };
  const used = strokes.reduce((n, s) => n + s.p.length / 2, 0);

  return (
    <div className="flex flex-col gap-3">
      <canvas
        ref={canvasRef}
        width={1000}
        height={1000}
        className="aspect-square w-full touch-none rounded-[22px] border-[2.5px] border-line"
        style={{ background: "#FFFCF5", boxShadow: "var(--shadow-block)" }}
        aria-label="Drawing area"
        onPointerDown={(e) => {
          if (used > MAX_POINTS || sent.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          current.current = { c: colour, w: width, p: point(e) };
          redraw();
        }}
        onPointerMove={(e) => {
          const s = current.current;
          if (!s || s.p.length > 3000) return;
          const [x, y] = point(e);
          const lx = s.p[s.p.length - 2];
          const ly = s.p[s.p.length - 1];
          if (Math.abs(x - lx) + Math.abs(y - ly) < 6) return;
          s.p.push(x, y);
          redraw();
        }}
        onPointerUp={() => {
          if (current.current && strokes.length < 300) setStrokes((list) => [...list, current.current!]);
          current.current = null;
        }}
        onPointerCancel={() => {
          current.current = null;
          redraw();
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2" role="group" aria-label="Colours">
          {DOODLE_COLOURS.map((c, i) => (
            <button
              key={c}
              type="button"
              aria-label={`Colour ${i + 1}`}
              aria-pressed={colour === i}
              onClick={() => setColour(i)}
              className="h-11 w-11 rounded-full border-[2.5px] border-line"
              style={{ background: c, boxShadow: colour === i ? "0 0 0 3px var(--bg), 0 0 0 6px var(--ink)" : undefined }}
            />
          ))}
        </div>
        <div className="flex gap-2">
          {SIZES.map((s) => (
            <button
              key={s.w}
              type="button"
              aria-pressed={width === s.w}
              onClick={() => setWidth(s.w)}
              className={`min-h-11 rounded-full border-2 border-line px-3 text-sm font-bold ${width === s.w ? "bg-inverse text-on-inverse" : "bg-card"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2.5">
        <button type="button" onClick={() => setStrokes((l) => l.slice(0, -1))} disabled={!strokes.length} className="sb-button min-h-[56px] flex-1 bg-card text-lg text-ink disabled:opacity-40" aria-label="Undo">
          <Undo2 className="h-5 w-5" /> Undo
        </button>
        <button type="button" onClick={() => setStrokes([])} disabled={!strokes.length} className="sb-button min-h-[56px] flex-1 bg-card text-lg text-ink disabled:opacity-40">
          <Eraser className="h-5 w-5" /> Start over
        </button>
      </div>
      <button type="button" onClick={send} className="sb-button min-h-[66px] bg-a-doodle text-[22px] text-on-accent">
        I&apos;m done!
      </button>
    </div>
  );
}
