import { getDb } from "@/lib/db";
import { handle, ok } from "@/lib/http";
import { requireVerification } from "@/lib/settings";
import { listPublic } from "@/lib/tickets-repo";

export const dynamic = "force-dynamic";

/** Public. The type of the rows has no contact fields at all. */
export const GET = () => handle(async () => ok(await listPublic(getDb(), requireVerification())));
