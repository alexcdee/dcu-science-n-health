import { WARNING_BANNER } from "@/lib/config";

export function WarningBanner() {
  return (
    <p role="note" className="rounded-xl border-2 border-yellow bg-yellow/20 px-4 py-3 font-semibold text-ink">
      ⚠ {WARNING_BANNER}
    </p>
  );
}
