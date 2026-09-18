"use client";

type UnsavedChangesModalProps = {
  open: boolean;
  saving?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
};

export function UnsavedChangesModal({
  open,
  saving,
  onSave,
  onDiscard,
  onCancel,
}: UnsavedChangesModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#1A1A1A] border border-white/10 p-5 text-white shadow-2xl">
        <h2 className="text-[16px] font-bold">Unsaved changes</h2>
        <p className="text-[13px] text-gray-400 mt-2 leading-relaxed">
          You have edits that are not saved. Save them before leaving, or discard them.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button
            onClick={onSave}
            disabled={saving}
            className="w-full py-2.5 rounded-xl bg-[#00E5FF] text-black text-[13px] font-bold hover:bg-[#00c2d9] disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
          <button
            onClick={onDiscard}
            disabled={saving}
            className="w-full py-2.5 rounded-xl bg-white/10 text-[13px] font-semibold hover:bg-white/15 disabled:opacity-50"
          >
            Discard
          </button>
          <button
            onClick={onCancel}
            disabled={saving}
            className="w-full py-2 text-[12px] text-gray-400 hover:text-white disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
