import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../contexts/AuthContext";
import {
  ArrowLeft,
  Download,
  Trash2,
  Eye,
  RefreshCw,
  Database,
  Calendar,
  User,
  X,
  FileSpreadsheet,
  AlertTriangle,
  ChevronRight,
} from "lucide-react";
import { AlertNotice } from "../components/AlertNotice";

export const SubmissionsTable = () => {
  const { id } = useParams();
  const { currentUser } = useAuth();
  const [project, setProject] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [selectedSub, setSelectedSub] = useState(null);

  const fetchInitial = async () => {
    try {
      setLoading(true);
      setError("");
      const [projData, subsData] = await Promise.all([
        api.getProject(id),
        api.getSubmissions(id, 20, null),
      ]);
      setProject(projData);
      setSubmissions(subsData.items || []);
      setNextCursor(subsData.next_cursor);
    } catch (err) {
      setError(err.message || "Failed to load submissions");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInitial();
  }, [id]);

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await api.getSubmissions(id, 20, nextCursor);
      setSubmissions((prev) => [...prev, ...(data.items || [])]);
      setNextCursor(data.next_cursor);
    } catch (err) {
      if (err.code === "invalid_cursor") {
        setError("Pagination cursor expired or is invalid. Refreshing data...");
        fetchInitial();
      } else {
        setError(err.message || "Failed to load more submissions");
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleDelete = async (subId) => {
    if (!window.confirm("Are you sure you want to permanently delete this submission?")) return;
    try {
      await api.deleteSubmission(id, subId);
      setSubmissions((prev) => prev.filter((s) => s.submissionId !== subId));
      if (selectedSub?.submissionId === subId) {
        setSelectedSub(null);
      }
    } catch (err) {
      setError(err.message || "Failed to delete submission");
    }
  };

  const handleExport = async (format) => {
    setExporting(true);
    setError("");
    try {
      const blob = await api.exportSubmissions(id, format);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${project?.title?.replace(/\s+/g, "_") || "submissions"}_${new Date()
        .toISOString()
        .slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();
    } catch (err) {
      setError(err.message || `Failed to export ${format.toUpperCase()}`);
    } finally {
      setExporting(false);
    }
  };

  const userRole = project?.collaborators?.find((c) => c.uid === currentUser?.uid)?.role || "viewer";
  const canDelete = userRole === "owner" || userRole === "editor";
  const fields = project?.schema?.fields || [];

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        {/* Export Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleExport("csv")}
            disabled={exporting}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-all disabled:opacity-50"
            title="Export CSV (Max 100,000 rows)"
          >
            <Download className="w-3.5 h-3.5 text-indigo-400" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => handleExport("xlsx")}
            disabled={exporting}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-all disabled:opacity-50"
            title="Export Excel (Max 100,000 rows)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* Header Info */}
      <div className="glass-panel p-6 rounded-3xl border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 mb-1">
            <Database className="w-3.5 h-3.5" />
            <span>SUBMISSIONS DATA TABLE</span>
          </div>
          <h1 className="text-2xl font-black text-white">{project?.title}</h1>
          <p className="text-xs text-slate-400 mt-1">
            Browse responses, inspect submission details, and export datasets.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs bg-slate-900/80 border border-slate-800 px-3.5 py-2 rounded-xl text-slate-400">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Exports are limited to the first 100,000 submissions.</span>
        </div>
      </div>

      <AlertNotice type="error" message={error} onClose={() => setError("")} />

      {/* Table Container */}
      <div className="glass-panel rounded-3xl border border-slate-800 overflow-hidden shadow-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/90 border-b border-slate-800 text-slate-400 uppercase tracking-wider font-mono">
              <tr>
                <th className="py-3.5 px-4 font-semibold">Submitted At</th>
                <th className="py-3.5 px-4 font-semibold">Respondent</th>
                <th className="py-3.5 px-4 font-semibold">Version</th>
                {fields.map((f) => (
                  <th key={f.id} className="py-3.5 px-4 font-semibold max-w-[200px] truncate" title={f.label}>
                    {f.id}
                  </th>
                ))}
                <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-sans">
              {submissions.length === 0 ? (
                <tr>
                  <td colSpan={4 + fields.length} className="py-16 text-center text-slate-400">
                    <Database className="w-8 h-8 mx-auto mb-2 text-slate-600" />
                    <p className="font-semibold text-slate-300">No submissions recorded yet</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Responses will appear here as users submit to your form.
                    </p>
                  </td>
                </tr>
              ) : (
                submissions.map((sub) => (
                  <tr key={sub.submissionId} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4 text-slate-300 font-mono whitespace-nowrap">
                      {new Date(sub.submittedAt).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 font-mono whitespace-nowrap">
                      {sub.respondentId ? (
                        <span className="text-indigo-400" title={sub.respondentId}>
                          {sub.respondentId.slice(0, 8)}...
                        </span>
                      ) : (
                        <span className="text-slate-500 italic">Anonymous</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-400 font-mono whitespace-nowrap">
                      v{sub.schemaVersion}
                    </td>

                    {/* Dynamic Field Values */}
                    {fields.map((f) => {
                      const val = sub.responses?.[f.id];
                      return (
                        <td key={f.id} className="py-3.5 px-4 text-slate-200 max-w-[220px] truncate">
                          {val !== undefined && val !== null && val !== "" ? (
                            String(val)
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                      );
                    })}

                    {/* Action Buttons */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setSelectedSub(sub)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                          title="Inspect Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canDelete && (
                          <button
                            onClick={() => handleDelete(sub.submissionId)}
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors"
                            title="Delete Submission"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="p-4 bg-slate-900/60 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <div>
            Showing <span className="font-semibold text-white">{submissions.length}</span> submissions
          </div>

          <div>
            {nextCursor ? (
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-md transition-all disabled:opacity-50"
              >
                {loadingMore ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                ) : (
                  <>
                    <span>Load More</span>
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            ) : (
              submissions.length > 0 && <span className="text-slate-500 italic">All submissions loaded</span>
            )}
          </div>
        </div>
      </div>

      {/* Inspect Submission Modal */}
      {selectedSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="glass-panel w-full max-w-2xl p-6 sm:p-8 rounded-3xl border border-slate-700/80 shadow-2xl space-y-6 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <span className="text-[10px] font-mono uppercase bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 px-2 py-0.5 rounded">
                  Submission Details
                </span>
                <h3 className="text-xl font-bold text-white mt-1">
                  ID: {selectedSub.submissionId}
                </h3>
              </div>
              <button
                onClick={() => setSelectedSub(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Meta */}
            <div className="grid grid-cols-2 gap-4 p-4 rounded-2xl bg-slate-950 border border-slate-800 text-xs">
              <div>
                <span className="text-slate-500 block">Submitted At</span>
                <span className="font-mono text-slate-200">
                  {new Date(selectedSub.submittedAt).toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Respondent UID</span>
                <span className="font-mono text-slate-200">
                  {selectedSub.respondentId || "Anonymous (null)"}
                </span>
              </div>
            </div>

            {/* Responses List */}
            <div className="space-y-4">
              <h4 className="text-xs font-mono uppercase text-slate-400 tracking-wider">
                Question Responses
              </h4>
              <div className="space-y-3">
                {fields.map((f) => {
                  const answer = selectedSub.responses?.[f.id];
                  return (
                    <div key={f.id} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-300">{f.label}</span>
                        <span className="text-[10px] font-mono text-slate-500">{f.id} ({f.type})</span>
                      </div>
                      <div className="text-sm font-medium text-white pt-1">
                        {answer !== undefined && answer !== null && answer !== "" ? (
                          String(answer)
                        ) : (
                          <span className="text-slate-600 italic">No answer provided</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-800">
              <button
                onClick={() => setSelectedSub(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
