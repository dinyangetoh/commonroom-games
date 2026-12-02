"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import Link from "next/link";
import { Check, Copy, Monitor, Share2 } from "lucide-react";
import { ROOM_NAME } from "@/lib/brand";

interface QrCodeCardProps {
  code: string;
  dark?: boolean;
  showTvButton?: boolean;
}

export function QrCodeCard({ code, dark = false, showTvButton = true }: QrCodeCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [joinUrl, setJoinUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/j/${code}`;
    setJoinUrl(url);
    QRCode.toDataURL(url, {
      width: 220,
      margin: 2,
      color: { dark: "#2E2420", light: "#FFFCF5" },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [code]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback ignored
    }
  };

  const shareLink = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Join ${ROOM_NAME} (${code})`,
          text: `Come and play! Room code: ${code}`,
          url: joinUrl,
        });
        return;
      } catch {
        // user cancelled
      }
    }
    copyLink();
  };

  return (
    <div
      className={`rounded-3xl border p-5 flex flex-col items-center text-center gap-3 ${
        dark
          ? "border-slate-700 bg-slate-900/90 text-white"
          : "border-track bg-card text-ink"
      }`}
    >
      <div className="text-xs font-extrabold uppercase tracking-widest opacity-70">
        Room Code
      </div>

      <div className="flex items-center gap-2">
        {code.split("").map((ch, idx) => (
          <span
            key={idx}
            className="font-display inline-flex h-13 w-12 items-center justify-center rounded-2xl bg-inverse text-2xl font-bold text-on-inverse tile-bevel"
          >
            {ch}
          </span>
        ))}
      </div>

      {qrDataUrl && (
        <div className="rounded-2xl bg-card p-2.5 shadow-sm border border-track">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrDataUrl}
            alt={`QR code to join room ${code}`}
            className="h-36 w-36"
          />
        </div>
      )}

      <p className={`text-xs ${dark ? "text-slate-300" : "text-muted"}`}>
        Scan QR or share <span className="font-mono font-bold">/j/{code}</span>
      </p>

      <div className="flex flex-wrap items-center justify-center gap-2 w-full">
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex items-center gap-1.5 rounded-xl bg-a-ws px-3.5 py-2 text-xs font-bold text-on-accent hover:bg-a-ws transition"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Link copied!" : "Copy invite link"}
        </button>

        <button
          type="button"
          onClick={shareLink}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
            dark
              ? "border-slate-600 bg-slate-800 text-white hover:bg-slate-700"
              : "border-track bg-page text-ink hover:bg-chip"
          }`}
        >
          <Share2 className="h-3.5 w-3.5" />
          Share
        </button>

        {showTvButton && (
          <Link
            href={`/tv/${code}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-a-ooo/40 bg-a-ooo/10 px-3.5 py-2 text-xs font-bold text-a-ooo hover:bg-a-ooo/20 transition"
          >
            <Monitor className="h-3.5 w-3.5" />
            Open TV Screen
          </Link>
        )}
      </div>
    </div>
  );
}

/** Just the QR code for the join link, on paper (QR codes need a light background). */
export function JoinQr({ code, size = 260 }: { code: string; size?: number }) {
  const [dataUrl, setDataUrl] = useState("");
  useEffect(() => {
    QRCode.toDataURL(`${window.location.origin}/j/${code}`, {
      width: size * 2,
      margin: 1,
      color: { dark: "#2E2420", light: "#FFFCF5" },
    })
      .then(setDataUrl)
      .catch(() => {});
  }, [code, size]);
  return (
    <span
      className="sb-card inline-flex items-center justify-center !bg-[#FFFCF5] p-4"
      style={{ width: size + 32, height: size + 32 }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {dataUrl && <img src={dataUrl} alt={`QR code to join room ${code}`} width={size} height={size} />}
    </span>
  );
}
