import { listAllDeals, dealsToCsv } from "@/lib/committee-repo";
import { getDb } from "@/lib/db";
import { handle } from "@/lib/http";
import { requireCommittee } from "@/lib/session";

export const dynamic = "force-dynamic";

export const GET = () =>
  handle(async () => {
    await requireCommittee();
    return new Response(dealsToCsv(await listAllDeals(getDb())), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="ticket-deals.csv"',
        "cache-control": "no-store",
      },
    });
  });
