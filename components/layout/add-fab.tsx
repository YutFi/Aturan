"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { Sheet } from "@/components/ui/sheet";

/** The big round "+" in the middle of the tab bar: add an expense or money received from any page. */
export function AddFab({ defaultCurrency }: { defaultCurrency: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="New transaction" className="fab press">
        <Plus size={28} strokeWidth={2.6} aria-hidden="true" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Add expense">
        <ExpenseForm key={open ? "open" : "closed"} defaultCurrency={defaultCurrency} onDone={() => { setOpen(false); router.refresh(); }} />
      </Sheet>
    </>
  );
}
