"use client";

// Phones: the header buttons that are not needed all the time, behind one ☰
// button. Each one becomes a full-width row with its name spelled out
// (.menu-panel in globals.css shows the labels that are hidden on icon buttons).

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";

export function HeaderMenu({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        className="btn-ghost btn-sm bg-night-900/80 px-2 text-lg"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t("common.menu")}
        title={t("common.menu")}
      >
        <span aria-hidden>{open ? "✕" : "☰"}</span>
      </button>
      {/* Stays mounted while closed: the buttons inside own the windows they open. */}
      <div
        className={`menu-panel absolute top-full right-0 z-50 mt-2 w-60 flex-col gap-1.5 rounded-lg border border-gold/40 bg-night-900 p-2 shadow-[0_18px_50px_rgba(0,0,0,0.7)] ${open ? "rise flex" : "hidden"}`}
        onClick={(e) => {
          // A select inside the menu stays open for its choice.
          if ((e.target as Element).closest("button, a")) setOpen(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}
