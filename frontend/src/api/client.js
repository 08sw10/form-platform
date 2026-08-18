import { auth } from "../firebase";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

/**
 * Custom API Error class carrying structured machine code, HTTP status, and field errors.
 */
export class ApiError extends Error {
  constructor(message, code = "internal_error", status = 500, fields = null) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

/**
 * Core fetch wrapper that communicates with the FastAPI backend.
 */
async function request(endpoint, options = {}, requiresAuth = true) {
  const url = `${API_BASE_URL}${endpoint}`;
  const headers = {
    "Content-Type": "application/json",
    ...options.headers,
  };

  // Attach token if required and user is logged in
  if (requiresAuth && auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      headers["Authorization"] = `Bearer ${token}`;
    } catch (e) {
      console.error("Failed to acquire Firebase ID token:", e);
    }
  }

  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
    });
  } catch (networkErr) {
    // Network failure (offline, DNS failure, CORS block)
    throw new ApiError(
      "Can't reach the server. Please check your internet connection or backend status.",
      "network_error",
      0
    );
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return null;
  }

  // Check for file download response (Content-Disposition)
  const disposition = response.headers.get("Content-Disposition");
  if (disposition && disposition.includes("attachment")) {
    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      throw new ApiError(
        errJson.error || "Export failed",
        errJson.code || "export_failed",
        response.status
      );
    }
    return response.blob();
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMsg = data?.error || response.statusText || "Something went wrong";
    const errorCode = data?.code || "internal_error";
    const errorFields = data?.fields || null;

    // Handle 401 unauthenticated
    if (response.status === 401 || errorCode === "unauthenticated") {
      if (window.location.pathname !== "/login" && window.location.pathname !== "/register" && !window.location.pathname.startsWith("/public/")) {
        window.location.href = "/login";
      }
    }

    throw new ApiError(errorMsg, errorCode, response.status, errorFields);
  }

  return data;
}

export const api = {
  // Projects
  getProjects: () => request("/v1/projects", { method: "GET" }),
  createProject: (data) => request("/v1/projects", { method: "POST", body: JSON.stringify(data) }),
  getProject: (id) => request(`/v1/projects/${id}`, { method: "GET" }),
  updateProject: (id, data) => request(`/v1/projects/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  updateSchema: (id, schema) => request(`/v1/projects/${id}/schema`, { method: "PUT", body: JSON.stringify(schema) }),
  deleteProject: (id) => request(`/v1/projects/${id}`, { method: "DELETE" }),

  // Collaborators
  getCollaborators: (id) => request(`/v1/projects/${id}/collaborators`, { method: "GET" }),
  searchUsers: (email) => request(`/v1/users/search?email=${encodeURIComponent(email)}`, { method: "GET" }),
  addCollaborator: (id, data) => request(`/v1/projects/${id}/collaborators`, { method: "POST", body: JSON.stringify(data) }),
  updateCollaborator: (id, uid, data) => request(`/v1/projects/${id}/collaborators/${uid}`, { method: "PUT", body: JSON.stringify(data) }),
  removeCollaborator: (id, uid) => request(`/v1/projects/${id}/collaborators/${uid}`, { method: "DELETE" }),

  // Submissions (Authenticated)
  submitAuthenticated: (id, responses) => request(`/v1/projects/${id}/submit`, { method: "POST", body: JSON.stringify({ responses }) }),
  getSubmissions: (id, limit = 20, cursor = null) => {
    let url = `/v1/projects/${id}/submissions?limit=${limit}`;
    if (cursor) url += `&cursor=${encodeURIComponent(cursor)}`;
    return request(url, { method: "GET" });
  },
  getSubmission: (id, subId) => request(`/v1/projects/${id}/submissions/${subId}`, { method: "GET" }),
  deleteSubmission: (id, subId) => request(`/v1/projects/${id}/submissions/${subId}`, { method: "DELETE" }),
  exportSubmissions: (id, format = "csv") => request(`/v1/projects/${id}/export?format=${format}`, { method: "GET" }),

  // Public (No token required)
  getPublicProject: (id) => request(`/v1/public/projects/${id}`, { method: "GET" }, false),
  submitPublic: (id, responses) => request(`/v1/public/projects/${id}/submit`, { method: "POST", body: JSON.stringify({ responses }) }, false),
};
