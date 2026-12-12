// Citizen portal (PTL-01..11, Phase 1 Expansion): public pages per ULB in Hindi and English, OTP sign-in shared with the
// consumer app. Shows approved water-quality values only. Opens per ULB only when Expansion is on for that ULB.
import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from '@medusajs/ui'
import type { Screen } from '../spec/registry'
import { byId } from '../spec/registry'
import { api } from '../lib/api'
import { ui, useUi } from '../lib/ui-state'
import { safeStorage } from '@mock/storage'
import { getDB, now } from '@mock/db'
import { fmtDate, fmtTime, fmtDateTime, fmtNum, fmtINR } from '../lib/format'
import { Loading, ErrorBanner } from '../modules/shr/kit'
import { LineChart } from '../modules/shr/charts'
import { cnToken } from '../mobile/Consumer'

const UK = 'wms-ptl-ulb'
const route = (id: string) => byId.get(id)?.route || '/portal'
const capi = <T = any,>(path: string, opts: { method?: string; body?: unknown } = {}) => api<T>(path, { ...opts, auth: cnToken.get() })
function useP<T = any>(path: string | null, auth = false, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState<any>(null); const [loading, setLoading] = useState(!!path)
  const load = React.useCallback(() => { if (!path) return; setLoading(true); (auth ? capi<T>(path) : api<T>(path, { auth: null })).then(d => { setData(d); setError(null) }).catch(setError).finally(() => setLoading(false)) }, [path, ...deps])
  useEffect(() => { load() }, [load]); return { data, error, loading, reload: load }
}
const L = (en: string, hi: string) => ({ en, hi })
const NAV: [string, { en: string; hi: string }][] = [['PTL-01', L('Home', 'होम')], ['PTL-02', L('Outages', 'आपूर्ति बाधा')], ['PTL-03', L('Supply timings', 'आपूर्ति समय')], ['PTL-04', L('Water quality', 'पानी की गुणवत्ता')], ['PTL-05', L('Lodge a complaint', 'शिकायत दर्ज करें')], ['PTL-06', L('Track complaint', 'शिकायत की स्थिति')], ['PTL-08', L('My consumption', 'मेरा उपयोग')], ['PTL-09', L('Bills', 'बिल')], ['PTL-10', L('Information', 'जानकारी')]]

function useLang() { const { lang } = useUi(); const hi = lang === 'hi'; return { hi, lang, tx: (x: { en: string; hi: string }) => hi ? x.hi : x.en, t: (en: string, h: string) => hi ? h : en } }
function useUlb() { const [u, setU] = useState(safeStorage.get(UK) || 'ulb_jhs'); return { ulb: u, set: (x: string) => { safeStorage.set(UK, x); setU(x) } } }

