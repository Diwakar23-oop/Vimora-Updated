import React, { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export default function WorkspaceDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  return <dialog ref={dialog} className="adm-edit-dialog" aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="adm-edit-surface">
      <header className="adm-edit-head"><h2 id={heading}>{title}</h2>
        <button type="button" className="adm-icon-btn" aria-label="Close dialog" onClick={onClose}><X size={18} /></button>
      </header>
      <div className="adm-edit-body">{children}</div>
    </div>
  </dialog>;
}
