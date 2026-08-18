import React from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { Navbar } from "./components/Navbar";
import { PrivateRoute } from "./components/PrivateRoute";

// Pages
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { Dashboard } from "./pages/Dashboard";
import { FormBuilder } from "./pages/FormBuilder";
import { FormViewer } from "./pages/FormViewer";
import { PublicFormPage } from "./pages/PublicFormPage";
import { SubmissionsTable } from "./pages/SubmissionsTable";
import { CollaboratorManagement } from "./pages/CollaboratorManagement";

export const App = () => {
  return (
    <AuthProvider>
      <Router>
        <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 font-sans">
          <Navbar />
          <main className="flex-1">
            <Routes>
              {/* Public Unauthenticated Routes */}
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/public/:id" element={<PublicFormPage />} />

              {/* Protected Authenticated Routes */}
              <Route
                path="/dashboard"
                element={
                  <PrivateRoute>
                    <Dashboard />
                  </PrivateRoute>
                }
              />
              <Route
                path="/projects/:id/builder"
                element={
                  <PrivateRoute>
                    <FormBuilder />
                  </PrivateRoute>
                }
              />
              <Route
                path="/projects/:id/submit"
                element={
                  <PrivateRoute>
                    <FormViewer />
                  </PrivateRoute>
                }
              />
              <Route
                path="/projects/:id/submissions"
                element={
                  <PrivateRoute>
                    <SubmissionsTable />
                  </PrivateRoute>
                }
              />
              <Route
                path="/projects/:id/collaborators"
                element={
                  <PrivateRoute>
                    <CollaboratorManagement />
                  </PrivateRoute>
                }
              />

              {/* Default Redirects */}
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </main>
        </div>
      </Router>
    </AuthProvider>
  );
};

export default App;
