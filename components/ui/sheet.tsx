"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A bottom sheet on phones and a centred panel on larger screens, built on the native
 * <dialog> element so focus trapping, Escape and the backdrop come from the browser.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto glass-sheet rounded-t-3xl border border-border p-0 text-text shadow-2xl backdrop:bg-black/60 sm:m-auto sm:max-w-lg sm:rounded-3xl"
    >
      {open && (
        <div className="px-5 pt-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="inline-flex size-11 items-center justify-center rounded-xl text-muted hover:text-text">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
