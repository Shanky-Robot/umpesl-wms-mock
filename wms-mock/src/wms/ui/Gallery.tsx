// /__ui – v1.5 component gallery: every shared part from src/wms/ui in light and dark, side by side (BA prompt v1.5 §4).
import { useState } from 'react'
import { Icon, ICON_NAMES } from './Icon'
import { UiButton, Heading, Section, Field, TextInput, SelectInput, MobileInput, PasswordInput, TagInput, CodeInput, Note, Progress, FileCard, Switch, Segmented } from './kit'
import { Status } from '../modules/shr/kit'

const TREE = [{ id: 'd1', name: 'DMA-01', children: [{ id: 'd1a', name: 'Sub-DMA 1A' }, { id: 'd1b', name: 'Sub-DMA 1B' }] }, { id: 'd2', name: 'DMA-02', children: [{ id: 'd2a', name: 'Sub-DMA 2A' }] }, { id: 'd3', name: 'DMA-03', disabled: 'Another ULB' }]

function Panel({ dark }: { dark: boolean }) {
  const [tags, setTags] = useState<string[]>(['d1', 'd2a']); const [code, setCode] = useState('482'); const [on, setOn] = useState(true); const [seg, setSeg] = useState<'a' | 'b'>('a'); const [pw, setPw] = useState('Water@2026')
  return (<div className={dark ? 'dark' : ''} style={{ flex: 1, minWidth: 0 }}><div className="v12" style={{ background: 'var(--bg-base)', color: 'var(--fg-base)', padding: 24, display: 'flex', flexDirection: 'column', gap: 24, border: '1px solid var(--border-base)', borderRadius: 12 }} data-testid={dark ? 'ui-dark' : 'ui-light'}>
    <Heading icon="tune" title={dark ? 'Dark (derived)' : 'Light (Figma)'} sub="Every value comes from theme/tokens.css." />
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><UiButton kind="pri">Primary</UiButton><UiButton>Secondary</UiButton><UiButton kind="ghost">Ghost</UiButton><UiButton kind="danger">Danger</UiButton><UiButton kind="pri" disabled>Disabled</UiButton><UiButton busy>Busy</UiButton>
      <button className="btn btn-primary">Pill primary</button><button className="btn btn-secondary">Pill secondary</button></div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{['active', 'invited', 'pending', 'locked', 'suspended', 'failed', 'draft', 'live'].map(v => <Status key={v} v={v} />)}</div>
    <Section title="Form section" desc="176 px title column, fields two per row.">
      <Field label="Text" htmlFor={'g-t' + dark}><TextInput id={'g-t' + dark} placeholder="Placeholder" /></Field>
      <Field label="With error" htmlFor={'g-e' + dark} error="Enter a valid email address."><TextInput id={'g-e' + dark} defaultValue="kiran@umpesl" invalid /></Field>
      <Field label="Select" htmlFor={'g-s' + dark}><SelectInput id={'g-s' + dark} value="7" onChange={() => {}} options={[['7', '7 days'], ['30', '30 days']]} /></Field>
      <Field label="Mobile" htmlFor={'g-m' + dark} hint="10 digits."><MobileInput id={'g-m' + dark} value="98100 12345" onChange={() => {}} /></Field>
      <Field label="Password" htmlFor={'g-p' + dark}><PasswordInput id={'g-p' + dark} value={pw} onChange={setPw} /></Field>
      <Field label="Switch and segmented"><div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><Switch on={on} onChange={setOn} label="Example switch" /><Segmented label="Example" value={seg} onChange={setSeg} options={[['a', 'Circle'], ['b', 'ULB']]} /></div></Field>
      <Field full label="Tag input with scope tree" htmlFor={'g-g' + dark} hint="A DMA includes its Sub-DMAs."><TagInput id={'g-g' + dark} tree value={tags} onChange={setTags} options={TREE} group="Jhansi · 3 DMAs" /></Field>
    </Section>
    <div><b style={{ fontWeight: 500 }}>Code input</b><div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}><CodeInput value={code} onChange={setCode} label={'Gallery code ' + dark} /><CodeInput value="111111" onChange={() => {}} state="err" label={'Wrong ' + dark} /><CodeInput value="123456" onChange={() => {}} state="ok" disabled label={'Accepted ' + dark} /></div></div>
    <Note>Info note. Invitations go out at go-live.</Note><Note tone="warn" title="Go-live is blocked.">5 of 7 checks passed.</Note><Note tone="err">The code is incorrect or has expired. 4 tries left.</Note><Note tone="ok">Code accepted.</Note>
    <FileCard name="staff_jhansi.csv" meta="24 rows · checked just now" action={<UiButton size="sm">Replace file</UiButton>} />
    <div className="ui-card" style={{ padding: 16 }}><Progress steps={['Accept invitation', 'Set your password', 'Two-factor sign-in', 'Open the console']} current={1} /></div>
    <table className="t"><thead><tr><th>Name</th><th>Role</th><th>State</th></tr></thead><tbody><tr><td>Seema Rao</td><td>Control Room Operator</td><td><Status v="active" /></td></tr><tr><td>Rahul Gupta</td><td>Field Engineer</td><td><Status v="locked" /></td></tr></tbody></table>
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', color: 'var(--fg-subtle)' }}>{ICON_NAMES.map(n => <span key={n} title={n}><Icon name={n} size={20} label={n} /></span>)}</div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{['revenue', 'unbilled', 'apparent', 'loss'].map(k => <span key={k} className="ui-pill"><i style={{ width: 10, height: 10, borderRadius: 2, background: `var(--iwa-${k})`, marginRight: 6 }} />IWA {k}</span>)}</div>
  </div></div>)
}

export function UiGallery() {
  return (<div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16, minHeight: '100vh', background: 'var(--bg-subtle)' }} data-screen-id="DEV-UI">
    <div className="v12"><Heading title="UI gallery · v1.5" sub="Shared components rebuilt from the Figma “WMS” file, in light and dark. Dev page, not a product screen." /></div>
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}><Panel dark={false} /><Panel dark /></div>
  </div>)
}
