// v1.5 shared components rebuilt from the Figma "WMS" file (sections 01-Invite, 03-Bulk invite, 02-Onboarding,
// "Onboarding components"). Styling lives in ui.css and reads only tokens.
import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Icon'
import './ui.css'

export { Icon }

/** Full-screen pages, dialogs and drawers render on <body> (outside the shell's scroll and stacking), inside a .v12 scope. */
export function Layer({ children }: { children: React.ReactNode }) { return createPortal(<div className="v12 ui-layer">{children}</div>, document.body) }
export type { IconName }

type Btn = React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'pri' | 'sec' | 'ghost' | 'danger'; size?: 'sm' | 'wz'; icon?: IconName; busy?: boolean }
/** Rectangular button used inside full-screen forms (radius 6; the wizard uses radius 8). */
export function UiButton({ kind = 'sec', size, icon, busy, children, className, ...rest }: Btn) {
  return <button type="button" {...rest} className={['ui-btn', 'is-' + kind, size, className].filter(Boolean).join(' ')} aria-busy={busy || undefined}>
    {busy ? <Icon name="progress_activity" size={16} className="spin" /> : icon && <Icon name={icon} size={16} />}{children}</button>
}

/** Full-screen task page: close + esc chip + title on top, a 720 px column, and a footer (Figma S-09). */
export function FocusPage({ icon, title, onClose, footer, children, testid, screenId }: { icon: IconName; title: string; onClose: () => void; footer?: React.ReactNode; children: React.ReactNode; testid?: string; screenId?: string }) {
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.ui-dim, .ui-pop')) onClose() }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [onClose])
  return (<Layer><div className="ui-fp" role="dialog" aria-modal="true" aria-label={title} data-testid={testid} data-screen-id={screenId}>
    <div className="ui-fp-top"><button className="ui-fp-x" aria-label="Close" onClick={onClose}><Icon name="close" size={16} /></button><span className="ui-kbd" aria-hidden>esc</span>
      <span className="ui-fp-title"><Icon name={icon} size={20} />{title}</span></div>
    <div className="ui-fp-body"><div className="ui-fp-col">{children}</div></div>
    {footer && <div className="ui-fp-foot">{footer}</div>}
  </div></Layer>)
}

export function Heading({ icon, title, sub, level = 1 }: { icon?: IconName; title: React.ReactNode; sub?: React.ReactNode; level?: 1 | 2 }) {
  const H = level === 1 ? 'h1' : 'h2'
  return <div className="ui-h"><H>{icon && <Icon name={icon} size={26} />}{title}</H>{sub && <p>{sub}</p>}</div>
}

export function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return <section className="ui-sec" aria-label={title}><div className="ui-sec-t"><b>{title}</b>{desc && <p>{desc}</p>}</div><div className="ui-fields">{children}</div></section>
}

export function Field({ label, hint, error, ok, full, htmlFor, children }: { label: string; hint?: React.ReactNode; error?: string; ok?: string; full?: boolean; htmlFor?: string; children: React.ReactNode }) {
  return <div className={'ui-fld' + (full ? ' full' : '')}><label htmlFor={htmlFor}>{label}</label>{children}
    {error ? <span className="ui-err" role="alert"><Icon name="error" size={14} />{error}</span> : ok ? <span className="ui-ok"><Icon name="check_circle" size={14} />{ok}</span> : hint ? <span className="ui-hint">{hint}</span> : null}</div>
}

export const TextInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(({ invalid, className, ...p }, ref) =>
  <input ref={ref} {...p} className={'ui-in' + (className ? ' ' + className : '')} aria-invalid={invalid || undefined} />)

export function SelectInput({ value, onChange, options, invalid, id, placeholder, disabled, label }: { value: string; onChange: (v: string) => void; options: [string, string][]; invalid?: boolean; id?: string; placeholder?: string; disabled?: boolean; label?: string }) {
  return <select id={id} className="ui-in" value={value} onChange={e => onChange(e.target.value)} aria-invalid={invalid || undefined} disabled={disabled} aria-label={label}>
    {placeholder && <option value="" disabled>{placeholder}</option>}{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
}

/** Indian mobile number with a fixed +91 prefix (Figma "Mobile input", E-US-03). */
export function MobileInput({ value, onChange, invalid, id }: { value: string; onChange: (v: string) => void; invalid?: boolean; id?: string }) {
  return <div className="ui-box" aria-invalid={invalid || undefined}><span className="pre">+91</span>
    <input id={id} inputMode="numeric" autoComplete="tel-national" placeholder="10-digit number" value={value} onChange={e => onChange(e.target.value.replace(/[^\d ]/g, '').slice(0, 11))} aria-invalid={invalid || undefined} /></div>
}

export function PasswordInput({ value, onChange, id, invalid, autoComplete = 'new-password' }: { value: string; onChange: (v: string) => void; id?: string; invalid?: boolean; autoComplete?: string }) {
  const [show, setShow] = useState(false)
  return <div className="ui-box" aria-invalid={invalid || undefined}><input id={id} type={show ? 'text' : 'password'} value={value} autoComplete={autoComplete} onChange={e => onChange(e.target.value)} />
    <button type="button" className="eye" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(!show)}><Icon name={show ? 'visibility_off' : 'visibility'} size={16} /></button></div>
}

