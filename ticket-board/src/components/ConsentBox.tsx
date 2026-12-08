import Link from "next/link";

type Props = { checked: boolean; onChange: (checked: boolean) => void; children: string };

export function ConsentBox({ checked, onChange, children }: Props) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-1 size-4 shrink-0"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        required
      />
      <span>
        {children} <Link href="/privacy">Privacy details</Link>
      </span>
    </label>
  );
}
