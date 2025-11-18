"use client";

import { FormEvent, useEffect, useState } from "react";

type Status =
  | "APPLIED"
  | "SCREENING"
  | "INTERVIEW"
  | "OFFER"
  | "REJECTED"
  | "WITHDRAWN";

type Company = { id: string; name: string };
type Application = {
  id: string;
  title: string;
  location?: string | null;
  status: Status;
  company: Company;
  source?: string | null;
  jdUrl?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  isStale: boolean;
};

type FormState = {
  title: string;
  companyName: string;
  location: string;
  source: string;
  jdUrl: string;
  notes: string;
};

const initialForm: FormState = {
  title: "",
  companyName: "",
  location: "",
  source: "",
  jdUrl: "",
  notes: "",
};

const statusOptions: Status[] = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "WITHDRAWN",
];

export default function HomePage() {
  const [apps, setApps] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // form state
  const [form, setForm] = useState<FormState>(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicateInfo, setDuplicateInfo] = useState<string | null>(null);

  // filter state
  const [filterStatus, setFilterStatus] = useState<Status | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [showStaleOnly, setShowStaleOnly] = useState(false);

  // export state
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function load(opts?: {
    status?: Status | "ALL";
    search?: string;
    showStaleOnly?: boolean;
  }) {
    try {
      setLoading(true);

      const effectiveStatus = opts?.status ?? filterStatus;
      const effectiveSearch = opts?.search ?? search;
      const effectiveShowStaleOnly =
        opts?.showStaleOnly ?? showStaleOnly;

      const params = new URLSearchParams();
      if (effectiveStatus && effectiveStatus !== "ALL") {
        params.set("status", effectiveStatus);
      }
      if (effectiveSearch.trim()) {
        params.set("search", effectiveSearch.trim());
      }
      if (effectiveShowStaleOnly) {
        params.set("stale", "true");
      }

      const qs = params.toString();
      const res = await fetch(`/api/applications${qs ? `?${qs}` : ""}`);
      if (!res.ok) throw new Error("Failed to fetch applications");

      const data = (await res.json()) as Application[];
      setApps(data);
      setError(null);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleChange<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setDuplicateInfo(null);

    if (!form.title.trim() || !form.companyName.trim()) {
      setFormError("Please enter at least a job title and company name.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          company: { name: form.companyName.trim() },
          location: form.location.trim() || undefined,
          source: form.source.trim() || undefined,
          jdUrl: form.jdUrl.trim() || undefined,
          notes: form.notes.trim() || undefined,
        }),
      });

      if (res.status === 201) {
        setForm(initialForm);
        await load();
        return;
      }

      if (res.status === 409) {
        setDuplicateInfo(
          "Looks like you already have this role tracked for that company (same title + location)."
        );
      }

      let msg = `Create failed (status ${res.status})`;
      try {
        const body: unknown = await res.json();
        if (typeof body === "object" && body && "error" in body) {
          const maybeErr = (body as { error?: unknown }).error;
          if (typeof maybeErr === "string") msg = maybeErr;
        }
      } catch {
        // ignore
      }
      setFormError(msg);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function updateStatus(id: string, newStatus: Status) {
    try {
      const res = await fetch(`/api/applications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!res.ok) {
        console.error("Status update failed", res.status);
        return;
      }

      await load();
    } catch (e) {
      console.error("Status update error:", e);
    }
  }

  async function deleteApplication(id: string) {
    const confirmed = window.confirm(
      "Delete this application? This cannot be undone."
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/applications/${id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        console.error("Delete failed", res.status);
        return;
      }

      await load();
    } catch (e) {
      console.error("Delete error:", e);
    }
  }

  async function applyFilters() {
    await load({
      status: filterStatus,
      search,
      showStaleOnly,
    });
  }

  async function clearFilters() {
    setFilterStatus("ALL");
    setSearch("");
    setShowStaleOnly(false);
    await load({ status: "ALL", search: "", showStaleOnly: false });
  }

  async function exportCsv() {
    try {
      setExportError(null);
      setExporting(true);
      const res = await fetch("/api/export");

      if (!res.ok) {
        throw new Error(`Export failed (status ${res.status})`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const timestamp = new Date().toISOString().slice(0, 10);

      a.href = url;
      a.download = `applications-${timestamp}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setExportError(msg);
    } finally {
      setExporting(false);
    }
  }

  // --------- Small dashboard metrics (client-side only) ----------
  const total = apps.length;
  const appliedCount = apps.filter((a) => a.status === "APPLIED").length;
  const interviewCount = apps.filter((a) => a.status === "INTERVIEW").length;
  const offerCount = apps.filter((a) => a.status === "OFFER").length;
  const staleCount = apps.filter((a) => a.isStale).length;

  return (
    <main className="p-6 max-w-5xl mx-auto">
      {/* Header */}
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-3">
        <h1 className="text-2xl font-semibold">Career Companion</h1>
        <p className="text-xs text-gray-400">
        Your personal hub for organizing job applications, interviews, and follow-ups.
        </p>
      </header>

      {/* Compact summary strip */}
      <section className="mb-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
        <div className="border border-gray-700 rounded-lg px-3 py-2 bg-black/30">
          <div className="text-gray-400">Total applications</div>
          <div className="text-lg font-semibold">{total}</div>
        </div>
        <div className="border border-gray-700 rounded-lg px-3 py-2 bg-black/30">
          <div className="text-gray-400">Applied</div>
          <div className="text-lg font-semibold">{appliedCount}</div>
        </div>
        <div className="border border-gray-700 rounded-lg px-3 py-2 bg-black/30">
          <div className="text-gray-400">Interviewing</div>
          <div className="text-lg font-semibold">{interviewCount}</div>
        </div>
        <div className="border border-gray-700 rounded-lg px-3 py-2 bg-black/30">
          <div className="text-gray-400">Offers</div>
          <div className="text-lg font-semibold">{offerCount}</div>
        </div>
        <div className="border border-yellow-600 rounded-lg px-3 py-2 bg-yellow-500/5">
          <div className="text-gray-300">Needs follow-up</div>
          <div className="text-lg font-semibold text-yellow-300">
            {staleCount}
          </div>
        </div>
      </section>

      {/* Export button + any export errors */}
      <section className="mb-2 flex justify-end items-center gap-3">
        {exportError && (
          <p className="text-xs text-red-400 mr-auto">{exportError}</p>
        )}
        <button
          type="button"
          onClick={() => void exportCsv()}
          disabled={exporting}
          className="rounded border border-gray-600 text-xs px-3 py-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {exporting ? "Exporting…" : "Export CSV"}
        </button>
      </section>

      {/* Filters */}
      <section className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3 flex-1">
          <div className="flex flex-col gap-1 flex-1">
            <label className="text-xs text-gray-300">Search by job title</label>
            <input
              className="rounded border border-gray-600 bg-black px-2 py-1 text-sm outline-none focus:border-white"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="e.g., Software Engineer"
            />
          </div>

          <div className="flex flex-col gap-1 w-full sm:w-40">
            <label className="text-xs text-gray-300">Status filter</label>
            <select
              className="rounded border border-gray-600 bg-black px-2 py-1 text-sm outline-none focus:border-white"
              value={filterStatus}
              onChange={(e) =>
                setFilterStatus(
                  e.target.value === "ALL"
                    ? "ALL"
                    : (e.target.value as Status)
                )
              }
            >
              <option value="ALL">All statuses</option>
              {statusOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs text-gray-300 mt-1 sm:mt-6">
            <input
              type="checkbox"
              className="h-3 w-3"
              checked={showStaleOnly}
              onChange={(e) => setShowStaleOnly(e.target.checked)}
            />
            Needs follow-up only
          </label>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void applyFilters()}
            className="rounded bg-white text-black text-xs font-medium px-3 py-1.5"
          >
            Apply filters
          </button>
          <button
            type="button"
            onClick={() => void clearFilters()}
            className="rounded border border-gray-600 text-xs px-3 py-1.5"
          >
            Clear
          </button>
        </div>
      </section>

      {/* Add Application Form */}
      <section className="mb-8 border rounded-lg p-4 bg-black/30 border-gray-700">
        <h2 className="text-lg font-medium mb-3">Add a new application</h2>
        <form className="grid gap-3 md:grid-cols-2" onSubmit={handleSubmit}>
          <div className="flex flex-col gap-1 md:col-span-1">
            <label className="text-sm text-gray-300">Job title *</label>
            <input
              className="rounded border border-gray-600 bg-black px-2 py-1 text-sm outline-none focus:border-white"
              value={form.title}
              onChange={(e) => handleChange("title", e.target.value)}
              placeholder="Software Engineer"
            />
          </div>

          <div className="flex flex-col gap-1 md:col-span-1">
            <label className="text-sm text-gray-300">Company name *</label>
            <input
              className="rounded border border-gray-600 bg-black px-2 py-1 text-sm outline-none focus:border-white"
              value={form.companyName}
              onChange={(e) => handleChange("companyName", e.target.value)}
              placeholder="Acme Corp"
            />
          </div>

          <div className="flex flex-col gap-1 md:col-span-1">
            <label className="text-sm text-gray-300">Location</label>
            <input
              className="rounded border border-gray-600 bg-black px-2 py-1 text-sm outline-none focus:border-white"
              value={form.location}
              onChange={(e) => handleChange("location", e.target.value)}
              placeholder="Remote, Houston, TX, etc."
            />
          </div>

          <div className="flex flex-col gap-1 md:col-span-1">
            <label className="text-sm text-gray-300">Source</label>
            <input
              className="rounded border border-gray-600 bg-black px-2 py-1 text-sm outline-none focus:border-white"
              value={form.source}
              onChange={(e) => handleChange("source", e.target.value)}
              placeholder="LinkedIn, company site, referral..."
            />
          </div>

          <div className="flex flex-col gap-1 md:col-span-2">
            <label className="text-sm text-gray-300">Job description URL</label>
            <input
              className="rounded border border-gray-600 bg-black px-2 py-1 text-sm outline-none focus:border-white"
              value={form.jdUrl}
              onChange={(e) => handleChange("jdUrl", e.target.value)}
              placeholder="https://..."
            />
          </div>

          <div className="flex flex-col gap-1 md:col-span-2">
            <label className="text-sm text-gray-300">Notes (optional)</label>
            <textarea
              className="rounded border border-gray-600 bg-black px-2 py-1 text-sm outline-none focus:border-white min-h-[60px]"
              value={form.notes}
              onChange={(e) => handleChange("notes", e.target.value)}
              placeholder="Interviewers, timelines, follow-up reminders, etc."
            />
          </div>

          <div className="md:col-span-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mt-2">
            <div className="flex flex-col gap-1">
              {formError && (
                <p className="text-xs text-red-400">{formError}</p>
              )}
              {duplicateInfo && (
                <p className="text-xs text-yellow-300">{duplicateInfo}</p>
              )}
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="self-start rounded bg.white bg-white text-black text-sm font-medium px-4 py-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? "Saving..." : "Save application"}
            </button>
          </div>
        </form>
      </section>

      {error && <p className="text-red-400 mb-2 text-sm">{error}</p>}

      {loading && <p className="text-gray-400 text-sm">Loading…</p>}
      {!loading && apps.length === 0 && (
        <div className="text-gray-500 text-sm">
          No applications yet. Add your first one above or adjust your filters.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {apps.map((a) => (
          <div key={a.id} className="border border-gray-700 rounded-lg p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="font-medium flex items-center gap-2">
                <span>{a.company.name}</span>
                {a.isStale && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-yellow-500/20 text-yellow-300 border border-yellow-400/40">
                    Needs follow-up
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <select
                  className="text-xs rounded border border-gray-500 bg-black px-2 py-1"
                  value={a.status}
                  onChange={(e) => updateStatus(a.id, e.target.value as Status)}
                >
                  {statusOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void deleteApplication(a.id)}
                  className="text-[11px] px-2 py-1 rounded border border-red-500/70 text-red-300 hover:bg-red-500/10"
                >
                  Delete
                </button>
              </div>
            </div>
            <div className="text-sm text-gray-100 mt-1">{a.title}</div>
            {a.location && (
              <div className="text-xs text-gray-400">{a.location}</div>
            )}
            {a.source && (
              <div className="text-xs text-gray-500 mt-1">
                Source: {a.source}
              </div>
            )}
            {a.jdUrl && (
              <a
                href={a.jdUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-blue-300 mt-1 inline-block"
              >
                View job posting
              </a>
            )}
            {a.notes && (
              <div className="text-xs text-gray-300 mt-2 whitespace-pre-line">
                <span className="font-semibold text-gray-200">Notes: </span>
                {a.notes}
              </div>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}
