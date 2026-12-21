import { background } from "@/lib/background";
import { getDb } from "@/lib/db";
import {
  enforceHuman,
  enforceKeyLimit,
  enforceSameOrigin,
  handle,
  ok,
  privateKey,
  readBody,
} from "@/lib/http";
import { notifyNewListing } from "@/lib/notify";
import { listingSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";
import { syncTicket } from "@/lib/sheet";
import { createTicket, setUserName } from "@/lib/tickets-repo";

export const POST = (request: Request) =>
  handle(async () => {
    enforceSameOrigin(request);
    const user = await requireUser();
    await enforceKeyLimit("listing", privateKey(user.id));
    const input = await readBody(request, listingSchema);
    await enforceHuman(request, input.turnstileToken);

    const db = getDb();
    const id = await createTicket(db, {
      sellerId: user.id,
      event: input.event,
      eventDate: input.eventDate,
      holderName: input.holderName,
      holderEmail: input.holderEmail,
      askingCents: input.askingPrice,
    });
    await setUserName(db, user.id, input.yourName);
    background(async () => {
      await syncTicket(db, id);
      await notifyNewListing(db, id);
    });
    return ok({ id });
  });
