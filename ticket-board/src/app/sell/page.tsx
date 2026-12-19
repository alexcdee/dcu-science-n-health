import { redirect } from "next/navigation";
import { SellForm } from "@/components/SellForm";
import { WarningBanner } from "@/components/WarningBanner";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SellPage() {
  const user = await currentUser();
  if (!user) redirect("/signin?next=/sell");
  return (
    <div className="grid gap-4">
      <WarningBanner />
      <SellForm defaultName={user.name ?? ""} />
    </div>
  );
}