export interface TreeNode { id: string; name: string; children?: TreeNode[]; disabled?: string }
/** Tag multi-select with an optional scope tree (Figma "Tag input", "Scope tag", "Scope tree row"). */
export function TagInput({ value, onChange, options, tree, group, placeholder = 'Add more', id, invalid, single }: { value: string[]; onChange: (v: string[]) => void; options?: TreeNode[]; tree?: boolean; group?: string; placeholder?: string; id?: string; invalid?: boolean; single?: boolean }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [exp, setExp] = useState<Record<string, boolean>>({}); const box = useRef<HTMLDivElement>(null); const pid = useId()
  useEffect(() => { if (open) requestAnimationFrame(() => document.getElementById(pid)?.scrollIntoView({ block: 'nearest' })) }, [open])
  useEffect(() => { if (!open) return; const f = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }; document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f) }, [open])
  const all = useMemo(() => { const m = new Map<string, TreeNode & { parent?: string }>(); const walk = (ns: TreeNode[] = [], parent?: string) => ns.forEach(n => { m.set(n.id, { ...n, parent }); walk(n.children, n.id) }); walk(options); return m }, [options])
  const name = (k: string) => all.get(k)?.name || k
  const toggle = (n: TreeNode) => {
    if (n.disabled) return
    if (single) { onChange(value.includes(n.id) ? [] : [n.id]); return }
    const kids = (n.children || []).map(c => c.id)
    if (value.includes(n.id)) onChange(value.filter(v => v !== n.id))
    else onChange([...value.filter(v => !kids.includes(v) && v !== all.get(n.id)?.parent), n.id])
  }
  const state = (n: TreeNode) => value.includes(n.id) || (all.get(n.id)?.parent && value.includes(all.get(n.id)!.parent!)) ? 'on' : (n.children || []).some(c => value.includes(c.id)) ? 'mix' : ''
  const match = (n: TreeNode): boolean => !q || n.name.toLowerCase().includes(q.toLowerCase()) || (n.children || []).some(match)
  const row = (n: TreeNode, depth: number): React.ReactNode => { if (!match(n)) return null; const s = state(n); const kids = n.children || []; const sel = kids.filter(c => value.includes(c.id)).length
    return <React.Fragment key={n.id}><div className={'ui-row' + (n.disabled ? ' dis' : '')} role="option" aria-selected={s === 'on'} aria-disabled={!!n.disabled || undefined} title={n.disabled} style={{ paddingLeft: 8 + depth * 20 }} onClick={() => toggle(n)} data-node={n.id}>
      {tree && <button type="button" className="chev" aria-label={exp[n.id] ? 'Collapse' : 'Expand'} tabIndex={-1} onClick={e => { e.stopPropagation(); if (kids.length) setExp({ ...exp, [n.id]: !exp[n.id] }) }}>{kids.length ? <Icon name={exp[n.id] ? 'keyboard_arrow_down' : 'chevron_right'} size={16} /> : null}</button>}
      <span className={'ui-cb ' + s} aria-hidden>{s === 'on' ? <Icon name="check" size={12} /> : s === 'mix' ? <i style={{ width: 8, height: 2, background: 'currentColor', display: 'block' }} /> : null}</span>
      <span className="nm">{n.name}</span>
      {n.disabled ? <span className="meta">{n.disabled}</span> : kids.length ? <span className="meta">{s === 'on' ? `Includes ${kids.length} Sub-DMA${kids.length > 1 ? 's' : ''}` : sel ? `${sel} of ${kids.length} Sub-DMAs` : `${kids.length} Sub-DMA${kids.length > 1 ? 's' : ''}`}</span> : null}
    </div>{tree && exp[n.id] && kids.map(c => row(c, depth + 1))}</React.Fragment> }
  return (<div className="ui-tags" ref={box}>
    <div className="ui-box" aria-invalid={invalid || undefined} style={open ? { borderColor: 'var(--fg-interactive)' } : undefined} onClick={() => setOpen(true)}>
      {value.map(v => <span className="ui-tag" key={v}>{name(v)}<button type="button" aria-label={`Remove ${name(v)}`} onClick={e => { e.stopPropagation(); onChange(value.filter(x => x !== v)) }}><Icon name="close" size={12} /></button></span>)}
      <input id={id} role="combobox" aria-expanded={open} aria-controls={pid} value={q} placeholder={value.length && single ? '' : placeholder} onChange={e => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } if (e.key === 'Backspace' && !q && value.length) onChange(value.slice(0, -1)) }} />
      <Icon name="unfold_more" size={16} className="text-ui-fg-muted" />
    </div>
    {open && <div className="ui-pop down" id={pid} role="listbox" aria-multiselectable={!single}>{group && <div className="grp">{group}</div>}{(options || []).map(n => row(n, 0))}</div>}
  </div>)
}

