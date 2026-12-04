"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";

interface StrokePoint {
  x: number;
  y: number;
}

interface DrawPrediction {
  letter: string;
  confidence: number;
}

interface DrawPadProps {
  onPickLetter: (letter: string, isConfidentAuto?: boolean) => void;
  autoSubmitIfConfident?: boolean;
  disabled?: boolean;
}

const GRID = 24;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

let templateCache: Map<string, Float32Array[]> | null = null;

function blurAndNormalize(ctx: CanvasRenderingContext2D): Float32Array {
  const img = ctx.getImageData(0, 0, GRID, GRID).data;
  const raw = new Float32Array(GRID * GRID);
  for (let i = 0; i < GRID * GRID; i++) {
    raw[i] = img[i * 4 + 3] / 255; // alpha channel
  }

  // Light 3x3 box blur so slight positional offset in handwriting matches cleanly
  const blurred = new Float32Array(GRID * GRID);
  let normSq = 0;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < GRID && ny >= 0 && ny < GRID) {
            sum += raw[ny * GRID + nx];
            count++;
          }
        }
      }
      const val = sum / count;
      blurred[y * GRID + x] = val;
      normSq += val * val;
    }
  }

  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < blurred.length; i++) {
    blurred[i] /= norm;
  }
  return blurred;
}

function renderGlyphTemplate(ch: string, font: string): Float32Array {
  const off = document.createElement("canvas");
  off.width = 64;
  off.height = 64;
  const octx = off.getContext("2d")!;
  octx.clearRect(0, 0, 64, 64);
  octx.fillStyle = "#000";
  octx.font = font;
  octx.textAlign = "center";
  octx.textBaseline = "middle";
  octx.fillText(ch, 32, 34);

  // Bounding-box crop & center onto GRID x GRID
  const data = octx.getImageData(0, 0, 64, 64).data;
  let minX = 64, minY = 64, maxX = 0, maxY = 0;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      if (data[(y * 64 + x) * 4 + 3] > 30) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const small = document.createElement("canvas");
  small.width = GRID;
  small.height = GRID;
  const sctx = small.getContext("2d")!;
  sctx.clearRect(0, 0, GRID, GRID);
  const w = Math.max(1, maxX - minX + 1);
  const h = Math.max(1, maxY - minY + 1);
  const scale = Math.min((GRID - 4) / w, (GRID - 4) / h);
  const dw = w * scale;
  const dh = h * scale;
  sctx.drawImage(off, minX, minY, w, h, (GRID - dw) / 2, (GRID - dh) / 2, dw, dh);
  return blurAndNormalize(sctx);
}

function getTemplates(): Map<string, Float32Array[]> {
  if (templateCache) return templateCache;
  const map = new Map<string, Float32Array[]>();
  const fonts = [
    "600 48px system-ui, -apple-system, sans-serif",
    "500 48px ui-rounded, sans-serif",
  ];
  for (const letter of ALPHABET) {
    const vecs: Float32Array[] = [];
    for (const font of fonts) {
      vecs.push(renderGlyphTemplate(letter, font));
      vecs.push(renderGlyphTemplate(letter.toLowerCase(), font));
    }
    map.set(letter, vecs);
  }
  templateCache = map;
  return map;
}

function classifyStrokes(strokes: StrokePoint[][]): DrawPrediction[] {
  const allPts = strokes.flat();
  if (allPts.length < 3) return [];

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of allPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const w = Math.max(12, maxX - minX);
  const h = Math.max(12, maxY - minY);
  const small = document.createElement("canvas");
  small.width = GRID;
  small.height = GRID;
  const ctx = small.getContext("2d")!;
  ctx.clearRect(0, 0, GRID, GRID);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const scale = Math.min((GRID - 4) / w, (GRID - 4) / h);
  const ox = (GRID - w * scale) / 2 - minX * scale;
  const oy = (GRID - h * scale) / 2 - minY * scale;

  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    ctx.beginPath();
    ctx.moveTo(stroke[0].x * scale + ox, stroke[0].y * scale + oy);
    for (let i = 1; i < stroke.length; i++) {
      ctx.lineTo(stroke[i].x * scale + ox, stroke[i].y * scale + oy);
    }
    ctx.stroke();
  }

  const inputVec = blurAndNormalize(ctx);
  const templates = getTemplates();
  const scores: DrawPrediction[] = [];

  for (const [letter, vecs] of templates.entries()) {
    let best = 0;
    for (const tVec of vecs) {
      let dot = 0;
      for (let i = 0; i < inputVec.length; i++) {
        dot += inputVec[i] * tVec[i];
      }
      if (dot > best) best = dot;
    }
    scores.push({ letter, confidence: best });
  }

  scores.sort((a, b) => b.confidence - a.confidence);
  return scores.slice(0, 3);
}

