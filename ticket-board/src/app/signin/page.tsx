import { redirect } from "next/navigation";
import { SignInForm } from "@/components/SignInForm";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ next?: string; error?: string }> };

export default async function SignInPage({ searchParams }: Props) {
  const { next, error } = await searchParams;
  const safeNext = next && /^\/[A-Za-z0-9/_-]*$/.test(next) ? next : undefined;
  if (await currentUser().catch(() => null)) redirect(safeNext ?? "/");
  return (
    <div className="grid gap-4">
      {error && (
        <p className="error" role="alert">
          That sign-in link did not work. It may have expired or been used already. Ask for a new one.
        </p>
      )}
      <SignInForm next={safeNext} />
    </div>
  );
}
