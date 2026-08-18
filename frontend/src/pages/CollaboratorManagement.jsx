import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../contexts/AuthContext";
import {
  ArrowLeft,
  Users,
  UserPlus,
  Trash2,
  Search,
  Shield,
  CheckCircle2,
  AlertCircle,
  Mail,
  User,
} from "lucide-react";
import { AlertNotice } from "../components/AlertNotice";

export const CollaboratorManagement = () => {
  const { id } = useParams();
  const { currentUser } = useAuth();
  const [project, setProject] = useState(null);
  const [collaborators, setCollaborators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Search state
  const [searchEmail, setSearchEmail] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState(null);
  const [searchError, setSearchError] = useState("");
  const [selectedRole, setSelectedRole] = useState("editor");
  const [adding, setAdding] = useState(false);

  const fetchCollaborators = async () => {
    try {
      setLoading(true);
      setError("");
      const [projData, collabsData] = await Promise.all([
        api.getProject(id),
        api.getCollaborators(id),
      ]);
      setProject(projData);
      setCollaborators(collabsData || []);
    } catch (err) {
      setError(err.message || "Failed to load collaborators");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCollaborators();
  }, [id]);

  const handleSearchUser = async (e) => {
    e.preventDefault();
    setSearchError("");
    setSearchResult(null);
    if (!searchEmail.trim()) return;

    setSearching(true);
    try {
      const user = await api.searchUsers(searchEmail.trim());
      setSearchResult(user);
    } catch (err) {
      if (err.code === "not_found") {
        setSearchError(`No registered user found with email "${searchEmail}". They must sign in at least once.`);
      } else if (err.code === "not_project_owner") {
        setSearchError("Only project owners are permitted to search users.");
      } else {
        setSearchError(err.message || "Failed to search user");
      }
    } finally {
      setSearching(false);
    }
  };

  const handleAddCollaborator = async () => {
    if (!searchResult) return;
    setAdding(true);
    setError("");
    try {
      const updated = await api.addCollaborator(id, {
        uid: searchResult.uid,
        role: selectedRole,
      });
      setCollaborators(updated);
      setSearchResult(null);
      setSearchEmail("");
      setSuccessMsg(`Added ${searchResult.email} as ${selectedRole}`);
      setTimeout(() => setSuccessMsg(""), 3500);
    } catch (err) {
      if (err.code === "collaborator_exists") {
        setError("This user is already a collaborator on this project.");
      } else if (err.code === "collaborator_limit") {
        setError("Maximum collaborator limit (100) reached for this project.");
      } else {
        setError(err.message || "Failed to add collaborator");
      }
    } finally {
      setAdding(false);
    }
  };

  const handleUpdateRole = async (uid, newRole) => {
    setError("");
    try {
      const updated = await api.updateCollaborator(id, uid, { role: newRole });
      setCollaborators(updated);
      setSuccessMsg("Role updated successfully");
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch (err) {
      if (err.code === "last_owner") {
        setError("Cannot demote the last remaining owner of the project.");
      } else {
        setError(err.message || "Failed to update role");
      }
    }
  };

  const handleRemoveCollaborator = async (uid) => {
    if (!window.confirm("Are you sure you want to remove this collaborator?")) return;
    setError("");
    try {
      const updated = await api.removeCollaborator(id, uid);
      setCollaborators(updated);
      setSuccessMsg("Collaborator removed");
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch (err) {
      if (err.code === "last_owner") {
        setError("Cannot remove the last remaining owner of the project.");
      } else {
        setError(err.message || "Failed to remove collaborator");
      }
    }
  };

  const userRole = project?.collaborators?.find((c) => c.uid === currentUser?.uid)?.role || "viewer";
  const isOwner = userRole === "owner";

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Back button */}
      <Link
        to="/dashboard"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Dashboard
      </Link>

      {/* Header Banner */}
      <div className="glass-panel p-6 sm:p-8 rounded-3xl border border-slate-800 space-y-2">
        <div className="flex items-center gap-2 text-xs font-mono text-indigo-400">
          <Users className="w-4 h-4" />
          <span>TEAM & ACCESS CONTROL</span>
        </div>
        <h1 className="text-2xl font-black text-white">{project?.title}</h1>
        <p className="text-xs text-slate-400 max-w-2xl">
          Manage roles and permissions. Strict hierarchy: <strong>Owner &gt; Editor &gt; Viewer</strong>.
        </p>
      </div>

      <AlertNotice type="error" message={error} onClose={() => setError("")} />
      <AlertNotice type="success" message={successMsg} onClose={() => setSuccessMsg("")} />

      {/* Add Collaborator Section (Owners only) */}
      {isOwner && (
        <div className="glass-panel p-6 sm:p-8 rounded-3xl border border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white">Add Collaborator</h2>
          </div>
          <p className="text-xs text-slate-400">
            Search for registered users by their exact email address.
          </p>

          <form onSubmit={handleSearchUser} className="flex gap-2">
            <div className="relative flex-1">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
              <input
                type="email"
                required
                value={searchEmail}
                onChange={(e) => setSearchEmail(e.target.value)}
                placeholder="colleague@example.com"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !searchEmail.trim()}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-all disabled:opacity-50"
            >
              {searching ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Search</span>
                </>
              )}
            </button>
          </form>

          {searchError && (
            <AlertNotice type="warning" message={searchError} onClose={() => setSearchError("")} />
          )}

          {/* User Found Card */}
          {searchResult && (
            <div className="p-4 rounded-2xl bg-indigo-950/30 border border-indigo-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-3 animate-in fade-in">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center font-bold">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">
                    {searchResult.displayName || searchResult.email}
                  </div>
                  <div className="text-xs font-mono text-slate-400">{searchResult.email}</div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="viewer">Viewer (Read & Export)</option>
                  <option value="editor">Editor (Edit Schema & Delete Submissions)</option>
                  <option value="owner">Owner (Full Control)</option>
                </select>

                <button
                  type="button"
                  onClick={handleAddCollaborator}
                  disabled={adding}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl shadow-md transition-all disabled:opacity-50"
                >
                  {adding ? "Adding..." : "Add to Project"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Collaborators List */}
      <div className="glass-panel p-6 sm:p-8 rounded-3xl border border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white">
            Current Collaborators ({collaborators.length})
          </h2>
        </div>

        <div className="divide-y divide-slate-800/80">
          {collaborators.map((collab) => {
            const isSelf = collab.uid === currentUser?.uid;

            return (
              <div
                key={collab.uid}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700/60 flex items-center justify-center text-slate-300 font-mono text-xs">
                    {collab.uid.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-slate-200">
                        {collab.uid}
                      </span>
                      {isSelf && (
                        <span className="text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded-full border border-slate-700">
                          You
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {isOwner ? (
                    <select
                      value={collab.role}
                      onChange={(e) => handleUpdateRole(collab.uid, e.target.value)}
                      className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-indigo-500 font-medium"
                    >
                      <option value="owner">Owner</option>
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  ) : (
                    <span className="text-xs font-mono font-bold uppercase tracking-wider px-3 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300">
                      {collab.role}
                    </span>
                  )}

                  {isOwner && (
                    <button
                      onClick={() => handleRemoveCollaborator(collab.uid)}
                      className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 transition-colors"
                      title="Remove Collaborator"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
