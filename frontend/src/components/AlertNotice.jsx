import React from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from "lucide-react";

export const AlertNotice = ({ type = "error", message, fields = null, onClose }) => {
  if (!message && (!fields || fields.length === 0)) return null;

  const styles = {
    error: "bg-rose-950/60 border-rose-800/80 text-rose-200",
    warning: "bg-amber-950/60 border-amber-800/80 text-amber-200",
    success: "bg-emerald-950/60 border-emerald-800/80 text-emerald-200",
    info: "bg-indigo-950/60 border-indigo-800/80 text-indigo-200",
  };

  const icons = {
    error: <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />,
    warning: <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />,
    success: <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />,
    info: <Info className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />,
  };

  return (
    <div className={`p-4 rounded-xl border backdrop-blur-md shadow-lg ${styles[type] || styles.error} flex items-start justify-between gap-3 animate-in fade-in duration-200 my-3`}>
      <div className="flex items-start gap-3">
        {icons[type] || icons.error}
        <div className="text-sm">
          {message && <div className="font-medium">{message}</div>}
          {fields && fields.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs opacity-90 list-disc list-inside">
              {fields.map((f, i) => (
                <li key={i}>
                  <span className="font-semibold text-white/90">{f.field}:</span> {f.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="text-white/60 hover:text-white p-1 rounded-lg transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
