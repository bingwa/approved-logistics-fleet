export default function Loading() {
  return (
    <section className="panel" role="status" aria-label="Loading workspace">
      <div className="loading-skeleton" />
      <div className="loading-skeleton" />
      <div className="loading-skeleton" />
      <span className="sr-only">Loading workspace…</span>
    </section>
  );
}
