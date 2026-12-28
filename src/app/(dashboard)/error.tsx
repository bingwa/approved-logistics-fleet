"use client";
import { useEffect } from "react";
import { AlertCircle } from "lucide-react";
export default function ErrorPage({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => {
    console.error("Workspace failed to load", error.digest || error.name);
  }, [error]);
  return (
    <section className="panel">
      <div className="empty-state">
        <AlertCircle size={28} />
        <h3>We couldn’t open this page.</h3>
        <p>Your saved records are still there. Try loading the page again.</p>
        {/* A full load asks the server again; resetting only redraws what already failed. */}
        <button className="primary-action" onClick={() => window.location.reload()}>
          Try again
        </button>
        <a className="text-action" href="/auth/signin">
          Return to sign in
        </a>
      </div>
    </section>
  );
}
