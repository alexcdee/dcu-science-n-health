import { formatDateTime, timeLeft } from "@/lib/format";
import type { PublicPost } from "@/lib/posts-repo";
import { InterestForm } from "./InterestForm";
import { RevealContact } from "./RevealContact";

type Props = { title: string; empty: string; posts: PublicPost[] };

export function PostList({ title, empty, posts }: Props) {
  return (
    <section aria-label={title}>
      <h2 className="mb-4 text-2xl">
        {title} <span className="text-ink-soft">({posts.length})</span>
      </h2>
      {posts.length === 0 && <p className="text-ink-soft">{empty}</p>}
      <ul className="grid gap-4">
        {posts.map((post) => (
          <li key={post.id} className="card grid gap-3" data-testid="post">
            <div className="flex flex-wrap justify-between gap-2 text-sm text-ink-soft">
              <span>Posted {formatDateTime(post.createdAt)}</span>
              <span className="font-semibold text-blue">{timeLeft(post.expiresAt)}</span>
            </div>
            {post.type === "sell" && (
              <p className="font-extrabold text-navy" data-testid="interest-count">
                {post.interestCount} interested
              </p>
            )}
            <RevealContact postId={post.id} />
            {post.type === "sell" && <InterestForm postId={post.id} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