export function DrawPad({
  onPickLetter,
  autoSubmitIfConfident = false,
  disabled = false,
}: DrawPadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [strokes, setStrokes] = useState<StrokePoint[][]>([]);
  const drawingRef = useRef(false);
  const currentStrokeRef = useRef<StrokePoint[]>([]);
  const [predictions, setPredictions] = useState<DrawPrediction[]>([]);

  const redraw = useCallback((allStrokes: StrokePoint[][]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Theme colours, read at draw time so Light and Dark both work
    const css = getComputedStyle(canvas);
    const guide = css.getPropertyValue("--track").trim() || "#D9CCB5";
    const ink = css.getPropertyValue("--ink").trim() || "#2E2420";

    // Subtle ruled guide lines
    ctx.strokeStyle = guide;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(16, canvas.height * 0.25);
    ctx.lineTo(canvas.width - 16, canvas.height * 0.25);
    ctx.moveTo(16, canvas.height * 0.75);
    ctx.lineTo(canvas.width - 16, canvas.height * 0.75);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const stroke of allStrokes) {
      if (stroke.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (let i = 1; i < stroke.length; i++) {
        ctx.lineTo(stroke[i].x, stroke[i].y);
      }
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    redraw(strokes);
  }, [strokes, redraw]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = e.currentTarget.width / rect.width;
    const scaleY = e.currentTarget.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    currentStrokeRef.current = [pt];
    redraw([...strokes, currentStrokeRef.current]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) return;
    const pt = getPoint(e);
    currentStrokeRef.current.push(pt);
    redraw([...strokes, currentStrokeRef.current]);
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const nextStrokes = [...strokes, currentStrokeRef.current];
    currentStrokeRef.current = [];
    setStrokes(nextStrokes);
    const top3 = classifyStrokes(nextStrokes);
    setPredictions(top3);

    if (
      autoSubmitIfConfident &&
      top3[0] &&
      top3[0].confidence >= 0.76 &&
      (!top3[1] || top3[0].confidence - top3[1].confidence >= 0.08)
    ) {
      onPickLetter(top3[0].letter, true);
    }
  };

  const clearPad = () => {
    setStrokes([]);
    setPredictions([]);
  };

  const undoStroke = () => {
    const next = strokes.slice(0, -1);
    setStrokes(next);
    setPredictions(next.length > 0 ? classifyStrokes(next) : []);
  };

  const handleSelectPrediction = (letter: string) => {
    onPickLetter(letter, false);
    clearPad();
  };

  return (
    <div className="space-y-3">
      <div className="relative mx-auto w-full max-w-[260px]">
        <canvas
          ref={canvasRef}
          width={260}
          height={180}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-[160px] rounded-2xl border-2 border-dashed border-dash bg-card touch-none cursor-crosshair shadow-inner"
        />
        {strokes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm font-semibold text-[#A099B0]">
            Draw one letter here (A–Z)
          </div>
        )}
        <div className="absolute top-2 right-2 flex gap-1">
          <button
            type="button"
            onClick={undoStroke}
            disabled={strokes.length === 0}
            className="rounded-lg bg-page p-1.5 text-muted border border-track hover:bg-chip disabled:opacity-35"
            title="Undo stroke"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={clearPad}
            disabled={strokes.length === 0}
            className="rounded-lg bg-page p-1.5 text-muted border border-track hover:bg-chip disabled:opacity-35"
            title="Clear pad"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Top 3 on-device predictions: e.g. G · C · Q */}
      <div className="flex items-center justify-center gap-2 min-h-[44px]">
        {predictions.length > 0 ? (
          <>
            <span className="text-xs font-bold text-muted">Did you write:</span>
            {predictions.map((pred, idx) => (
              <button
                key={pred.letter}
                type="button"
                onClick={() => handleSelectPrediction(pred.letter)}
                className={`font-display h-11 min-w-[48px] rounded-xl px-3 text-xl font-bold transition active:translate-y-0.5 ${
                  idx === 0
                    ? "bg-a-ws text-on-accent tile-bevel-active"
                    : "bg-card text-ink border-2 border-track hover:border-a-ws"
                }`}
              >
                {pred.letter}
              </button>
            ))}
          </>
        ) : (
          <span className="text-xs text-faint">
            On-device letter reader — capitals or lowercase both work!
          </span>
        )}
      </div>
    </div>
  );
}