/** Six boxes in two groups of three (Figma "Code input": empty, typing, complete, wrong, accepted, locked). */
export function CodeInput({ value, onChange, onComplete, state, disabled, label = 'Six-digit code' }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; state?: 'err' | 'ok'; disabled?: boolean; label?: string }) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  useEffect(() => { if (!disabled) refs.current[Math.min(value.length, 5)]?.focus() }, [disabled])
  useEffect(() => { if (value === '' && !disabled) refs.current[0]?.focus() }, [value])
  const set = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 6); onChange(d); refs.current[Math.min(d.length, 5)]?.focus(); if (d.length === 6) onComplete?.(d) }
  const box = (i: number) => <input key={i} ref={el => { refs.current[i] = el }} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={1} aria-label={`${label}, digit ${i + 1}`} disabled={disabled} value={value[i] || ''}
    onChange={e => { const ch = e.target.value.replace(/\D/g, ''); if (!ch) return; set((value.slice(0, i) + ch).slice(0, 6)) }}
    onKeyDown={e => { if (e.key === 'Backspace') { e.preventDefault(); set(value.slice(0, value[i] ? i : Math.max(0, i - 1))) } if (e.key === 'ArrowLeft') refs.current[i - 1]?.focus(); if (e.key === 'ArrowRight') refs.current[i + 1]?.focus() }}
    onPaste={e => { e.preventDefault(); set(e.clipboardData.getData('text')) }} />
  return <div className={'ui-code' + (state ? ' ' + state : '')} role="group" aria-label={label}>{[0, 1, 2].map(box)}<span className="dash" aria-hidden />{[3, 4, 5].map(box)}
    {/* one hidden field so scripts and password managers can fill all six at once */}
    <input type="text" aria-label={label} className="sr-only" tabIndex={-1} value={value} onChange={e => set(e.target.value)} /></div>
}

export function Note({ tone = 'info', children, title }: { tone?: 'info' | 'warn' | 'err' | 'ok'; children: React.ReactNode; title?: string }) {
  const icon: IconName = tone === 'info' ? 'info' : tone === 'ok' ? 'check_circle' : tone === 'warn' ? 'warning' : 'error'
  return <div className={'ui-note ' + tone} role={tone === 'err' ? 'alert' : 'status'}><Icon name={icon} size={16} /><div>{title && <b>{title} </b>}{children}</div></div>
}

/** "Your progress" list on the sign-up side card (Figma "Invite / Progress step"). */
export function Progress({ steps, current }: { steps: string[]; current: number }) {
  return <div><div className="flex justify-between" style={{ marginBottom: 12 }}><b style={{ fontWeight: 500 }}>Your progress</b><span className="ui-hint">Step {current + 1} of {steps.length}</span></div>
    <ol className="ui-prog">{steps.map((s, i) => <li key={s} className={i < current ? 'done' : i === current ? 'cur' : ''} aria-current={i === current ? 'step' : undefined}><span className="dot">{i < current && <Icon name="check" size={14} />}</span>{s}</li>)}</ol></div>
}

export function FileCard({ name, meta, action, icon = 'table_view', children }: { name: string; meta: React.ReactNode; action?: React.ReactNode; icon?: IconName; children?: React.ReactNode }) {
  return <div className="ui-card"><div className="ui-file"><span className="ic"><Icon name={icon} size={18} /></span><div className="nm"><b>{name}</b><small>{meta}</small></div>{action}</div>{children}</div>
}

export function Dialog({ title, children, footer, onClose, testid }: { title: string; children: React.ReactNode; footer: React.ReactNode; onClose: () => void; testid?: string }) {
  useEffect(() => { const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [onClose])
  return <Layer><div className="ui-dim" onClick={onClose}><div className="ui-dlg" role="alertdialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()} data-testid={testid}><div className="b"><h2>{title}</h2>{children}</div><div className="f">{footer}</div></div></div></Layer>
}

export function SideDrawer({ title, children, footer, onClose }: { title: string; children: React.ReactNode; footer: React.ReactNode; onClose: () => void }) {
  return <Layer><div className="ui-dim" style={{ placeItems: 'stretch' }} onClick={onClose}><div className="ui-drawer" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
    <div className="h">{title}<button className="ui-fp-x" aria-label="Close" onClick={onClose}><Icon name="close" size={16} /></button></div><div className="b">{children}</div><div className="f">{footer}</div></div></div></Layer>
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" className="ui-switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return <div className="ui-seg" role="group" aria-label={label}>{options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}</div>
}

/** Sign-up frame: brand bar, the task on the left, the invitation card on the right (Figma S-02, S-24). */
export function AuthFrame({ children, side, screenId }: { children: React.ReactNode; side?: React.ReactNode; screenId?: string }) {
  return <div className="ui-auth" data-screen-id={screenId}><header className="ui-auth-top"><span className="ui-auth-brand"><i aria-hidden>W</i>UMPESL WMS</span><a className="ui-link" style={{ textDecoration: 'none' }} href="mailto:support@umpesl.example">Need help?</a></header>
    {side ? <div className="ui-auth-body"><main className="ui-auth-main">{children}</main><aside className="ui-card ui-side">{side}</aside></div> : <main>{children}</main>}</div>
}
