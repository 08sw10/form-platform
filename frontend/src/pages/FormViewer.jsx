import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../contexts/AuthContext";
import {
  Layers,
  Send,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Star,
  FileText,
  UserCheck,
} from "lucide-react";
import { AlertNotice } from "../components/AlertNotice";

export const FormViewer = () => {
  const { id } = useParams();
  const { currentUser } = useAuth();
  const [project, setProject] = useState(null);
  const [responses, setResponses] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState(null);

  useEffect(() => {
    const fetchForm = async () => {
      try {
        setLoading(true);
        setError("");
        // Try authenticated project fetch; fallback to public if non-collaborator
        let data;
        try {
          data = await api.getProject(id);
        } catch (authErr) {
          if (authErr.code === "forbidden") {
            data = await api.getPublicProject(id);
          } else {
            throw authErr;
          }
        }
        setProject(data);
      } catch (err) {
        setError(err.message || "Failed to load form");
      } finally {
        setLoading(false);
      }
    };

    fetchForm();
  }, [id]);

  const handleResponseChange = (fieldId, value) => {
    setResponses((prev) => ({
      ...prev,
      [fieldId]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setFieldErrors(null);
    setSubmitting(true);

    try {
      await api.submitAuthenticated(id, responses);
      setSubmitted(true);
    } catch (err) {
      setError(err.message || "Submission failed");
      if (err.fields) {
        setFieldErrors(err.fields);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="glass-panel p-10 rounded-3xl border border-slate-800 space-y-6 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/10">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-white">Response Submitted</h2>
            <p className="text-sm text-slate-400">
              Thank you! Your response to <span className="text-slate-200 font-semibold">{project?.title}</span> has been securely recorded.
            </p>
          </div>
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => {
                setResponses({});
                setSubmitted(false);
              }}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors"
            >
              Submit Another Response
            </button>
            <Link
              to="/dashboard"
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors text-center"
            >
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const fields = project?.schema?.fields || [];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <Link
        to="/dashboard"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Dashboard
      </Link>

      <div className="glass-panel p-8 rounded-3xl border border-slate-800 space-y-6 shadow-2xl">
        {/* Form Header */}
        <div className="border-b border-slate-800/80 pb-6">
          <div className="flex items-center gap-2 mb-2">
            <span className="flex items-center gap-1 text-[11px] font-semibold text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 px-2.5 py-0.5 rounded-md">
              <UserCheck className="w-3 h-3" /> Authenticated Respondent: {currentUser?.email}
            </span>
          </div>
          <h1 className="text-3xl font-black text-white">{project?.title}</h1>
          {project?.description && (
            <p className="text-sm text-slate-400 mt-2 leading-relaxed">
              {project.description}
            </p>
          )}
        </div>

        <AlertNotice type="error" message={error} fields={fieldErrors} onClose={() => setError("")} />

        {fields.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-sm">
            <FileText className="w-10 h-10 mx-auto mb-2 text-slate-600" />
            <p className="font-semibold text-slate-300">This form has no fields yet.</p>
            <p className="text-xs text-slate-500 mt-1">Please check back once the form editor adds questions.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-8">
            {fields.map((field, idx) => {
              const val = responses[field.id];
              return (
                <div key={field.id || idx} className="space-y-2.5">
                  <label className="block text-sm font-semibold text-slate-200">
                    {field.label}
                    {field.required && <span className="text-rose-400 ml-1">*</span>}
                  </label>

                  {/* Text Field */}
                  {field.type === "text" && (
                    <div className="space-y-1">
                      <input
                        type="text"
                        required={field.required}
                        maxLength={10000}
                        value={val || ""}
                        onChange={(e) => handleResponseChange(field.id, e.target.value)}
                        placeholder="Your answer..."
                        className="w-full px-4 py-2.5 text-sm bg-slate-950/80 border border-slate-800 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                      />
                      {(val || "").length > 0 && (
                        <div className="text-right text-[10px] text-slate-500">
                          {(val || "").length}/10,000 characters
                        </div>
                      )}
                    </div>
                  )}

                  {/* Multiple Choice Field */}
                  {field.type === "multiple_choice" && (
                    <div className="space-y-2 pt-1">
                      {(field.options || []).map((opt, optIdx) => (
                        <label
                          key={optIdx}
                          className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                            val === opt
                              ? "bg-indigo-600/10 border-indigo-500/50 text-white"
                              : "bg-slate-950/40 border-slate-800/80 text-slate-300 hover:border-slate-700"
                          }`}
                        >
                          <input
                            type="radio"
                            name={field.id}
                            required={field.required && !val}
                            value={opt}
                            checked={val === opt}
                            onChange={() => handleResponseChange(field.id, opt)}
                            className="w-4 h-4 text-indigo-600 border-slate-700 focus:ring-indigo-500"
                          />
                          <span className="text-xs font-medium">{opt}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {/* Rating Field */}
                  {field.type === "rating" && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {Array.from(
                        { length: (field.max ?? 5) - (field.min ?? 1) + 1 },
                        (_, i) => (field.min ?? 1) + i
                      ).map((rateVal) => (
                        <button
                          key={rateVal}
                          type="button"
                          onClick={() => handleResponseChange(field.id, rateVal)}
                          className={`w-11 h-11 rounded-xl font-mono text-sm font-bold border transition-all ${
                            val === rateVal
                              ? "bg-indigo-600 text-white border-indigo-500 shadow-lg shadow-indigo-600/30 scale-105"
                              : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white"
                          }`}
                        >
                          {rateVal}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            <div className="pt-6 border-t border-slate-800 flex items-center justify-end">
              <button
                type="submit"
                disabled={submitting || fields.length === 0}
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-semibold text-sm shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                ) : (
                  <>
                    <span>Submit Response</span>
                    <Send className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
