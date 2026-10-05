"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { toast } from "@/components/ui/Toast";

/**
 * Speak instead of typing. Uses the browser's own speech-to-text (Chrome on Android and desktop,
 * Safari on iPhone). Tap to start, tap again to stop; words are added to the answer as you speak.
 * The browser (Google or Apple) turns speech into text; Providia never receives or keeps recordings.
 * Renders nothing where the browser can't do it (the phone keyboard's own mic still works there).
 */
type Rec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecCtor = new () => Rec;

function ctor(): RecCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function VoiceButton({ onText, onInterim, className, label = "Speak your answer" }: { onText: (text: string) => void; onInterim?: (text: string) => void; className?: string; label?: string }) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Rec | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setSupported(Boolean(ctor())), 0);
    return () => {
      clearTimeout(t);
      rec.current?.stop();
    };
  }, []);

  if (!supported) return null;

  const start = () => {
    const C = ctor();
    if (!C) return;
    const r = new C();
    r.lang = navigator.language?.startsWith("en") ? navigator.language : "en-NG";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]!;
        const text = res[0].transcript.trim();
        if (!text) continue;
        if (res.isFinal) onText(text);
        else interim += `${text} `;
      }
      onInterim?.(interim.trim());
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("Allow the microphone for providia.app in your browser settings to speak your answers.", { tone: "info" });
      else if (e.error !== "aborted" && e.error !== "no-speech") toast("Voice stopped. Tap the mic to try again, or type.", { tone: "info" });
    };
    r.onend = () => {
      setListening(false);
      onInterim?.("");
    };
    rec.current = r;
    try {
      r.start();
      haptic("tap");
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <button
      type="button"
      aria-label={listening ? "Stop listening" : label}
      aria-pressed={listening}
      onClick={() => (listening ? rec.current?.stop() : start())}
      className={cn(
        "relative grid size-11 shrink-0 place-items-center rounded-full transition-colors",
        listening ? "bg-danger text-white" : "text-ink-2 hover:bg-surface-2",
        className,
      )}
    >
      {listening && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-danger/40" />}
      {listening ? <Square aria-hidden className="relative size-4" fill="currentColor" /> : <Mic aria-hidden className="size-5" strokeWidth={1.8} />}
    </button>
  );
}

/** Joins spoken text onto what's already typed, with sensible spacing and a capital at sentence starts. */
export function appendSpoken(current: string, spoken: string): string {
  const s = spoken.trim();
  if (!s) return current;
  const base = current.trimEnd();
  const needsCap = !base || /[.!?]$/.test(base);
  const piece = needsCap ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  return base ? `${base} ${piece}` : piece;
}
