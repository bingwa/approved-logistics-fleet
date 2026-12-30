"use client";
import { useEffect } from "react";
// For what fails before the workspace itself can open, such as the account check while the
// connection is down. Errors inside a workspace page have a screen of their own.
export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("m-fleet could not open", error.digest || error.name);
  }, [error]);
  return (
    <main className="page-loading" role="alert">
      <span className="eyebrow">M-FLEET</span>
      <h1 style={{ fontSize: 32, fontWeight: 500 }}>We can’t open this right now.</h1>
      <p>Your saved records are safe. Wait a moment, then try again.</p>
      <button className="primary-action" onClick={() => window.location.reload()}>
        Try again
      </button>
    </main>
  );
}
