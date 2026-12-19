import { auth } from "@/auth";
import { HttpError } from "./http";
import { isCommittee } from "./settings";

export type CurrentUser = { id: string; email: string; name: string | null; committee: boolean };

export async function currentUser(): Promise<CurrentUser | null> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.email) return null;
  return { id: user.id, email: user.email, name: user.name ?? null, committee: isCommittee(user.email) };
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await currentUser();
  if (!user) throw new HttpError(401, "Please sign in first.");
  return user;
}

export async function requireCommittee(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.committee) throw new HttpError(403, "Only the committee can do that.");
  return user;
}
