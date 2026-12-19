export function PageHeading({ title, description }: { title: string; description: string }) {
  return (
    <header className="min-w-0">
      <h1 className="text-xl font-semibold tracking-tight text-[var(--color-text)] sm:text-2xl">{title}</h1>
      <p className="mt-1 text-sm text-[var(--color-text-muted)]">{description}</p>
    </header>
  );
}
