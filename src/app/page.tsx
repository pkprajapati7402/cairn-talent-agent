import { getEnvReadiness } from "@/server/env";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const readiness = getEnvReadiness();

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-6 py-12">
      <header className="rounded-2xl bg-[var(--cairn-header)] px-6 py-5 text-white shadow-sm">
        <p className="text-xs uppercase tracking-wider opacity-80">
          Alumnx AI Labs Assistant
        </p>
        <h1 className="mt-1 text-2xl font-semibold">Cairn — Phase 1 Foundation</h1>
        <p className="mt-1 text-sm opacity-90">
          Server foundation, LLM relay client, rate limiter, retry policy, and Postgres schema.
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-6 shadow-sm">
        <h2 className="text-base font-semibold">Environment Readiness</h2>
        <ul className="mt-3 space-y-2 text-sm">
          <li className="flex items-center justify-between">
            <span>Gemini Relay Key</span>
            <span className="font-medium">
              {readiness.llmConfigured ? "Configured" : "Pending placeholder"}
            </span>
          </li>
          <li className="flex items-center justify-between">
            <span>Neon Postgres Database</span>
            <span className="font-medium">
              {readiness.databaseConfigured ? "Configured" : "Pending placeholder"}
            </span>
          </li>
          <li className="flex items-center justify-between">
            <span>Alumnx Jobs MCP URL</span>
            <span className="font-medium">
              {readiness.mcpConfigured ? "Configured" : "Pending placeholder"}
            </span>
          </li>
          <li className="flex items-center justify-between">
            <span>Session &amp; Admin Secrets</span>
            <span className="font-medium">
              {readiness.sessionConfigured && readiness.adminConfigured
                ? "Configured"
                : "Pending"}
            </span>
          </li>
        </ul>
      </section>
    </main>
  );
}
