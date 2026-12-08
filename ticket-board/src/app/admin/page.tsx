import { cookies } from "next/headers";
import { AdminDelete, AdminLogin, AdminLogout } from "@/components/Admin";
import { isAdminConfigured, isValidSession, SESSION_COOKIE } from "@/lib/admin-session";
import { getDb } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { listForAdmin } from "@/lib/posts-repo";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!isAdminConfigured()) {
    return (
      <p className="card mx-auto max-w-md">
        Admin is switched off. Set <code>ADMIN_PASSWORD</code> (12 characters or more) and{" "}
        <code>SESSION_SECRET</code> (16 or more).
      </p>
    );
  }

  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!isValidSession(session)) return <AdminLogin />;

  const posts = await listForAdmin(getDb());

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">All posts ({posts.length})</h1>
        <AdminLogout />
      </div>
      {posts.length === 0 && <p className="text-ink-soft">There are no live posts.</p>}
      {posts.map((post) => (
        <div key={post.id} className="card grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-extrabold text-navy">
                {post.type === "sell" ? "Selling" : "Buying"} ·{" "}
                <span className="break-all">{post.contact}</span>
              </p>
              <p className="text-sm text-ink-soft">
                Posted {formatDateTime(post.createdAt)}, expires {formatDateTime(post.expiresAt)}
              </p>
            </div>
            <AdminDelete kind="post" id={post.id} />
          </div>
          {post.interests.map((interest) => (
            <div
              key={interest.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-navy/10 pt-2"
            >
              <span className="break-all">Interested: {interest.contact}</span>
              <AdminDelete kind="interest" id={interest.id} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
