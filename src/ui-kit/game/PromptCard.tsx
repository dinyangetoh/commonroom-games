"use client";

import { useEffect } from "react";
import { Volume2 } from "lucide-react";
import { speakText } from "@/lib/speech";

/** The round's question, with a speaker button. Spoken automatically when `speak` is on. */
export function PromptCard({
  text,
  speak = false,
  speakKey,
  accentClass = "bg-a-ooo text-on-accent",
  variant = "phone",
}: {
  text: string;
  speak?: boolean;
  /** Changes when the prompt should be spoken again (e.g. a new round) */
  speakKey?: string | number;
  accentClass?: string;
  variant?: "phone" | "tv";
}) {
  useEffect(() => {
    if (speak) speakText(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speak, speakKey]);
  const tv = variant === "tv";
  return (
    <div className={`sb-card flex items-center ${tv ? "gap-6 px-6 py-4" : "gap-3 p-3"}`}>
      <button
        type="button"
        onClick={() => speakText(text)}
        aria-label="Say it again"
        className={`sb-tile flex shrink-0 items-center justify-center rounded-full ${accentClass} ${tv ? "h-24 w-24" : "h-16 w-16"}`}
      >
        <Volume2 className={tv ? "h-12 w-12" : "h-8 w-8"} />
      </button>
      <p className={`font-display font-bold leading-tight ${tv ? "text-[64px]" : "text-2xl"}`}>{text}</p>
    </div>
  );
}
