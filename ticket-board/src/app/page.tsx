import { PostForm } from "@/components/PostForm";
import { PostList } from "@/components/PostList";
import { getDb } from "@/lib/db";
import { listPosts } from "@/lib/posts-repo";

export const dynamic = "force-dynamic";

// A failed refresh must not replace the page: that would lose the manage link,
// which the form shows only once.
async function loadPosts() {
  try {
    return await listPosts(getDb());
  } catch (error) {
    console.error("Could not list posts:", (error as Error).message);
    return null;
  }
}

export default async function BoardPage() {
  const posts = await loadPosts();

  return (
    <>
      <h1 className="text-3xl sm:text-4xl">Buying or selling a ticket?</h1>
      <p className="mt-3 max-w-xl text-ink-soft">
        Post here and get in touch with each other directly. No accounts and no payments happen on
        this site, so check who you are dealing with before you send money.
      </p>
      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1.1fr_1fr_1fr]">
        <PostForm />
        {posts ? (
          <>
            <PostList
              title="Selling"
              empty="No tickets for sale right now."
              posts={posts.filter((post) => post.type === "sell")}
            />
            <PostList
              title="Buying"
              empty="Nobody is looking right now."
              posts={posts.filter((post) => post.type === "buy")}
            />
          </>
        ) : (
          <p className="error lg:col-span-2" role="alert">
            The posts could not be loaded. Refresh the page in a minute.
          </p>
        )}
      </div>
    </>
  );
}
