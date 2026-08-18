import React from "react";
import { Trash2, ChevronUp, ChevronDown, Plus, X, Type, List, Star } from "lucide-react";

export const FieldEditor = ({
  field,
  index,
  totalFields,
  onChange,
  onRemove,
  onMoveUp,
  onMoveDown,
}) => {
  const handleTypeChange = (newType) => {
    const updated = { ...field, type: newType };
    if (newType === "multiple_choice" && (!field.options || field.options.length === 0)) {
      updated.options = ["Option 1", "Option 2"];
    }
    if (newType === "rating") {
      updated.min = field.min ?? 1;
      updated.max = field.max ?? 5;
    }
    onChange(updated);
  };

  const handleOptionChange = (optIdx, value) => {
    const options = [...(field.options || [])];
    options[optIdx] = value;
    onChange({ ...field, options });
  };

  const handleAddOption = () => {
    const options = [...(field.options || [])];
    if (options.length < 50) {
      options.push(`Option ${options.length + 1}`);
      onChange({ ...field, options });
    }
  };

  const handleRemoveOption = (optIdx) => {
    const options = (field.options || []).filter((_, i) => i !== optIdx);
    onChange({ ...field, options });
  };

  return (
    <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg hover:border-slate-700/80 transition-all">
      {/* Header / Controls */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-mono font-bold flex items-center justify-center">
            {index + 1}
          </span>
          <span className="text-xs font-mono text-slate-400">ID:</span>
          <input
            type="text"
            value={field.id || ""}
            onChange={(e) => onChange({ ...field, id: e.target.value.replace(/[^a-zA-Z0-9_]/g, "") })}
            placeholder="field_id"
            className="w-32 px-2.5 py-1 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={onMoveUp}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed text-slate-300 transition-colors"
            title="Move Up"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={index === totalFields - 1}
            onClick={onMoveDown}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed text-slate-300 transition-colors"
            title="Move Down"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 transition-colors ml-1"
            title="Remove Field"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Field Main Properties */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
        {/* Field Label */}
        <div className="md:col-span-2 space-y-1.5">
          <div className="flex justify-between items-center text-xs">
            <label className="font-medium text-slate-300">Question / Label</label>
            <span className="text-slate-500 text-[11px]">
              {(field.label || "").length}/300
            </span>
          </div>
          <input
            type="text"
            maxLength={300}
            value={field.label || ""}
            onChange={(e) => onChange({ ...field, label: e.target.value })}
            placeholder="e.g., What is your full name?"
            className="w-full px-3.5 py-2 text-sm bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
          />
        </div>

        {/* Field Type Selector */}
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-300">Field Type</label>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => handleTypeChange("text")}
              className={`flex flex-col items-center py-1.5 px-2 rounded-lg text-xs font-medium transition-all ${
                field.type === "text"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Type className="w-3.5 h-3.5 mb-0.5" />
              <span>Text</span>
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange("multiple_choice")}
              className={`flex flex-col items-center py-1.5 px-2 rounded-lg text-xs font-medium transition-all ${
                field.type === "multiple_choice"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <List className="w-3.5 h-3.5 mb-0.5" />
              <span>Choice</span>
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange("rating")}
              className={`flex flex-col items-center py-1.5 px-2 rounded-lg text-xs font-medium transition-all ${
                field.type === "rating"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Star className="w-3.5 h-3.5 mb-0.5" />
              <span>Rating</span>
            </button>
          </div>
        </div>
      </div>

      {/* Required Toggle */}
      <div className="flex items-center gap-2 mt-4 pt-3 border-t border-slate-800/60">
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={!!field.required}
            onChange={(e) => onChange({ ...field, required: e.target.checked })}
            className="sr-only peer"
          />
          <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
          <span className="ml-2.5 text-xs font-medium text-slate-300">Required question</span>
        </label>
      </div>

      {/* Type Specific Configuration */}
      {field.type === "multiple_choice" && (
        <div className="mt-4 pt-3 border-t border-slate-800/60 space-y-2">
          <div className="flex justify-between items-center text-xs font-medium text-slate-300">
            <span>Options ({(field.options || []).length}/50)</span>
            <button
              type="button"
              disabled={(field.options || []).length >= 50}
              onClick={handleAddOption}
              className="flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Add Option
            </button>
          </div>

          <div className="space-y-2">
            {(field.options || []).map((opt, optIdx) => (
              <div key={optIdx} className="flex items-center gap-2">
                <span className="w-4 text-center text-xs text-slate-500 font-mono">
                  {optIdx + 1}.
                </span>
                <input
                  type="text"
                  maxLength={200}
                  value={opt}
                  onChange={(e) => handleOptionChange(optIdx, e.target.value)}
                  placeholder={`Option ${optIdx + 1}`}
                  className="flex-1 px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  disabled={(field.options || []).length <= 1}
                  onClick={() => handleRemoveOption(optIdx)}
                  className="p-1 text-slate-500 hover:text-rose-400 disabled:opacity-20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {field.type === "rating" && (
        <div className="mt-4 pt-3 border-t border-slate-800/60 flex items-center gap-4 text-xs">
          <div className="space-y-1">
            <label className="block text-slate-400 font-medium">Min Bound (0-100)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={field.min ?? 1}
              onChange={(e) => onChange({ ...field, min: parseInt(e.target.value, 10) || 0 })}
              className="w-24 px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-indigo-500 font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-slate-400 font-medium">Max Bound (0-100)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={field.max ?? 5}
              onChange={(e) => onChange({ ...field, max: parseInt(e.target.value, 10) || 5 })}
              className="w-24 px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-indigo-500 font-mono"
            />
          </div>
        </div>
      )}
    </div>
  );
};
