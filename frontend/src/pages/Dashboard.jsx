import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../api/client";
import {
  Plus,
  FileText,
  Users,
  Database,
  Globe,
  Lock,
  Trash2,
  ExternalLink,
  Share2,
  Check,
  Edit3,
} from "lucide-react";
import { AlertNotice } from "../components/AlertNotice";

export const Dashboard = () => {
  const { currentUser } = useAuth();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  // New Project Form state
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const [modalError, setModalError] = useState("");

  const fetchProjects = async () => {
    try {
      setLoading(true);
      setError("");
      const data = await api.getProjects();
      setProjects(data || []);
    } catch (err) {
      console.error(err);
      setError(err.message || "Failed to load projects");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  const handleCreateProject = async (e) => {
    e.preventDefault();
    setModalError("");
    setCreating(true);

    try {
      await api.createProject({
        title: newTitle.trim(),
        description: newDesc.trim(),
      });
      setNewTitle("");
      setNewDesc("");
      setShowCreateModal(false);
      await fetchProjects();
    } catch (err) {
      setModalError(err.message || "Failed to create project");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteProject = async (projectId, title) => {
    if (!window.confirm(`Are you sure you want to delete "${title}"?`)) return;

    try {
      await api.deleteProject(projectId);
      await fetchProjects();
    } catch (err) {
      setError(err.message || "Failed to delete project");
    }
  };

  const handleCopyLink = (projectId) => {
    const url = `${window.location.origin}/public/${projectId}`;
    navigator.clipboard.writeText(url);
    setCopiedId(projectId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const getUserRole = (project) => {
    const collab = project.collaborators?.find((c) => c.uid === currentUser?.uid);
    return collab ? collab.role : "viewer";
  };

  const getRoleBadgeStyle = (role) => {
    switch (role) {
      case "owner":
        return "bg-amber-500/10 text-amber-400 border-amber-500/20";
      case "editor":
        return "bg-indigo-500/10 text-indigo-400 border-indigo-500/20";
      default:
        return "bg-slate-500/10 text-slate-400 border-slate-500/20";
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-8 border-b border-slate-800/80">
        <div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight">
            Your Projects
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage forms, configure schemas, analyze submissions, and collaborate
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm shadow-lg shadow-indigo-600/25 transition-all hover:scale-[1.02] active:scale-[0.98]"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </button>
      </div>

      <AlertNotice type="error" message={error} onClose={() => setError("")} />

      {/* Loading state */}
      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3">
          <div className="w-9 h-9 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-xs text-slate-400">Loading your workspace...</p>
        </div>
      ) : projects.length === 0 ? (
        /* Empty state */
        <div className="py-20 text-center glass-panel rounded-3xl p-12 mt-8 max-w-xl mx-auto border-dashed border-slate-800">
          <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mx-auto mb-4">
            <FileText className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-white">No projects yet</h3>
          <p className="text-sm text-slate-400 mt-1 mb-6">
            Create your first dynamic form to start collecting responses securely.
          </p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-md shadow-indigo-600/30 transition-all"
          >
            <Plus className="w-4 h-4" /> Create Form
          </button>
        </div>
      ) : (
        /* Projects Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
          {projects.map((project) => {
            const role = getUserRole(project);
            const isOwner = role === "owner";
            const fieldCount = project.schema?.fields?.length || 0;

            return (
              <div
                key={project.projectId}
                className="glass-card rounded-2xl p-6 flex flex-col justify-between transition-all hover:shadow-xl hover:shadow-indigo-500/5 group"
              >
                <div>
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <span
                      className={`text-[11px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${getRoleBadgeStyle(
                        role
                      )}`}
                    >
                      {role}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {project.isPublic ? (
                        <span className="flex items-center gap-1 text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md">
                          <Globe className="w-3 h-3" /> Public
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-[11px] text-slate-400 bg-slate-800 border border-slate-700 px-2 py-0.5 rounded-md">
                          <Lock className="w-3 h-3" /> Private
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Title & Description */}
                  <h3 className="text-lg font-bold text-white group-hover:text-indigo-300 transition-colors line-clamp-1">
                    {project.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2 min-h-[32px]">
                    {project.description || "No description provided."}
                  </p>

                  {/* Meta Stats */}
                  <div className="flex items-center gap-4 text-xs text-slate-400 mt-4 pt-3 border-t border-slate-800/60 font-mono">
                    <div>
                      <span className="text-slate-200 font-semibold">{fieldCount}</span>{" "}
                      {fieldCount === 1 ? "field" : "fields"}
                    </div>
                    <div>
                      v<span className="text-slate-200 font-semibold">{project.schemaVersion}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {new Date(project.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-6 pt-4 border-t border-slate-800/60 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to={`/projects/${project.projectId}/builder`}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700/50 transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Builder</span>
                    </Link>

                    <Link
                      to={`/projects/${project.projectId}/submissions`}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700/50 transition-colors"
                    >
                      <Database className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Data</span>
                    </Link>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/projects/${project.projectId}/collaborators`}
                        className="p-1.5 rounded-lg bg-slate-800/50 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
                        title="Collaborators"
                      >
                        <Users className="w-3.5 h-3.5" />
                      </Link>

                      <Link
                        to={`/projects/${project.projectId}/submit`}
                        className="p-1.5 rounded-lg bg-slate-800/50 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
                        title="Open Authenticated Form"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Link>

                      {project.isPublic && (
                        <button
                          onClick={() => handleCopyLink(project.projectId)}
                          className="p-1.5 rounded-lg bg-slate-800/50 hover:bg-slate-700 text-slate-400 hover:text-indigo-400 transition-colors flex items-center gap-1"
                          title="Copy Public Link"
                        >
                          {copiedId === project.projectId ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Share2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    {isOwner && (
                      <button
                        onClick={() => handleDeleteProject(project.projectId, project.title)}
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors"
                        title="Delete Project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Project Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="glass-panel w-full max-w-lg p-6 sm:p-8 rounded-3xl border border-slate-700/80 shadow-2xl space-y-6">
            <div>
              <h3 className="text-xl font-bold text-white">Create New Project</h3>
              <p className="text-xs text-slate-400 mt-1">
                Configure basic details for your form project.
              </p>
            </div>

            <AlertNotice type="error" message={modalError} onClose={() => setModalError("")} />

            <form onSubmit={handleCreateProject} className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <label className="font-semibold text-slate-300">Project Title</label>
                  <span className="text-slate-500 text-[11px]">{newTitle.length}/150</span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Customer Feedback Survey 2026"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <label className="font-semibold text-slate-300">Description (Optional)</label>
                  <span className="text-slate-500 text-[11px]">{newDesc.length}/2000</span>
                </div>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Briefly describe the purpose of this form..."
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !newTitle.trim()}
                  className="px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Create Project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
