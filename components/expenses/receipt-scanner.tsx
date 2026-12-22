"use client";

import { Camera, Check, Image as ImageIcon, ScanLine, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatMoney, toCents } from "@/lib/money";
import { parseReceipt, type ReceiptParse } from "@/lib/receipt";
import { readReceiptText, ScanError, type ScanProgress } from "@/lib/receipt-ocr";

export type ScanOutcome = { parse: ReceiptParse; photoUrl: string };

type Props = {
  /** Called with what was read. The photo URL points at the phone's own memory; it is revoked when the scanner goes away. */
  onScanned: (outcome: ScanOutcome) => void;
  /** Called when the person starts over or the sheet closes. */
  onCleared?: () => void;
};

const STAGE_TEXT: Record<ScanProgress["stage"], string> = {
  preparing: "Preparing the photo…",
  loading: "Getting the reader ready (first time only)…",
  reading: "Reading the receipt…",
};

/**
 * "Scan receipt": take or choose a photo, read it on the phone, hand the result to the form.
 * The photo is never uploaded. A plain file input with `capture` opens the camera in iOS Safari and in the home-screen app.
 */
export function ReceiptScanner({ onScanned, onCleared }: Props) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const urlRef = useRef<string | null>(null);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => {
    abortRef.current?.abort();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  async function handle(file: File | undefined) {
    if (!file) return;
    setError(null);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ stage: "preparing", fraction: 0 });
    try {
      const text = await readReceiptText(file, { signal: controller.signal, onProgress: setProgress });
      const parse = parseReceipt(text);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = URL.createObjectURL(file);
      onScanned({ parse, photoUrl: urlRef.current });
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof ScanError ? e.message : "Could not read that receipt. Try again, or type the amount in.");
      onCleared?.();
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setProgress(null);
      }
    }
  }

  function cancel() {
    abortRef.current?.abort();
    abortRef.current = null;
    setProgress(null);
  }

  function pick(ref: React.RefObject<HTMLInputElement | null>) {
    // Reset first so choosing the same photo twice still fires a change.
    if (ref.current) ref.current.value = "";
    ref.current?.click();
  }

  const working = progress !== null;
  const percent = progress && progress.stage === "reading" ? Math.round(progress.fraction * 100) : null;

  return (
    <div className="space-y-2">
      {working ? (
        <div role="status" aria-live="polite" className="space-y-3 rounded-2xl border border-border bg-surface-2 p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              <ScanLine size={18} aria-hidden="true" className="text-accent" />
              {STAGE_TEXT[progress.stage]}
            </p>
            <button type="button" onClick={cancel} className="press inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:text-text">
              <X size={16} aria-hidden="true" /> Cancel
            </button>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-border" aria-hidden="true">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${percent ?? Math.max(6, Math.round(progress.fraction * 100))}%` }} />
          </div>
          <p className="text-xs text-muted">The photo stays on your phone. Nothing is uploaded.</p>
        </div>
      ) : (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <button type="button" onClick={() => pick(cameraRef)} className="press inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-accent/50 bg-accent/10 px-4 font-semibold text-accent">
            <Camera size={20} aria-hidden="true" /> Scan receipt
          </button>
          <button type="button" onClick={() => pick(libraryRef)} className="press inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-4 text-sm font-medium">
            <ImageIcon size={18} aria-hidden="true" /> Photo
          </button>
        </div>
      )}
      {/* capture="environment" opens the back camera directly; the second input lets a person pick a photo they already took. */}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" data-testid="receipt-camera" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void handle(e.target.files?.[0])} />
      <input ref={libraryRef} type="file" accept="image/*" data-testid="receipt-library" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void handle(e.target.files?.[0])} />
      {!working && !error && <p className="text-xs text-muted">Lay the receipt flat in good light and fill the frame. It is read on your phone and the photo is never uploaded.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}

type CheckProps = {
  photoUrl: string;
  parse: ReceiptParse;
  currency: string;
  amount: string;
  confirmed: boolean;
  onPick: (amount: string) => void;
  onConfirm: () => void;
};

/** Shows the photo and the amount that was read, and asks the person to confirm it before it can be saved. */
export function ReceiptCheck({ photoUrl, parse, currency, amount, confirmed, onPick, onConfirm }: CheckProps) {
  const nothingFound = parse.total === null;
  const shown = amount && Number.isFinite(Number(amount)) ? formatMoney(toCents(amount), currency) : "—";
  const options = [...new Set([parse.total, ...parse.alternatives].filter((v): v is string => Boolean(v)))];
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface-2 p-3" data-testid="receipt-check">
      <div className="flex gap-3">
        {/* A local blob: URL of the photo that was just taken. next/image does not apply. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoUrl} alt="The receipt you scanned" className="h-24 w-16 shrink-0 rounded-lg border border-border object-cover" />
        <div className="min-w-0 flex-1">
          {nothingFound ? (
            <p className="text-sm">I couldn&apos;t find a total on this photo. Type the amount in below, or try again in better light.</p>
          ) : confirmed ? (
            <p className="flex items-center gap-2 text-sm font-medium text-good">
              <Check size={18} aria-hidden="true" /> Amount confirmed: {shown}
            </p>
          ) : (
            <>
              <p className="text-xs text-muted">Is this the total on the receipt?</p>
              <p className="text-2xl font-semibold tabular-nums">{shown}</p>
              {parse.confidence === "low" && <p className="mt-1 text-xs text-muted">I wasn&apos;t sure, so this is a guess.</p>}
            </>
          )}
        </div>
      </div>
      {!nothingFound && !confirmed && (
        <>
          {options.length > 1 && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Other totals found on the receipt">
              <span className="text-xs text-muted">Or pick:</span>
              {options.map((v) => (
                <button key={v} type="button" onClick={() => onPick(v)} aria-pressed={v === amount} className={`press h-9 rounded-lg border px-3 text-sm tabular-nums ${v === amount ? "border-accent bg-accent/15 font-semibold" : "border-border bg-bg"}`}>
                  {v}
                </button>
              ))}
            </div>
          )}
          <button type="button" onClick={onConfirm} disabled={!amount} className="press inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 font-semibold text-accent-ink disabled:opacity-60">
            <Check size={18} aria-hidden="true" /> Yes, {shown} is right
          </button>
        </>
      )}
    </div>
  );
}
