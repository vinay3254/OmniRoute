"use client";

// src/app/(dashboard)/dashboard/model-compare/ModelCompareClient.tsx
//
// Send one prompt to several models/combos through POST /api/playground/compare and
// show the outputs side by side, so output quality can be judged by eye.

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { PlaygroundCompareResult } from "@/lib/playground/compare";
import { PLAYGROUND_COMPARE_MAX_MODELS as MAX_MODELS } from "@/shared/schemas/playground";
import { filterModelsByQuery } from "../playground/components/modelSelection";

interface ModelEntry {
  id: string;
  isCombo: boolean;
}

interface Status {
  text: string;
  isError: boolean;
}

function errorMessage(body: unknown, fallback: string): string {
  const error = (body as { error?: unknown } | null)?.error;
  if (typeof error === "string") return error;
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : fallback;
}

export default function ModelCompareClient() {
  const t = useTranslations("modelCompare");
  const [models, setModels] = useState<ModelEntry[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [prompt, setPrompt] = useState("");
  const [system, setSystem] = useState("");
  const [results, setResults] = useState<PlaygroundCompareResult[]>([]);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/v1/models");
        const body = await res.json();
        if (!res.ok) throw new Error(errorMessage(body, `HTTP ${res.status}`));
        const entries: ModelEntry[] = (body.data ?? [])
          .filter((m: { id?: string }) => m.id)
          .map((m: { id: string; owned_by?: string }) => ({
            id: m.id,
            isCombo: m.owned_by === "combo",
          }));
        // Combos first, then alphabetical.
        entries.sort((a, b) => Number(b.isCombo) - Number(a.isCombo) || a.id.localeCompare(b.id));
        if (!cancelled) setModels(entries);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (!cancelled) setStatus({ text: t("loadModelsFailed", { message }), isError: true });
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [t]);

  const visible = useMemo(
    () =>
      new Set(
        filterModelsByQuery(
          models.map((m) => m.id),
          filter
        )
      ),
    [models, filter]
  );

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_MODELS) next.add(id);
      return next;
    });
  }

  async function run() {
    if (!prompt.trim()) return setStatus({ text: t("enterPrompt"), isError: true });
    if (selected.size === 0) return setStatus({ text: t("selectModel"), isError: true });
    const body: Record<string, unknown> = { prompt, models: [...selected] };
    if (system.trim()) body.system = system.trim();
    setRunning(true);
    setResults([]);
    setStatus({ text: t("running", { count: selected.size }), isError: false });
    const started = Date.now();
    try {
      const res = await fetch("/api/playground/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(errorMessage(data, `HTTP ${res.status}`));
      setResults(data.results ?? []);
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      setStatus({ text: t("done", { seconds }), isError: false });
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : String(err), isError: true });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 p-4 max-w-6xl">
      <div>
        <h1 className="text-lg font-semibold text-text-main">{t("title")}</h1>
        <p className="text-sm text-text-muted">{t("intro")}</p>
      </div>

      <label className="flex flex-col gap-1 text-sm font-medium text-text-main">
        {t("promptLabel")}
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t("promptPlaceholder")}
          rows={4}
          className="w-full text-sm bg-surface border border-border rounded px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary text-text-main resize-y font-normal"
        />
      </label>

      <label className="flex flex-col gap-1 text-sm font-medium text-text-main">
        {t("systemLabel")}
        <textarea
          value={system}
          onChange={(e) => setSystem(e.target.value)}
          rows={2}
          className="w-full text-sm bg-surface border border-border rounded px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary text-text-main resize-y font-normal"
        />
      </label>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline gap-2 text-sm font-medium text-text-main">
          {t("modelsLabel")}
          <span className="text-xs font-normal text-text-muted">
            {t("selectedCount", { count: selected.size, max: MAX_MODELS })}
          </span>
        </div>
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={t("filterPlaceholder")}
          aria-label={t("filterPlaceholder")}
          className="w-full text-sm bg-surface border border-border rounded px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary text-text-main"
        />
        <div
          className="max-h-56 overflow-auto border border-border rounded bg-bg-alt p-2"
          role="group"
          aria-label={t("modelsLabel")}
        >
          {models.map((m) => (
            <label
              key={m.id}
              hidden={!visible.has(m.id)}
              className="flex items-center gap-2 py-0.5 text-sm text-text-main"
            >
              <input
                type="checkbox"
                value={m.id}
                checked={selected.has(m.id)}
                onChange={() => toggle(m.id)}
              />
              <span className="break-all">{m.id}</span>
              {m.isCombo && (
                <span className="text-[10px] px-1 rounded bg-primary/10 text-primary">
                  {t("comboBadge")}
                </span>
              )}
            </label>
          ))}
          {models.length > 0 && visible.size === 0 && (
            <p className="text-xs text-text-muted italic">{t("noModels")}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void run()}
          disabled={running}
          className="text-sm px-4 py-2 rounded bg-primary text-white hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {t("run")}
        </button>
        {status && (
          <span
            role="status"
            className={`text-xs ${status.isError ? "text-destructive" : "text-text-muted"}`}
          >
            {status.text}
          </span>
        )}
      </div>

      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}
      >
        {results.map((r, i) => (
          <div
            key={`${r.model}-${i}`}
            className="border border-border rounded bg-bg-alt p-3 min-w-0"
          >
            <h2 className="text-sm font-medium text-text-main break-all">{r.model}</h2>
            <div className="text-xs text-text-muted mb-2 break-all">
              {r.ok ? (
                <>
                  {r.resolvedModel && r.resolvedModel !== r.model
                    ? `${t("answeredBy", { model: r.resolvedModel })} · `
                    : ""}
                  {t("latency", { ms: r.latencyMs })}
                  {r.usage?.total_tokens != null
                    ? ` · ${t("tokensInOut", {
                        input: r.usage.prompt_tokens ?? 0,
                        output: r.usage.completion_tokens ?? 0,
                      })}`
                    : ""}
                </>
              ) : (
                t("latency", { ms: r.latencyMs })
              )}
            </div>
            <pre
              className={`whitespace-pre-wrap break-words text-sm m-0 font-sans ${r.ok ? "text-text-main" : "text-destructive"}`}
            >
              {"error" in r ? r.error : r.output}
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
}