function Shell({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  const { hi, lang, tx, t } = useLang(); const { ulb, set } = useUlb(); const ulbs = useP<any>('/public/v1/ulbs'); const signed = !!cnToken.get(); const nav = useNavigate()
  const name = ulbs.data?.data.find((x: any) => x.id === ulb)?.name || 'Jhansi'
  return <div className="ptl" lang={lang} data-screen-id={id}>
    <a className="sr-only ptl-skip" href="#ptl-main">{t('Skip to content', 'मुख्य सामग्री पर जाएँ')}</a>
    <header className="ptl-hd">
      <div className="ptl-brand"><svg width="32" height="32" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="var(--tag-blue-bg)" /><path d="M20 9c5 7 8 11 8 15a8 8 0 0 1-16 0c0-4 3-8 8-15Z" fill="#3B82F6" /></svg><div><b>{t('Jal Kal', 'जल कल')} {name}</b><small>{t('Citizen water portal', 'नागरिक जल पोर्टल')} · <span className="exptag">EXP</span></small></div></div>
      <span style={{ flex: 1 }} />
      <label className="ptl-ulb">{t('City', 'शहर')} <select className="inp" value={ulb} onChange={e => set(e.target.value)}>{(ulbs.data?.data || [{ id: 'ulb_jhs', name: 'Jhansi', live: true }]).filter((x: any) => x.live).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <button className="btn btn-secondary" onClick={() => ui.set({ lang: hi ? 'en' : 'hi' })} aria-label="Change language / भाषा बदलें">{hi ? 'English' : 'हिन्दी'}</button>
      {signed ? <button className="btn btn-secondary" onClick={async () => { try { await api('/auth/logout', { method: 'POST', auth: cnToken.get() }) } catch { /* ignore */ } cnToken.set(null); toast.success(t('Signed out', 'साइन आउट हो गए')); nav(route('PTL-01')) }}>{t('Sign out', 'साइन आउट')}</button> : <Link className="btn btn-primary" to={route('PTL-07')}>{t('Sign in', 'साइन इन')}</Link>}
    </header>
    <nav className="ptl-nav" aria-label={t('Portal sections', 'पोर्टल अनुभाग')}>{NAV.map(([k, l]) => <Link key={k} to={route(k)} className={k === id ? 'on' : ''} aria-current={k === id ? 'page' : undefined}>{tx(l)}</Link>)}</nav>
    <main id="ptl-main" className="ptl-main"><h1>{title}</h1>{children}</main>
    <footer className="ptl-ft"><Link to={route('PTL-11')}>{t('Accessibility statement', 'सुगम्यता वक्तव्य')}</Link><Link to={route('PTL-11') + '#privacy'}>{t('Privacy notice', 'गोपनीयता सूचना')}</Link><Link to={route('PTL-10')}>{t('Contact', 'संपर्क')}</Link><span>Demo build · mock data · {fmtDate(now())} IST</span></footer>
  </div>
}
function useBoard() { const { ulb } = useUlb(); return useP<any>(`/public/v1/ulbs/${ulb}/board`, false, [ulb]) }
const Closed = ({ e }: { e: any }) => { const { t } = useLang(); return e?.status === 403 ? <div className="ban info"><span className="exptag">EXP</span> {t('The citizen portal is not open for this city yet. Choose Jhansi or Lakhimpur, or turn on Phase 1 Expansion in Demo controls.', 'इस शहर के लिए नागरिक पोर्टल अभी नहीं खुला है। झाँसी या लखीमपुर चुनें।')} <Link to="/__demo">Demo controls</Link></div> : <ErrorBanner e={e} /> }
function NeedSignIn() { const { t } = useLang(); return <div className="ban info">{t('Sign in with your mobile number to see this page.', 'यह पेज देखने के लिए मोबाइल नंबर से साइन इन करें।')} <Link to={route('PTL-07') + '?next=' + encodeURIComponent(window.location.pathname)}>{t('Sign in', 'साइन इन')}</Link></div> }

// ------------------------------------------------------------------ pages
function Home() {
  const { t, tx } = useLang(); const b = useBoard()
  return <Shell id="PTL-01" title={t('Water services in your city', 'आपके शहर की जल सेवाएँ')}>
    {b.loading ? <Loading /> : b.error ? <Closed e={b.error} /> : <>
      {b.data.outages.length > 0 && <div className="ban warn"><b>{t('Supply interruptions', 'आपूर्ति बाधा')}: {b.data.outages.length}</b> · <Link to={route('PTL-02')}>{t('See the outage board', 'सूचना बोर्ड देखें')}</Link></div>}
      <div className="ptl-tiles">{NAV.slice(1).map(([k, l]) => <Link key={k} className="card ptl-tile" to={route(k)}><b>{tx(l)}</b></Link>)}</div>
      <p className="txt s">{t('Updated', 'अद्यतन')} {fmtDateTime(b.data.updated_at)}</p>
    </>}
  </Shell>
}
function Outages() {
  const { t, hi } = useLang(); const b = useBoard()
  return <Shell id="PTL-02" title={t('Outage board and announcements', 'आपूर्ति बाधा और घोषणाएँ')}>
    {b.loading ? <Loading /> : b.error ? <Closed e={b.error} /> : <>
      <h2>{t('Supply interruptions', 'आपूर्ति बाधा')}</h2>
      {b.data.outages.length === 0 ? <p>{t('No interruptions now or planned.', 'अभी या आगे कोई रुकावट नहीं।')}</p> : <div className="ptl-list">{b.data.outages.map((o: any) => <article key={o.id} className="card ptl-card"><span className={'bdg ' + (o.status === 'live' ? 'b-red' : 'b-orange')}>{o.status === 'live' ? t('Now', 'अभी') : t('Planned', 'निर्धारित')}</span> <b>{o.area}</b><p>{hi ? o.message_hi : o.message_en}</p><small className="txt s">{fmtDateTime(o.from)} – {fmtDateTime(o.to)}</small></article>)}</div>}
      <h2>{t('Announcements', 'घोषणाएँ')}</h2>
      {b.data.announcements.length === 0 ? <p>{t('No announcements.', 'कोई घोषणा नहीं।')}</p> : b.data.announcements.map((a: any) => <article key={a.id} className="card ptl-card"><b>{a.title}</b><p>{hi ? a.body_hi : a.body_en}</p><small className="txt s">{t('Published', 'प्रकाशित')} {a.publish ? fmtDate(a.publish) : '—'}</small></article>)}
    </>}
  </Shell>
}
function Timings() {
  const { t } = useLang(); const b = useBoard(); const [q, setQ] = useState('')
  return <Shell id="PTL-03" title={t('Supply timings', 'आपूर्ति समय')}>
    {b.loading ? <Loading /> : b.error ? <Closed e={b.error} /> : <>
      <input className="inp" type="search" aria-label={t('Search area', 'क्षेत्र खोजें')} placeholder={t('Search area', 'क्षेत्र खोजें')} value={q} onChange={e => setQ(e.target.value)} />
      <table className="t ptl-t"><thead><tr><th>{t('Area', 'क्षेत्र')}</th><th>{t('Morning', 'सुबह')}</th><th>{t('Evening', 'शाम')}</th></tr></thead><tbody>{b.data.supply.filter((s: any) => s.area.toLowerCase().includes(q.toLowerCase())).map((s: any) => <tr key={s.area}><td>{s.area}</td><td>{s.morning}</td><td>{s.evening}</td></tr>)}</tbody></table>
      <p className="txt s">{t('Timings can change during repairs; check the outage board.', 'मरम्मत के समय बदलाव हो सकता है; सूचना बोर्ड देखें।')}</p>
    </>}
  </Shell>
}
function Quality() {
  const { t } = useLang(); const b = useBoard()
  return <Shell id="PTL-04" title={t('Public water quality', 'सार्वजनिक जल गुणवत्ता')}>
    {b.loading ? <Loading /> : b.error ? <Closed e={b.error} /> : (() => { const w = b.data.water_quality; return <>
      <p>{t('Approved lab values compared with IS 10500. Last updated', 'प्रमाणित लैब मान, IS 10500 से तुलना। अंतिम अद्यतन')} {fmtDateTime(w.updated_at)} · {w.approved_by}</p>
      <table className="t ptl-t"><thead><tr><th>{t('Site', 'स्थान')}</th><th>{t('Residual chlorine', 'अवशिष्ट क्लोरीन')} ({w.limits.cl})</th><th>{t('Turbidity', 'गंदलापन')} ({w.limits.ntu})</th><th>pH ({w.limits.ph})</th><th>{t('Result', 'परिणाम')}</th></tr></thead>
        <tbody>{w.sites.map((s: any) => <tr key={s.site}><td>{s.site}</td><td>{fmtNum(s.cl, 2)} mg/L</td><td>{fmtNum(s.ntu, 1)} NTU</td><td>{fmtNum(s.ph, 1)}</td><td><span className={'bdg ' + (s.ok ? 'b-green' : 'b-red')}>{s.ok ? t('Within limits', 'सीमा में') : t('Outside limits', 'सीमा से बाहर')}</span></td></tr>)}</tbody></table>
      <p className="txt s">{t('Live sensor readings are not published; only values approved by the Jal Kal lab are shown.', 'लाइव सेंसर रीडिंग प्रकाशित नहीं होती; केवल जल कल लैब द्वारा प्रमाणित मान दिखाए जाते हैं।')}</p>
    </> })()}
  </Shell>
}
function Lodge() {
  const { t, hi } = useLang(); const me = useP<any>(cnToken.get() ? '/consumer/v1/me' : null, true); const cats = useP<any>(cnToken.get() ? '/consumer/v1/complaints' : null, true)
  const [conn, setConn] = useState(''); const [cat, setCat] = useState(''); const [sub, setSub] = useState(''); const [desc, setDesc] = useState(''); const [photos, setPhotos] = useState(0); const [err, setErr] = useState(''); const [done, setDone] = useState<any>(null)
  const row = cats.data?.categories.find((c: any) => c.category === cat)
  const submit = async () => { setErr(''); try { const r = await capi<any>('/consumer/v1/complaints', { body: { connection: conn || me.data.connections[0].consumer_no, category: cat, sub, description: desc, photos, channel: 'Portal' } }); setDone(r) } catch (e: any) { setErr(e?.message || 'Error') } }
  return <Shell id="PTL-05" title={t('Lodge a complaint', 'शिकायत दर्ज करें')}>
    {!cnToken.get() ? <NeedSignIn /> : me.loading || cats.loading ? <Loading /> : me.error ? <ErrorBanner e={me.error} /> : done ? <div className="ban ok" role="status"><b>{t('Complaint registered', 'शिकायत दर्ज हुई')}: {done.complaint.id}</b><br />{t(`Target: resolved within ${done.sla_h} hours.`, `लक्ष्य: ${done.sla_h} घंटे में हल।`)} <Link to={route('PTL-06') + '?id=' + done.complaint.id}>{t('Track it', 'स्थिति देखें')}</Link></div> : <div className="ptl-form">
      <label>{t('Connection', 'कनेक्शन')}<select className="inp" value={conn} onChange={e => setConn(e.target.value)}>{me.data.connections.map((c: any) => <option key={c.consumer_no} value={c.consumer_no}>{c.consumer_no} · {c.address}</option>)}</select></label>
      <label>{t('Problem', 'समस्या')}<select className="inp" value={cat} onChange={e => { setCat(e.target.value); setSub('') }}><option value="">—</option>{cats.data.categories.map((c: any) => <option key={c.category}>{c.category}</option>)}</select></label>
      {row && <label>{t('Details', 'विवरण')}<select className="inp" value={sub} onChange={e => setSub(e.target.value)}><option value="">—</option>{row.subs.map((s: string) => <option key={s}>{s}</option>)}</select></label>}
      <label>{t('Describe the problem', 'समस्या लिखें')}<textarea className="inp" rows={4} value={desc} onChange={e => setDesc(e.target.value)} /></label>
      <div>{t('Photos', 'फ़ोटो')}{row?.photo ? t(' (required)', ' (ज़रूरी)') : ''}: {photos} <button className="btn btn-secondary" onClick={() => setPhotos(photos + 1)}>{t('Add photo', 'फ़ोटो जोड़ें')}</button></div>
      {err && <div className="ban err" role="alert">{err}</div>}
      <button className="btn btn-primary" onClick={submit}>{t('Submit complaint', 'शिकायत जमा करें')}</button>
      <p className="txt s">{hi ? 'आपकी शिकायत सीधे जल कल नियंत्रण कक्ष को जाती है।' : 'Your complaint goes straight to the Jal Kal control room.'}</p>
    </div>}
  </Shell>
}
function Track() {
  const { t } = useLang(); const sp = new URLSearchParams(window.location.search); const [id, setId] = useState(sp.get('id') || ''); const [m, setM] = useState(''); const [res, setRes] = useState<any>(null); const [err, setErr] = useState('')
  const go = async () => { setErr(''); setRes(null); try { setRes(await api<any>(`/public/v1/complaints/${encodeURIComponent(id.trim())}${m ? '?m=' + m : ''}`, { auth: null })) } catch (e: any) { setErr(e?.message || 'Error') } }
  useEffect(() => { if (sp.get('id')) go() }, [])
  const ST: Record<string, string> = { new: t('Received', 'प्राप्त'), assigned: t('Assigned', 'सौंपा गया'), in_progress: t('Work in progress', 'कार्य जारी'), resolved: t('Resolved', 'हल हो गई'), closed: t('Closed', 'बंद') }
  return <Shell id="PTL-06" title={t('Track complaint by ID', 'शिकायत आईडी से स्थिति')}>
    <form className="ptl-form ptl-row" onSubmit={e => { e.preventDefault(); go() }}>
      <label>{t('Complaint ID', 'शिकायत आईडी')}<input className="inp" value={id} onChange={e => setId(e.target.value)} placeholder="CMP-JHS-0821" /></label>
      <label>{t('Last 4 digits of mobile (optional)', 'मोबाइल के अंतिम 4 अंक (वैकल्पिक)')}<input className="inp" inputMode="numeric" maxLength={4} value={m} onChange={e => setM(e.target.value.replace(/\D/g, ''))} /></label>
      <button className="btn btn-primary" type="submit" disabled={!id.trim()}>{t('Check status', 'स्थिति देखें')}</button>
    </form>
    {err && <div className="ban err" role="alert">{err}</div>}
    {res && (() => { const c = res.complaint; return <div className="card ptl-card"><b>{c.id} · {c.category}</b> <span className="bdg b-blue">{ST[c.status] || c.status}</span><p>{t('Area', 'क्षेत्र')} {c.area} · {t('raised', 'दर्ज')} {fmtDateTime(c.raised_at)}</p>
      <ol className="ptl-tl">{c.events.map((e: any, i: number) => <li key={i}><b>{e.what}</b> <small className="txt s">{fmtDateTime(e.at)}</small></li>)}</ol>
      <p className="txt s">{t('Personal details are not shown on this public page.', 'इस सार्वजनिक पेज पर व्यक्तिगत जानकारी नहीं दिखाई जाती।')}</p></div> })()}
  </Shell>
}
function SignIn() {
  const { t } = useLang(); const nav = useNavigate(); const next = new URLSearchParams(window.location.search).get('next'); const preview = !getDB().flags.sms_enabled
  const [mobile, setMobile] = useState('9876543221'); const [sent, setSent] = useState(false); const [otp, setOtp] = useState(''); const [err, setErr] = useState('')
  const req = async () => { setErr(''); try { await api('/consumer/v1/auth/otp/request', { body: { mobile }, auth: null }); setSent(true) } catch (e: any) { setErr(e?.message) } }
  const ver = async () => { setErr(''); try { const r = await api<any>('/consumer/v1/auth/otp/verify', { body: { mobile, code: otp }, auth: null }); cnToken.set(r.token); toast.success(t('Signed in', 'साइन इन हो गए')); nav(next || route('PTL-08')) } catch (e: any) { setErr(e?.message) } }
  return <Shell id="PTL-07" title={t('Sign in with mobile OTP', 'मोबाइल ओटीपी से साइन इन')}>
    {preview && <div className="ban warn"><b>{t('Preview mode', 'पूर्वावलोकन मोड')}</b> · {t('SMS is not live yet. Use the demo OTP 123456.', 'SMS अभी चालू नहीं है। डेमो ओटीपी 123456 डालें।')}</div>}
    <form className="ptl-form" onSubmit={e => { e.preventDefault(); sent ? ver() : req() }}>
      <label>{t('Mobile number', 'मोबाइल नंबर')}<input className="inp" inputMode="numeric" autoComplete="tel" maxLength={10} value={mobile} onChange={e => setMobile(e.target.value.replace(/\D/g, ''))} /></label>
      {sent && <label>OTP<input className="inp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} /></label>}
      {err && <div className="ban err" role="alert">{err}</div>}
      <button className="btn btn-primary" type="submit">{sent ? t('Verify and sign in', 'सत्यापित करें') : t('Get OTP', 'ओटीपी पाएँ')}</button>
    </form>
    <p className="txt s">Demo build · 9876543221 · OTP 123456</p>
  </Shell>
}
function Consumption() {
  const { t, hi } = useLang(); const signed = !!cnToken.get(); const me = useP<any>(signed ? '/consumer/v1/me' : null, true); const [c, setC] = useState('')
  const no = c || me.data?.connections[0]?.consumer_no; const u = useP<any>(no ? `/consumer/v1/connections/${encodeURIComponent(no)}/usage?days=30` : null, true, [no])
  return <Shell id="PTL-08" title={t('My consumption', 'मेरा उपयोग')}>
    {!signed ? <NeedSignIn /> : me.loading || !me.data ? <Loading /> : <>
      <label className="ptl-ulb">{t('Connection', 'कनेक्शन')} <select className="inp" value={no} onChange={e => setC(e.target.value)}>{me.data.connections.map((x: any) => <option key={x.consumer_no}>{x.consumer_no}</option>)}</select></label>
      {u.loading || !u.data ? <Loading /> : u.error ? <ErrorBanner e={u.error} /> : <>
        {u.data.note && <div className="ban warn">{u.data.note}</div>}
        <LineChart title={t('Daily use (kL)', 'दैनिक उपयोग (किलोलीटर)')} height={220} dec={2} zero labels={u.data.days.map((x: any) => fmtDate(x.date).slice(0, 5))} series={[{ name: t('Your home', 'आपका घर'), values: u.data.days.map((x: any) => x.kl) }, { name: t('Similar homes', 'समान घर'), values: u.data.days.map(() => u.data.similar_kl), color: 2, dashed: true }]} />
        <p className="txt s">{t('Data up to', 'डेटा तक')} {u.data.data_date ? fmtDate(u.data.data_date) : '—'} · {hi ? 'मीटर डेटा दिन में एक बार आता है; यह लाइव नहीं है।' : 'Meter data arrives once a day; this is not live.'}</p>
      </>}
    </>}
  </Shell>
}
function Bills() {
  const { t } = useLang(); const signed = !!cnToken.get(); const me = useP<any>(signed ? '/consumer/v1/me' : null, true); const no = me.data?.connections[0]?.consumer_no
  const b = useP<any>(no ? `/consumer/v1/connections/${encodeURIComponent(no)}/bills` : null, true, [no])
  return <Shell id="PTL-09" title={t('Billing history and bill PDF', 'बिल इतिहास और बिल PDF')}>
    {!signed ? <NeedSignIn /> : b.loading || !b.data ? <Loading /> : b.error ? <ErrorBanner e={b.error} /> : <>
      <table className="t ptl-t"><thead><tr><th>{t('Month', 'महीना')}</th><th>{t('Bill no.', 'बिल नं.')}</th><th>{t('Use', 'उपयोग')}</th><th>{t('Amount', 'राशि')}</th><th>{t('Status', 'स्थिति')}</th><th>PDF</th></tr></thead>
        <tbody>{b.data.data.map((x: any) => <tr key={x.id}><td>{x.label}</td><td>{x.id}</td><td>{x.kl} kL{x.estimated ? ' · ' + t('estimated', 'अनुमानित') : ''}</td><td>{fmtINR(x.amount, 2)}</td><td><span className={'bdg ' + (x.state === 'paid' ? 'b-green' : x.state === 'part-paid' ? 'b-orange' : 'b-red')}>{x.state === 'paid' ? t('Paid', 'भुगतान हुआ') : x.state === 'part-paid' ? t('Part paid', 'आंशिक') : t('Not paid', 'बाकी')}</span></td><td><Link to={'/print/web-m3-15?bill=' + x.id}>{t('View', 'देखें')}</Link></td></tr>)}</tbody></table>
      <p className="txt s">{t('Pay at a Jal Kal counter. Online payment is not available in Phase 1.', 'जल कल काउंटर पर भुगतान करें। फेज़ 1 में ऑनलाइन भुगतान उपलब्ध नहीं है।')}</p>
    </>}
  </Shell>
}
function Info() {
  const { t } = useLang()
  const sec: [string, string, string][] = [[t('About Jal Kal', 'जल कल के बारे में'), 'about', t('Jal Kal Vibhag supplies piped water in the city under the Nagar Nigam. The WMS helps track supply, losses and complaints.', 'जल कल विभाग नगर निगम के अंतर्गत शहर में पाइप से पानी की आपूर्ति करता है।')],
    [t('How to apply for a new connection', 'नया कनेक्शन कैसे लें'), 'apply', t('Visit the ULB counter with an ID proof, property papers and the form. A site visit follows within 7 working days.', 'पहचान पत्र, संपत्ति के कागज़ और फ़ॉर्म के साथ ULB काउंटर पर जाएँ। 7 कार्य दिवस में स्थल निरीक्षण होगा।')],
    [t('FAQs', 'अक्सर पूछे जाने वाले प्रश्न'), 'faq', t('Usage is shown with its data date because meters report once a day. Bills are paid at counters in Phase 1.', 'मीटर दिन में एक बार डेटा भेजते हैं, इसलिए उपयोग डेटा की तारीख के साथ दिखता है।')],
    [t('Contact', 'संपर्क'), 'contact', t('Helpline (demo): 0510-2440000, 08:00–20:00. Jal Kal Bhawan, Civil Lines, Jhansi 284001.', 'हेल्पलाइन (डेमो): 0510-2440000, 08:00–20:00। जल कल भवन, सिविल लाइंस, झाँसी 284001।')]]
  return <Shell id="PTL-10" title={t('Information', 'जानकारी')}>
    <nav className="ptl-toc" aria-label={t('On this page', 'इस पेज पर')}>{sec.map(([h, k]) => <a key={k} href={'#' + k}>{h}</a>)}</nav>
    {sec.map(([h, k, b]) => <section key={k} id={k} className="card ptl-card"><h2>{h}</h2><p>{b}</p></section>)}
  </Shell>
}
function Accessibility() {
  const { t } = useLang()
  return <Shell id="PTL-11" title={t('Accessibility statement and privacy notice', 'सुगम्यता वक्तव्य और गोपनीयता सूचना')}>
    <section className="card ptl-card"><h2>{t('Accessibility', 'सुगम्यता')}</h2><p>{t('This portal aims to meet WCAG 2.1 AA and GIGW 3.0: keyboard access, visible focus, text labels with every colour, Hindi and English, and text that can be zoomed to 200 %.', 'यह पोर्टल WCAG 2.1 AA और GIGW 3.0 का पालन करने का लक्ष्य रखता है: कीबोर्ड से उपयोग, दिखने वाला फ़ोकस, हर रंग के साथ लिखित लेबल, हिन्दी और अंग्रेज़ी।')}</p><p>{t('Found a problem? Write to the Jal Kal office (Contact page).', 'कोई समस्या? जल कल कार्यालय को लिखें (संपर्क पेज)।')}</p></section>
    <section id="privacy" className="card ptl-card"><h2>{t('Privacy notice', 'गोपनीयता सूचना')}</h2><p>{t('We use your mobile number only to sign you in and send service alerts. Your usage and bills are visible only to you and authorised Jal Kal staff. Data is processed under the DPDP Act, 2023.', 'आपका मोबाइल नंबर केवल साइन इन और सेवा सूचनाओं के लिए उपयोग होता है। आपका उपयोग और बिल केवल आपको और अधिकृत जल कल कर्मचारियों को दिखते हैं। डेटा DPDP अधिनियम 2023 के अंतर्गत संसाधित होता है।')}</p></section>
  </Shell>
}

const PAGES: Record<string, () => JSX.Element> = { 'PTL-01': Home, 'PTL-02': Outages, 'PTL-03': Timings, 'PTL-04': Quality, 'PTL-05': Lodge, 'PTL-06': Track, 'PTL-07': SignIn, 'PTL-08': Consumption, 'PTL-09': Bills, 'PTL-10': Info, 'PTL-11': Accessibility }
export function PortalPage({ screen }: { screen: Screen }) { const P = PAGES[screen.id] || Home; return <P /> }
