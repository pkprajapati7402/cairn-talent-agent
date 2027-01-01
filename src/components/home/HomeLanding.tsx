"use client";

import Link from "next/link";
import { Button } from "@heroui/react";

const PILLARS = [
  {
    badge: "Grounded RAG + Verifier",
    title: "Alumnx Knowledge Assistant",
    summary:
      "Hybrid BM25 and Gemini embedding search across chunked official Alumnx docs, paired with a code verifier checking citations, URLs, and rupee figures.",
    href: "/chat",
    cta: "Try Grounded Chat",
  },
  {
    badge: "Redacted Resume + MCP",
    title: "Privacy-First Job Matching",
    summary:
      "Drag-and-drop PDF/DOCX parsing in memory with automatic PII redaction, live Alumnx Jobs MCP search, deterministic fit scoring, and an interactive What-If skill simulator.",
    href: "/chat",
    cta: "Match a Resume",
  },
  {
    badge: "Observability & Control",
    title: "Cost, Sentiment & Gap Desk",
    summary:
      "Tracks live relay usage and stage costs, preserves Human vs. AI sentiment separately, flags KB conflicts, and enforces a 3-tier budget governor.",
    href: "/admin",
    cta: "View Analytics",
  },
];

export function HomeLanding() {
  return (
    <div className="cairn-hero-grid min-h-screen text-[#e9edef]">
      {/* Top Bar */}
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-lg font-extrabold text-[#5b21b6] shadow-md shadow-emerald-950/50">
            A
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-white">Cairn</p>
            <p className="text-[11px] text-[#8696a0]">Alumnx AI Labs Assistant</p>
          </div>
        </div>

        <nav className="flex items-center gap-2.5">
          <Link
            href="/admin"
            className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-[#e9edef] transition-colors hover:border-[#00a884]/60 hover:bg-white/10"
          >
            Admin Dashboard
          </Link>
          <Link
            href="/chat"
            className="rounded-full bg-[#00a884] px-4 py-2 text-xs font-semibold text-[#071015] shadow-md shadow-emerald-500/20 transition-all hover:bg-[#25d366]"
          >
            Open Chat
          </Link>
        </nav>
      </header>

      {/* Hero Section */}
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-10 sm:px-8 sm:pt-16">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#00a884]/35 bg-[#00a884]/10 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#25d366]">
            Alumnx AI FDE Talent Hunt Entry
          </span>

          <h1 className="mt-5 bg-gradient-to-b from-white via-[#e9edef] to-[#8696a0] bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-5xl sm:leading-[1.12]">
            Grounded Alumnx Assistant &amp; Privacy-First Job Matcher
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-[#a8b6be] sm:text-base">
            Cairn pairs a WhatsApp Web-style conversational assistant with verified Alumnx KB retrieval, PII-redacted resume analysis over live Alumnx Jobs MCP, and a budget-aware analytics console.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link href="/chat">
              <Button
                size="lg"
                variant="primary"
                className="rounded-full bg-[#00a884] px-6 font-semibold text-[#071015] shadow-lg shadow-emerald-500/20 hover:bg-[#25d366]"
              >
                Launch WhatsApp Chat
              </Button>
            </Link>
            <Link href="/admin">
              <Button
                size="lg"
                variant="secondary"
                className="rounded-full border border-white/15 bg-[#111b21]/90 px-6 font-semibold text-[#e9edef] hover:border-[#00a884]/60 hover:bg-[#202c33]"
              >
                Admin &amp; Cost Dashboard
              </Button>
            </Link>
          </div>
        </div>

        {/* Concise Architecture Bento Grid */}
        <section className="mt-14 grid gap-4 md:grid-cols-3">
          {PILLARS.map((card) => (
            <div
              key={card.title}
              className="group relative flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111b21]/85 p-6 shadow-xl backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#00a884]/50 hover:shadow-emerald-950/40"
            >
              <div>
                <span className="inline-block rounded-full bg-[#00a884]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#25d366]">
                  {card.badge}
                </span>
                <h2 className="mt-3 text-lg font-semibold text-white">
                  {card.title}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#9aa8b0]">
                  {card.summary}
                </p>
              </div>
              <div className="mt-5 pt-3 border-t border-white/10">
                <Link
                  href={card.href}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#25d366] transition-colors group-hover:text-white"
                >
                  <span>{card.cta}</span>
                  <span aria-hidden="true">-&gt;</span>
                </Link>
              </div>
            </div>
          ))}
        </section>

        {/* Compact Verification & Safety Strip */}
        <section className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#111b21]/75 px-6 py-4 text-xs text-[#9aa8b0]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="font-semibold text-white">Built with Next.js, Neon Postgres, Gemini &amp; MCP</span>
            <span>PII redacted before every external call</span>
            <span>Read-only Alumnx Jobs MCP (`post_job` blocked)</span>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/chat" className="font-semibold text-[#25d366] hover:underline">
              /chat
            </Link>
            <span className="text-white/25">|</span>
            <Link href="/admin" className="font-semibold text-[#e9edef] hover:underline">
              /admin
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
