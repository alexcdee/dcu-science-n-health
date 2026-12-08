import { notFound } from "next/navigation";
import { DeletePost } from "@/components/DeletePost";
import { getDb } from "@/lib/db";
import { formatDateTime, timeLeft } from "@/lib/format";
import { findByTokenHash } from "@/lib/posts-repo";
import { hashToken, isTokenShape } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export default async function ManagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const post = isTokenShape(token) ? await findByTokenHash(getDb(), hashToken(token)) : null;
  if (!post) notFound();

  return (
    <div className="mx-auto grid max-w-xl gap-5">
      <h1 className="text-3xl">Your {post.type === "sell" ? "selling" : "buying"} post</h1>
      <p className="warning">
        <strong>
          Expires {formatDateTime(post.expiresAt)} ({timeLeft(post.expiresAt)}).
        </strong>{" "}
        It is then deleted along with the list below, so save any contacts you need.
      </p>
      <div className="card">
        <p className="text-sm text-ink-soft">Your contact on the post</p>
        <p className="font-bold break-all">{post.contact}</p>
      </div>

      {post.type === "sell" && (
        <div className="card">
          <h2 className="text-xl">Interested buyers ({post.interests.length})</h2>
          {post.interests.length === 0 ? (
            <p className="mt-2 text-ink-soft">Nobody yet. Check back later.</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {post.interests.map((interest) => (
                <li key={interest.id} className="flex flex-wrap justify-between gap-2">
                  <span className="font-bold break-all">{interest.contact}</span>
                  <span className="text-sm text-ink-soft">
                    {formatDateTime(interest.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <DeletePost token={token} />
    </div>
  );
}
