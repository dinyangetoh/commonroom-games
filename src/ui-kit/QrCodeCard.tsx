"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import Link from "next/link";
import { Check, Copy, Monitor, Share2 } from "lucide-react";
import { ROOM_NAME } from "@/lib/brand";

/**
 * Three ways in: the room code, an invite link (copy or share), and a QR code to scan.
 * Used in the host's lobby; the TV shows the same three, bigger.
 */
export function InvitePanel({ code, showTvLink = true }: { code: string; showTvLink?: boolean }) {
  const [joinUrl, setJoinUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(true);

  useEffect(() => {
    setJoinUrl(`${window.location.origin}/j/${code}`);
  }, [code]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is on screen to copy by hand
    }
  };

  const shareLink = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `Join ${ROOM_NAME}`, text: `Come and play! Room code ${code}`, url: joinUrl });
        return;
      } catch {
        // cancelled
      }
    }
    void copyLink();
  };

  return (
    <section className="sb-card flex flex-col gap-3 p-4" aria-label="Invite people" data-testid="invite-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-display text-lg font-bold">Invite people</p>
        <button type="button" className="min-h-11 text-sm font-bold text-muted underline" onClick={() => setShowQr((v) => !v)}>
          {showQr ? "Hide QR" : "Show QR"}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {showQr && <JoinQr code={code} size={132} />}
        <div className="flex min-w-[180px] flex-1 flex-col gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Room code</p>
            <p className="font-display text-[34px] font-extrabold leading-none tracking-[0.15em]" data-testid="room-code">
              {code}
            </p>
          </div>
          <p className="break-all font-mono text-xs text-muted" data-testid="invite-link">
            {joinUrl.replace(/^https?:\/\//, "")}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void copyLink()} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-line bg-inverse px-4 text-sm font-bold text-on-inverse">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy link"}
            </button>
            <button type="button" onClick={() => void shareLink()} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-line bg-card px-4 text-sm font-bold">
              <Share2 className="h-4 w-4" /> Share
            </button>
          </div>
        </div>
      </div>
      <p className="text-sm text-muted">
        Scan the QR code, open the link, or type the code on the home page.
        {showTvLink && (
          <>
            {" "}
            <Link href={`/tv/${code}`} target="_blank" className="inline-flex items-center gap-1 font-bold text-ink underline">
              <Monitor className="h-3.5 w-3.5" /> Open the TV screen
            </Link>
          </>
        )}
      </p>
    </section>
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
