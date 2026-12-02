"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import Link from "next/link";
import { Check, Copy, Monitor, Share2 } from "lucide-react";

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
      color: { dark: "#1C1936", light: "#FFFFFF" },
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
          title: `Join my WordShift room (${code})`,
          text: `Come play WordShift! Room code: ${code}`,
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
          : "border-[#E8E0D2] bg-white text-[#1C1936]"
      }`}
    >
      <div className="text-xs font-extrabold uppercase tracking-widest opacity-70">
        Room Code
      </div>

      <div className="flex items-center gap-2">
        {code.split("").map((ch, idx) => (
          <span
            key={idx}
            className="font-display inline-flex h-13 w-12 items-center justify-center rounded-2xl bg-[#1C1936] text-2xl font-bold text-[#FAF7F0] tile-bevel"
          >
            {ch}
          </span>
        ))}
      </div>

      {qrDataUrl && (
        <div className="rounded-2xl bg-white p-2.5 shadow-sm border border-[#EAE2D4]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrDataUrl}
            alt={`QR code to join room ${code}`}
            className="h-36 w-36"
          />
        </div>
      )}

      <p className={`text-xs ${dark ? "text-slate-300" : "text-[#5C5876]"}`}>
        Scan QR or share <span className="font-mono font-bold">/j/{code}</span>
      </p>

      <div className="flex flex-wrap items-center justify-center gap-2 w-full">
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE5A3B] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#DC4B2D] transition"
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
              : "border-[#DED5C5] bg-[#FAF7F0] text-[#1C1936] hover:bg-[#EFE8DB]"
          }`}
        >
          <Share2 className="h-3.5 w-3.5" />
          Share
        </button>

        {showTvButton && (
          <Link
            href={`/tv/${code}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#0F766E]/40 bg-[#0F766E]/10 px-3.5 py-2 text-xs font-bold text-[#0F766E] hover:bg-[#0F766E]/20 transition"
          >
            <Monitor className="h-3.5 w-3.5" />
            Open TV Screen
          </Link>
        )}
      </div>
    </div>
  );
}
