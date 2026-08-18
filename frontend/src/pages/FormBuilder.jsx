import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "../api/client";
import {
  ArrowLeft,
  Plus,
  Save,
  Eye,
  Settings,
  Globe,
  Lock,
  Layers,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
} from "lucide-react";
import { FieldEditor } from "../components/FieldEditor";
import { AlertNotice } from "../components/AlertNotice";

export const FormBuilder = () => {
  const { id } = useParams();
  const [project, setProject] = useState(null);
  const [fields, setFields] = useState([]);
  const [isPublic, setIsPublic] = useState(false);
  const [activeTab, setActiveTab] = useState("builder"); // 'builder' | 'preview'
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState(null);
  const [successMsg, setSuccessMsg] = useState("");

  const fetchProject = async () => {
    try {
      setLoading(true);
      setError("");
      const data = await api.getProject(id);
      setProject(data);
      setFields(data.schema?.fields || []);
      setIsPublic(data.isPublic || false);
    } catch (err) {
      setError(err.message || "Failed to load form details");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProject();
  }, [id]);

  const handleAddField = () => {
    const newId = `q_${Date.now().toString(36)}`;
    const newField = {
      id: newId,
      type: "text",
      label: "",
      required: false,
    };
    setFields([...fields, newField]);
  };

  const handleFieldChange = (index, updatedField) => {
    const updated = [...fields];
    updated[index] = updatedField;
    setFields(updated);
  };

  const handleRemoveField = (index) => {
    setFields(fields.filter((_, i) => i !== index));
  };

  const handleMoveUp = (index) => {
    if (index === 0) return;
    const updated = [...fields];
    const temp = updated[index - 1];
    updated[index - 1] = updated[index];
    updated[index] = temp;
    setFields(updated);
  };

  const handleMoveDown = (index) => {
    if (index === fields.length - 1) return;
    const updated = [...fields];
    const temp = updated[index + 1];
    updated[index + 1] = updated[index];
    updated[index] = temp;
    setFields(updated);
  };

  const handleSaveSchema = async () => {
    setError("");
    setFieldErrors(null);
    setSuccessMsg("");
    setSaving(true);

    try {
      const res = await api.updateSchema(id, { fields });
      setProject(res);
      setSuccessMsg(`Form schema saved successfully! (Version ${res.schemaVersion})`);
      setTimeout(() => setSuccessMsg(""), 4000);
    } catch (err) {
      setError(err.message || "Failed to save schema");
      if (err.fields) {
        setFieldErrors(err.fields);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublic = async () => {
    setSavingSettings(true);
    try {
      const nextPublic = !isPublic;
      const res = await api.updateProject(id, { isPublic: nextPublic });
      setIsPublic(res.isPublic);
      setProject(res);
    } catch (err) {
      setError(err.message || "Failed to update project settings");
    } finally {
      setSavingSettings(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Navigation */}
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Projects
        </Link>

        {/* Action Controls */}
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1">
            <button
              onClick={() => setActiveTab("builder")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === "builder"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Builder</span>
            </button>
            <button
              onClick={() => setActiveTab("preview")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === "preview"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview</span>
            </button>
          </div>

          <button
            onClick={handleSaveSchema}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? "Saving..." : "Save Form"}</span>
          </button>
        </div>
      </div>

      {/* Project Header Banner */}
      <div className="glass-panel p-6 rounded-3xl border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 text-xs text-indigo-400 font-mono mb-1">
            <span>SCHEMA REVISION v{project?.schemaVersion || 1}</span>
            <span>•</span>
            <span>{fields.length} {fields.length === 1 ? "FIELD" : "FIELDS"}</span>
          </div>
          <h1 className="text-2xl font-black text-white">{project?.title}</h1>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">
            {project?.description || "No description provided."}
          </p>
        </div>

        {/* Public/Private Settings Pill */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 pt-4 md:pt-0 border-t md:border-t-0 border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={savingSettings}
              onClick={handleTogglePublic}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                isPublic
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : "bg-slate-800/80 border-slate-700 text-slate-300"
              }`}
            >
              {isPublic ? (
                <>
                  <Globe className="w-4 h-4 text-emerald-400" />
                  <span>Allow anonymous submissions</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-slate-400" />
                  <span>Authenticated submissions only</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <AlertNotice type="error" message={error} fields={fieldErrors} onClose={() => setError("")} />
      <AlertNotice type="success" message={successMsg} onClose={() => setSuccessMsg("")} />

      {/* Main Tab Content */}
      {activeTab === "builder" ? (
        <div className="space-y-4">
          {fields.length === 0 ? (
            <div className="py-16 text-center glass-panel rounded-3xl p-8 border-dashed border-slate-800">
              <div className="w-12 h-12 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center mx-auto mb-3">
                <Plus className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-white">This form has no fields yet</h3>
              <p className="text-xs text-slate-400 mt-1 mb-5">
                Click the button below to add your first question. An empty form can also be saved.
              </p>
              <button
                type="button"
                onClick={handleAddField}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-all"
              >
                <Plus className="w-4 h-4" /> Add Field
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {fields.map((field, idx) => (
                <FieldEditor
                  key={field.id || idx}
                  field={field}
                  index={idx}
                  totalFields={fields.length}
                  onChange={(updated) => handleFieldChange(idx, updated)}
                  onRemove={() => handleRemoveField(idx)}
                  onMoveUp={() => handleMoveUp(idx)}
                  onMoveDown={() => handleMoveDown(idx)}
                />
              ))}

              <div className="flex items-center justify-center pt-2">
                <button
                  type="button"
                  onClick={handleAddField}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-dashed border-slate-700 hover:border-indigo-500 text-slate-300 hover:text-indigo-400 text-xs font-semibold transition-all bg-slate-900/40 hover:bg-slate-900"
                >
                  <Plus className="w-4 h-4" /> Add Another Question
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Live Interactive Preview */
        <div className="glass-panel p-8 rounded-3xl border border-slate-800 space-y-6 max-w-3xl mx-auto">
          <div className="border-b border-slate-800 pb-4">
            <span className="text-[10px] font-mono uppercase bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 px-2 py-0.5 rounded">
              Interactive Preview
            </span>
            <h2 className="text-xl font-bold text-white mt-2">{project?.title}</h2>
            <p className="text-xs text-slate-400 mt-1">{project?.description}</p>
          </div>

          {fields.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No fields configured in this form yet.
            </div>
          ) : (
            <div className="space-y-6">
              {fields.map((f, i) => (
                <div key={f.id || i} className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-200">
                    {f.label || `Untitled Question ${i + 1}`}
                    {f.required && <span className="text-rose-400 ml-1">*</span>}
                  </label>

                  {f.type === "text" && (
                    <input
                      type="text"
                      disabled
                      placeholder="Respondent text input..."
                      className="w-full px-3.5 py-2 text-sm bg-slate-950/60 border border-slate-800 rounded-xl text-slate-400 placeholder-slate-600 cursor-not-allowed"
                    />
                  )}

                  {f.type === "multiple_choice" && (
                    <div className="space-y-2">
                      {(f.options || []).map((opt, oIdx) => (
                        <label key={oIdx} className="flex items-center gap-2 text-xs text-slate-300">
                          <input type="radio" disabled name={f.id} className="text-indigo-600" />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {f.type === "rating" && (
                    <div className="flex items-center gap-2">
                      {Array.from(
                        { length: (f.max ?? 5) - (f.min ?? 1) + 1 },
                        (_, idx) => (f.min ?? 1) + idx
                      ).map((val) => (
                        <button
                          key={val}
                          type="button"
                          disabled
                          className="w-9 h-9 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-slate-400 cursor-not-allowed"
                        >
                          {val}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
