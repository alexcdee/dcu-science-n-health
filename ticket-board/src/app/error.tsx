"use client";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div className="card mx-auto max-w-md text-center">
      <h1 className="text-2xl">Something went wrong</h1>
      <p className="mt-2 text-ink-soft">We could not load this page. Please try again.</p>
      <button type="button" className="btn btn-primary mt-5" onClick={() => retry()}>
        Try again
      </button>
    </div>
  );
}
