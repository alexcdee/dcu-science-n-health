import Link from "next/link";

export default function PostNotFound() {
  return (
    <div className="card mx-auto max-w-md text-center">
      <h1 className="text-2xl">No post here</h1>
      <p className="mt-2 text-ink-soft">
        It may have expired or been deleted, or the link is incomplete.
      </p>
      <p className="mt-4">
        <Link href="/">Back to the board</Link>
      </p>
    </div>
  );
}
