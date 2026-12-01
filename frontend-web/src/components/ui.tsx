'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { STATUS_META, initials, type DeliveryStatus } from '../lib/deliveries'

export function StatusChip({ status, live = false }: { status: DeliveryStatus; live?: boolean }) {
  const meta = STATUS_META[status]
  return (
    <span className={`rt-chip rt-tone--${meta.tone}`}>
      {live && <span className="rt-live-dot" aria-hidden="true" />}
      {meta.label}
    </span>
  )
}

export function Avatar({ name, size = 'md' }: { name: string | null; size?: 'sm' | 'md' | 'lg' }) {
  return <span className={`rt-avatar rt-avatar--${size}`} aria-hidden="true">{initials(name)}</span>
}

export function StatePanel({ kind, title, children, action }: { kind: 'loading' | 'error' | 'empty'; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={`rt-state rt-state--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {kind === 'loading' && <span className="rt-spinner" aria-hidden="true" />}
      <p className="rt-state__title">{title}</p>
      {children && <p className="rt-state__text">{children}</p>}
      {action}
    </div>
  )
}

/** Diálogo modal com o <dialog> nativo: prende o foco e fecha com Esc. */
export function Dialog({ open, title, description, onClose, children }: { open: boolean; title: string; description?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="rt-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
    >
      {open && (
        <div className="rt-dialog__body">
          <h2 id={titleId}>{title}</h2>
          {description && <p className="rt-muted">{description}</p>}
          {children}
        </div>
      )}
    </dialog>
  )
}

export function ConfirmDialog({ open, title, description, confirmLabel, danger, onConfirm, onClose }: {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  danger: boolean
  onConfirm: () => Promise<void>
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const confirm = async () => {
    setBusy(true)
    try {
      await onConfirm()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} title={title} description={description} onClose={busy ? () => {} : onClose}>
      <div className="rt-dialog__actions">
        <button type="button" className="rt-btn rt-btn--ghost" onClick={onClose} disabled={busy}>Voltar</button>
        <button type="button" className={`rt-btn ${danger ? 'rt-btn--danger' : 'rt-btn--primary'}`} onClick={confirm} disabled={busy}>
          {busy ? 'Aguarde…' : confirmLabel}
        </button>
      </div>
    </Dialog>
  )
}
