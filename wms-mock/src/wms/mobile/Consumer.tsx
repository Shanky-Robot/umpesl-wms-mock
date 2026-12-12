// Consumer app (APP-CN-01..18): Hindi first, English on a tap. Mobile + OTP sign-in (demo OTP 123456; preview mode
// while SMS is off). Usage is always shown with its data date and never called "live". No online payment in Phase 1.
import React, { useEffect, useMemo, useState } from 'react'
import { PlatformLogo } from '../brand/Logo'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from '@medusajs/ui'
import type { Screen } from '../spec/registry'
import { api } from '../lib/api'
import { ui, useUi } from '../lib/ui-state'
import { safeStorage } from '@mock/storage'
import { getDB, now } from '@mock/db'
import { fmtDate, fmtTime, fmtDateTime, fmtNum, fmtINR } from '../lib/format'
import { Loading, ErrorBanner } from '../modules/shr/kit'
import { LineChart } from '../modules/shr/charts'
import { download } from '../spec/interactions'

const CK = 'wms-cn-token', CONN = 'wms-cn-conn'
export const cnToken = { get: () => safeStorage.get(CK), set: (t: string | null) => t ? safeStorage.set(CK, t) : safeStorage.del(CK) }
const capi = <T = any,>(path: string, opts: { method?: string; body?: unknown } = {}) => api<T>(path, { ...opts, auth: cnToken.get() })
function useC<T = any>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState<any>(null); const [loading, setLoading] = useState(!!path)
  const load = React.useCallback(() => { if (!path) return; setLoading(true); capi<T>(path).then(d => { setData(d); setError(null) }).catch(setError).finally(() => setLoading(false)) }, [path, ...deps])
  useEffect(() => { load() }, [load]); return { data, error, loading, reload: load }
}
const R = (n: string, q = '') => `/m/consumer/${n}${q}`

// ------------------------------------------------------------------ strings (EN / HI)
const S = {
  appName: ['Jal Kal Jhansi', 'जल कल झाँसी'], welcome: ['Water for your home, at a glance', 'आपके घर का पानी, एक नज़र में'], chooseLang: ['Choose your language', 'अपनी भाषा चुनें'], continue: ['Continue', 'आगे बढ़ें'],
  mobile: ['Mobile number', 'मोबाइल नंबर'], getOtp: ['Get OTP', 'ओटीपी पाएँ'], otp: ['OTP', 'ओटीपी'], verify: ['Verify and sign in', 'सत्यापित करें'], signIn: ['Sign in', 'साइन इन'],
  previewTitle: ['Preview mode', 'पूर्वावलोकन मोड'], previewBody: ['SMS is not live yet, so no OTP is sent. Use the code shown here.', 'अभी SMS चालू नहीं है, इसलिए ओटीपी नहीं भेजा गया। यहाँ दिखाया गया कोड डालें।'],
  myConns: ['My connections', 'मेरे कनेक्शन'], home: ['Home', 'होम'], usage: ['Usage', 'उपयोग'], bills: ['Bills', 'बिल'], help: ['Help', 'मदद'], more: ['More', 'और'],
  yesterday: ['Water used', 'पानी का उपयोग'], dataDate: ['Data up to', 'डेटा तक'], notLive: ['Meter data arrives once a day. This is not live.', 'मीटर डेटा दिन में एक बार आता है। यह लाइव नहीं है।'],
  similar: ['Similar homes', 'समान घर'], you: ['Your home', 'आपका घर'], avg: ['Your daily average', 'आपका दैनिक औसत'], highUse: ['High use alert', 'अधिक उपयोग चेतावनी'],
  billDue: ['Bill due', 'देय बिल'], paid: ['Paid', 'भुगतान हुआ'], partPaid: ['Part paid', 'आंशिक भुगतान'], unpaid: ['Not paid', 'भुगतान बाकी'], estimated: ['Estimated', 'अनुमानित'],
  payAtCounter: ['Pay at a Jal Kal counter. Online payment is not available in Phase 1.', 'जल कल काउंटर पर भुगतान करें। फेज़ 1 में ऑनलाइन भुगतान उपलब्ध नहीं है।'],
  raise: ['Raise a complaint', 'शिकायत दर्ज करें'], track: ['My complaints', 'मेरी शिकायतें'], requests: ['Service requests', 'सेवा अनुरोध'], supply: ['Supply timings', 'आपूर्ति समय'],
  notifications: ['Notifications', 'सूचनाएँ'], downloadUsage: ['Download my usage', 'मेरा उपयोग डाउनलोड करें'], profile: ['Profile and settings', 'प्रोफ़ाइल और सेटिंग'], contact: ['Help and contact', 'मदद और संपर्क'],
  category: ['What is the problem?', 'समस्या क्या है?'], sub: ['Details', 'विवरण'], describe: ['Describe it', 'विस्तार से लिखें'], photo: ['Photo', 'फ़ोटो'], submit: ['Submit', 'जमा करें'], location: ['Location', 'स्थान'],
  morning: ['Morning', 'सुबह'], evening: ['Evening', 'शाम'], outage: ['Supply interruption', 'आपूर्ति बाधित'], noOutage: ['No interruptions planned in your area.', 'आपके क्षेत्र में कोई रुकावट निर्धारित नहीं है।'],
  signOut: ['Sign out', 'साइन आउट'], language: ['Language', 'भाषा'], save: ['Save', 'सहेजें'], demo: ['Demo build · mock data', 'डेमो बिल्ड · नकली डेटा'], back: ['Back', 'वापस'], open: ['Open', 'खुला'],
  status_new: ['Received', 'प्राप्त'], status_assigned: ['Assigned', 'सौंपा गया'], status_in_progress: ['Work in progress', 'कार्य जारी'], status_resolved: ['Resolved', 'हल हो गई'], status_closed: ['Closed', 'बंद'],
  hoursLeft: ['h left to resolve', 'घंटे में हल'], overSla: ['Taking longer than promised', 'तय समय से ज़्यादा'], newReq: ['New request', 'नया अनुरोध'], type: ['Type', 'प्रकार'], reason: ['Reason', 'कारण'],
  days7: ['7 days', '7 दिन'], days30: ['30 days', '30 दिन'], kl: ['kL', 'किलोलीटर'], noData: ['No data', 'डेटा नहीं'], connection: ['Connection', 'कनेक्शन'], all: ['All', 'सभी'],
}
type K = keyof typeof S
const CAT_HI: Record<string, string> = { 'No water': 'पानी नहीं आ रहा', 'Low pressure': 'कम दबाव', Leakage: 'रिसाव', 'Dirty water': 'गंदा पानी', Billing: 'बिल संबंधी' }
const catL = (c: string, hi: boolean) => hi && CAT_HI[c] ? `${CAT_HI[c]} (${c})` : c
function useT() { const { lang } = useUi(); const i = lang === 'hi' ? 1 : 0; return { t: (k: K) => S[k][i], lang, hi: i === 1 } }

// ------------------------------------------------------------------ frame
const TABS: [string, K, string[]][] = [['05', 'home', ['05', '04']], ['06', 'usage', ['06', '07', '16']], ['08', 'bills', ['08', '09', '10']], ['12', 'help', ['11', '12', '13', '18']], ['17', 'more', ['14', '15', '17']]]
function Phone({ n, title, back, children, tabs = true }: { n: string; title: React.ReactNode; back?: string; children: React.ReactNode; tabs?: boolean }) {
  const { t, lang } = useT()
  return (<div className="solo-wrap"><div className="phn op-app cn-app" lang={lang} data-screen-id={'APP-CN-' + n}>
    <div className="phn-st"><span>{fmtTime(now())}</span><span>4G ▮▮▮ · 76%</span></div>
    {!back && <div className="phn-brand"><PlatformLogo h={22} /><span className="bdg b-orange">Demo build</span></div>}
    <div className="phn-hd">{back ? <Link to={back} className="op-back" aria-label={t('back')}>‹</Link> : null}<b style={{ flex: 1 }}>{title}</b>
      <button className="btn btn-transparent cn-lang" onClick={() => ui.set({ lang: lang === 'hi' ? 'en' : 'hi' })} aria-label="Change language / भाषा बदलें">{lang === 'hi' ? 'EN' : 'हिं'}</button></div>
    <div className="phn-bd op-bd">{children}</div>
    {tabs && <nav className="phn-tb" aria-label="App sections">{TABS.map(([to, k, on]) => <Link key={to} to={R(to)} className={on.includes(n) ? 'on' : ''} aria-current={on.includes(n) ? 'page' : undefined}>{t(k)}</Link>)}</nav>}
  </div><p className="op-demo txt s">{t('demo')} · {fmtDate(now())} IST</p></div>)
}
const Li = ({ to, title, sub, right }: { to?: string; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode }) => {
  const inner = <><div style={{ flex: 1, minWidth: 0 }}><b>{title}</b>{sub && <small>{sub}</small>}</div>{right}{to && <span aria-hidden="true">›</span>}</>
  return to ? <Link className="li op-li" to={to}>{inner}</Link> : <div className="li op-li">{inner}</div>
}
const Pills = ({ v, set, opts }: { v: string; set: (x: string) => void; opts: [string, string][] }) => <div className="op-pills" role="group">{opts.map(([k, l]) => <button key={k} className={'btn ' + (v === k ? 'btn-primary' : 'btn-secondary')} aria-pressed={v === k} onClick={() => set(k)}>{l}</button>)}</div>
const BILL_ST: Record<string, [string, K]> = { paid: ['b-green', 'paid'], 'part-paid': ['b-orange', 'partPaid'], unpaid: ['b-red', 'unpaid'] }
const CMP_ST: Record<string, string> = { new: 'b-blue', assigned: 'b-blue', in_progress: 'b-orange', resolved: 'b-green', closed: 'b-grey' }
const errMsg = (e: any) => e?.message || 'Something went wrong.'
function useConn(me: any) { const [c, setC] = useState<string>(safeStorage.get(CONN) || ''); const cur = me?.connections.find((x: any) => x.consumer_no === c) || me?.connections[0]; return { conn: cur, set: (no: string) => { safeStorage.set(CONN, no); setC(no) } } }
const useMe = () => useC<any>('/consumer/v1/me')

// ------------------------------------------------------------------ entry
export function ConsumerApp({ screen }: { screen: Screen }) {
  const n = screen.id.slice(7)
  if (['01', '02', '03'].includes(n)) return n === '01' ? <Welcome /> : <SignIn n={n} />
  if (!cnToken.get()) return <SignIn n="02" next={n} />
  const V = VIEWS[n] || Home; return <V n={n} />
}
function Welcome() {
  const { t, lang } = useT(); const nav = useNavigate()
  return <Phone n="01" title="" tabs={false}>
    <div className="op-brand"><svg width="48" height="48" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="var(--tag-blue-bg)" /><path d="M20 9c5 7 8 11 8 15a8 8 0 0 1-16 0c0-4 3-8 8-15Z" fill="#3B82F6" /></svg><b style={{ fontSize: 18 }}>{t('appName')}</b><span className="txt s">{t('welcome')}</span></div>
    <b>{t('chooseLang')} / Choose your language</b>
    <div className="cn-langs" role="radiogroup" aria-label="Language">{[['hi', 'हिन्दी', 'Hindi'], ['en', 'English', 'अंग्रेज़ी']].map(([k, a, b]) => <button key={k} role="radio" aria-checked={lang === k} className={'btn ' + (lang === k ? 'btn-primary' : 'btn-secondary')} onClick={() => ui.set({ lang: k as 'en' | 'hi' })}><b>{a}</b> <small>{b}</small></button>)}</div>
    <button className="btn btn-primary" onClick={() => nav(cnToken.get() ? R('05') : R('02'))}>{t('continue')}</button>
  </Phone>
}
function SignIn({ n, next }: { n: string; next?: string }) {
  const { t, hi } = useT(); const nav = useNavigate(); const preview = !getDB().flags.sms_enabled
  const [mobile, setMobile] = useState('9876543221'); const [sent, setSent] = useState<any>(n === '03' ? { preview: true } : null); const [otp, setOtp] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const request = async () => { setErr(''); setBusy(true); try { const r = await api<any>('/consumer/v1/auth/otp/request', { body: { mobile }, auth: null }); setSent(r); if (r.preview && n !== '03') nav(R('03')) } catch (e) { setErr(errMsg(e)) } setBusy(false) }
  const verify = async () => {
    setErr(''); setBusy(true)
    try { const r = await api<any>('/consumer/v1/auth/otp/verify', { body: { mobile, code: otp }, auth: null }); cnToken.set(r.token); nav(next ? R(next) : r.consumer.connections.length > 1 ? R('04') : R('05')) } catch (e) { setErr(errMsg(e)) }
    setBusy(false)
  }
  return <Phone n={n} title={n === '03' ? t('previewTitle') : t('signIn')} back={R('01')} tabs={false}>
    {(n === '03' || sent?.preview) && <div className="ban warn" role="status"><b>{t('previewTitle')}</b><br />{t('previewBody')} <b>123456</b></div>}
    <div className="op-form">
      <label>{t('mobile')}<input className="inp" inputMode="numeric" autoComplete="tel" maxLength={10} value={mobile} onChange={e => setMobile(e.target.value.replace(/\D/g, ''))} /></label>
      {!sent ? <button className="btn btn-primary" disabled={busy || mobile.length !== 10} onClick={request}>{t('getOtp')}</button> : <>
        <label>{t('otp')}<input className="inp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} /></label>
        <button className="btn btn-primary" disabled={busy || otp.length !== 6} onClick={verify}>{t('verify')}</button>
        {n === '03' && !sent.sent && <button className="btn btn-secondary" onClick={request}>{t('getOtp')}</button>}
      </>}
      {err && <div className="ban err" role="alert">{err}</div>}
    </div>
    <small className="txt s" data-testid="kyc-note">{hi ? 'पहचान केवल मोबाइल ओटीपी से। कोई दस्तावेज़ अपलोड नहीं (KYC दस्तावेज़ चरण 2)।' : 'You sign in with a mobile OTP only. No documents are uploaded here (KYC documents are Phase 2).'}</small>
    <div className="ban info"><b>Demo build</b> · OTP 123456 · {preview ? 'SMS off (preview)' : 'SMS on'}<br />9876543221 (2 connections) · 9415022107</div>
  </Phone>
}

// ------------------------------------------------------------------ 04 connections, 05 home
function Connections({ n }: { n: string }) {
  const { t } = useT(); const me = useMe(); const { conn, set } = useConn(me.data); const nav = useNavigate()
  return <Phone n={n} title={t('myConns')} back={R('05')}>
    {me.loading ? <Loading /> : me.error ? <ErrorBanner e={me.error} /> : <div className="lst" role="radiogroup">{me.data.connections.map((c: any) => <button key={c.consumer_no} role="radio" aria-checked={conn?.consumer_no === c.consumer_no} className="li op-li" onClick={() => { set(c.consumer_no); nav(R('05')) }}>
      <div style={{ flex: 1, textAlign: 'left' }}><b>{conn?.consumer_no === c.consumer_no ? '● ' : '○ '}{c.consumer_no}</b><small>{c.address} · {c.category}</small></div></button>)}</div>}
  </Phone>
}
function Home({ n }: { n: string }) {
  const { t, hi } = useT(); const me = useMe(); const { conn } = useConn(me.data); const no = conn?.consumer_no
  const u = useC<any>(no ? `/consumer/v1/connections/${encodeURIComponent(no)}/usage?days=7` : null, [no]); const b = useC<any>(no ? `/consumer/v1/connections/${encodeURIComponent(no)}/bills` : null, [no]); const s = useC<any>('/consumer/v1/supply')
  const sup = s.data?.data.find((x: any) => x.consumer_no === no); const bill = b.data?.data[0]
  return <Phone n={n} title={me.data ? (hi ? 'नमस्ते, ' : 'Hello, ') + me.data.name.split(' ')[0] : t('home')}>
    {me.loading ? <Loading /> : me.error ? <ErrorBanner e={me.error} /> : <>
      {me.data.connections.length > 1 && <Link className="btn btn-secondary" to={R('04')}>{t('connection')}: {no} ▾</Link>}
      {sup?.outages.map((o: any) => <Link key={o.id} to={R('14')} className="ban warn cn-ban"><b>{t('outage')}</b> · {hi ? o.message_hi : o.message_en}</Link>)}
      <div className="card op-card">
        <small className="txt s">{t('yesterday')}</small>
        {u.loading ? <Loading /> : u.data?.latest ? <><div className="cn-big">{fmtNum(u.data.latest.m3 * 1000)} {hi ? 'लीटर' : 'litres'}</div><small className="txt s">{t('dataDate')} {fmtDate(u.data.data_date)} · {t('notLive')}</small></> : <div>{t('noData')}{u.data?.note && <small className="txt s"> · {u.data.note}</small>}</div>}
      </div>
      {bill && <Link className="card op-card cn-link" to={R('09', '?id=' + bill.id)}><small className="txt s">{bill.state === 'paid' ? t('paid') : t('billDue')} · {bill.label}</small><div className="cn-big">{fmtINR(bill.balance || bill.amount, 2)}</div><span><span className={'bdg ' + BILL_ST[bill.state][0]}>{t(BILL_ST[bill.state][1])}</span>{bill.estimated && <> <span className="bdg b-purple">{t('estimated')}</span></>} · {hi ? 'अंतिम तिथि' : 'Due'} {fmtDate(bill.due)}</span></Link>}
      {sup && <div className="card op-card"><small className="txt s">{t('supply')} · {sup.area}</small><span>{t('morning')} {sup.timings.morning} · {t('evening')} {sup.timings.evening}</span></div>}
      <div className="grid op-k4">
        <Link className="btn btn-secondary" to={R('11')}>{t('raise')}</Link><Link className="btn btn-secondary" to={R('12')}>{t('track')}</Link>
        <Link className="btn btn-secondary" to={R('06')}>{t('usage')}</Link><Link className="btn btn-secondary" to={R('13')}>{t('requests')}</Link>
      </div>
    </>}
  </Phone>
}

// ------------------------------------------------------------------ 06 usage, 07 high use, 16 download
function Usage({ n }: { n: string }) {
  const { t, hi } = useT(); const me = useMe(); const { conn } = useConn(me.data); const no = conn?.consumer_no; const [d, setD] = useState('30')
  const u = useC<any>(no ? `/consumer/v1/connections/${encodeURIComponent(no)}/usage?days=${d}` : null, [no, d])
  return <Phone n={n} title={t('usage')}>
    <Pills v={d} set={setD} opts={[['7', t('days7')], ['30', t('days30')]]} />
    {u.loading || !u.data ? <Loading /> : u.error ? <ErrorBanner e={u.error} /> : <>
      {u.data.note && <div className="ban warn">{u.data.note}</div>}
      <LineChart title={`${t('usage')} (${t('kl')}/${hi ? 'दिन' : 'day'})`} height={180} xTicks={4} dec={2} zero labels={u.data.days.map((x: any) => fmtDate(x.date).slice(0, 5))} series={[{ name: t('you'), values: u.data.days.map((x: any) => x.kl) }, { name: t('similar'), values: u.data.days.map(() => u.data.similar_kl), color: 2, dashed: true }]} />
      <div className="grid op-k3"><div className="card kpi"><small>{t('avg')}</small><div className="v">{u.data.avg_kl === null ? '—' : fmtNum(u.data.avg_kl, 2)}</div><div className="kps">{t('kl')}</div></div><div className="card kpi"><small>{t('similar')}</small><div className="v">{fmtNum(u.data.similar_kl, 2)}</div><div className="kps">{t('kl')}</div></div><div className="card kpi"><small>{hi ? 'इस महीने' : 'This month'}</small><div className="v">{fmtNum(u.data.month_kl, 1)}</div><div className="kps">{t('kl')}</div></div></div>
      <p className="txt s">{t('dataDate')} {u.data.data_date ? fmtDate(u.data.data_date) : '—'} · {t('notLive')} {hi ? 'खाली दिन = डेटा नहीं आया।' : 'Empty days = no data received.'}</p>
      <div className="op-row"><Link className="btn btn-secondary" to={R('07')}>{t('highUse')}</Link><Link className="btn btn-secondary" to={R('16')}>{t('downloadUsage')}</Link></div>
    </>}
  </Phone>
}
function HighUse({ n }: { n: string }) {
  const { t, hi } = useT(); const me = useMe(); const { conn } = useConn(me.data); const no = conn?.consumer_no
  const a = useC<any>(no ? `/consumer/v1/connections/${encodeURIComponent(no)}/alerts` : null, [no])
  return <Phone n={n} title={t('highUse')} back={R('06')}>
    {a.loading || !a.data ? <Loading /> : a.error ? <ErrorBanner e={a.error} /> : a.data.data.length === 0 ? <div className="ban ok">{hi ? 'पिछले 14 दिनों में कोई अधिक उपयोग नहीं।' : 'No high use in the last 14 days.'}</div> : a.data.data.map((x: any) => <div key={x.id} className="card op-card">
      <span><span className="bdg b-orange">{hi ? 'अधिक उपयोग' : 'High use'}</span> {fmtDate(x.date)}</span>
      <b>{fmtNum(x.kl * 1000)} {hi ? 'लीटर' : 'litres'} · +{x.pct}%</b><small className="txt s">{hi ? 'आपका सामान्य उपयोग' : 'Your usual use'} {fmtNum(x.usual_kl * 1000)} {hi ? 'लीटर/दिन' : 'litres/day'}</small>
      {x.night_flow && <span>{hi ? 'रात में भी पानी चलता रहा। टंकी का ओवरफ़्लो या रिसाव जाँचें।' : 'Water kept flowing at night. Check for a tank overflow or a leak.'}</span>}
    </div>)}
    <div className="lst"><div className="li">{hi ? 'सभी नल बंद करके मीटर देखें। अगर मीटर चल रहा है तो रिसाव है।' : 'Close all taps and watch the meter. If it still moves, there is a leak.'}</div></div>
    <Link className="btn btn-secondary" to={R('11', '?cat=Leakage')}>{t('raise')}</Link>
  </Phone>
}
function DownloadUsage({ n }: { n: string }) {
  const { t, hi } = useT(); const me = useMe(); const { conn } = useConn(me.data); const no = conn?.consumer_no; const [d, setD] = useState('30')
  const go = async () => {
    try { const r = await capi<any>(`/consumer/v1/connections/${encodeURIComponent(no)}/usage?days=${d}`); const csv = 'date,litres,note\n' + r.days.map((x: any) => `${fmtDate(x.date)},${x.kl === null ? '' : Math.round(x.kl * 1000)},${x.kl === null ? 'no data' : ''}`).join('\n')
      try { download(`usage-${no.replace(/\//g, '-')}-${d}d.csv`, csv) } catch { /* blocked in a sandbox */ } toast.success(hi ? 'CSV डाउनलोड हुई' : 'CSV downloaded') } catch (e) { toast.error(errMsg(e)) }
  }
  return <Phone n={n} title={t('downloadUsage')} back={R('06')}>
    <p>{hi ? 'अपने दैनिक उपयोग की फ़ाइल (CSV) डाउनलोड करें।' : 'Download a file (CSV) of your daily use.'} {t('connection')}: <b>{no}</b></p>
    <Pills v={d} set={setD} opts={[['7', t('days7')], ['30', t('days30')], ['90', hi ? '90 दिन' : '90 days']]} />
    <button className="btn btn-primary" disabled={!no} onClick={go}>{t('downloadUsage')} (CSV)</button>
  </Phone>
}

// ------------------------------------------------------------------ 08-10 bills
function Bills({ n }: { n: string }) {
  const { t, hi } = useT(); const me = useMe(); const { conn } = useConn(me.data); const no = conn?.consumer_no
  const b = useC<any>(no ? `/consumer/v1/connections/${encodeURIComponent(no)}/bills` : null, [no])
  return <Phone n={n} title={t('bills')}>
    {b.loading || !b.data ? <Loading /> : b.error ? <ErrorBanner e={b.error} /> : <>
      <div className="lst">{b.data.data.map((x: any) => <Li key={x.id} to={R('09', '?id=' + x.id)} title={`${x.label} · ${fmtINR(x.amount, 2)}`} sub={<>{x.kl} {t('kl')}{x.estimated ? ' · ' + t('estimated') : ''}</>} right={<span className={'bdg ' + BILL_ST[x.state][0]}>{t(BILL_ST[x.state][1])}</span>} />)}</div>
      <p className="txt s">{b.data.next_cycle}</p>
      <Link className="btn btn-secondary" to={R('10')}>{hi ? 'भुगतान की स्थिति' : 'Payment status'}</Link>
    </>}
  </Phone>
}
function BillDetail({ n }: { n: string }) {
  const { t, hi } = useT(); const [sp] = useSearchParams(); const me = useMe(); const { conn } = useConn(me.data)
  const list = useC<any>(!sp.get('id') && conn ? `/consumer/v1/connections/${encodeURIComponent(conn.consumer_no)}/bills` : null, [conn?.consumer_no]); const id = sp.get('id') || list.data?.data[0]?.id
  const d = useC<any>(id ? '/consumer/v1/bills/' + id : null, [id]); const b = d.data?.bill
  return <Phone n={n} title={b ? b.label : t('bills')} back={R('08')}>
    {d.loading || !b ? <Loading /> : d.error ? <ErrorBanner e={d.error} /> : <>
      <div className="card op-card"><span><span className={'bdg ' + BILL_ST[b.state][0]}>{t(BILL_ST[b.state][1])}</span>{b.estimated && <> <span className="bdg b-purple">{t('estimated')}</span></>}</span><div className="cn-big">{fmtINR(b.amount, 2)}</div><small className="txt s">{b.id} · {hi ? 'अंतिम तिथि' : 'Due'} {fmtDate(b.due)}</small></div>
      {b.estimated && <div className="ban warn">{hi ? 'यह बिल अनुमानित है क्योंकि मीटर का डेटा पूरा नहीं आया। अगले बिल में समायोजन होगा।' : 'This bill is estimated because meter data was incomplete. It will be adjusted on the next bill.'}</div>}
      <div className="lst">{(b.lines || [{ label: hi ? 'पानी शुल्क' : 'Water charge', amount: b.amount }]).map((l: any, i: number) => <div key={i} className="li"><span style={{ flex: 1 }}>{l.label}</span><b>{fmtINR(l.amount, 2)}</b></div>)}<div className="li"><span style={{ flex: 1 }}>{hi ? 'भुगतान' : 'Paid'}</span><b>{fmtINR(b.paid, 2)}</b></div><div className="li"><b style={{ flex: 1 }}>{hi ? 'बाकी' : 'Balance'}</b><b>{fmtINR(b.balance, 2)}</b></div></div>
      <Link className="btn btn-secondary" to={'/print/web-m3-15?bill=' + b.id}>{hi ? 'बिल PDF देखें' : 'View bill PDF'}</Link>
      <Link className="btn btn-secondary" to={R('10', '?id=' + b.id)}>{hi ? 'भुगतान की स्थिति' : 'Payment status'}</Link>
    </>}
  </Phone>
}
function PaymentStatus({ n }: { n: string }) {
  const { t, hi } = useT(); const [sp] = useSearchParams(); const me = useMe(); const { conn } = useConn(me.data)
  const list = useC<any>(conn ? `/consumer/v1/connections/${encodeURIComponent(conn.consumer_no)}/bills` : null, [conn?.consumer_no]); const id = sp.get('id') || list.data?.data[0]?.id
  const d = useC<any>(id ? '/consumer/v1/bills/' + id : null, [id])
  return <Phone n={n} title={hi ? 'भुगतान की स्थिति' : 'Payment status'} back={R('08')}>
    {d.loading || !d.data ? <Loading /> : d.error ? <ErrorBanner e={d.error} /> : <>
      <div className="card op-card"><span><span className={'bdg ' + BILL_ST[d.data.bill.state][0]}>{t(BILL_ST[d.data.bill.state][1])}</span> {d.data.bill.label}</span><b>{hi ? 'बाकी' : 'Balance'} {fmtINR(d.data.bill.balance, 2)}</b></div>
      <div className="lst">{d.data.payments.length === 0 ? <div className="li">{hi ? 'अभी कोई भुगतान दर्ज नहीं।' : 'No payment recorded yet.'}</div> : d.data.payments.map((p: any, i: number) => <div key={i} className="li"><div style={{ flex: 1 }}><b>{fmtINR(p.amount, 2)} · {p.mode}</b><small>{fmtDate(p.date)} · {hi ? 'रसीद' : 'Receipt'} {p.ref}</small></div></div>)}</div>
      <div className="ban info">{t('payAtCounter')}</div>
      <div className="lst">{d.data.counters.map((c: any) => <div key={c.name} className="li"><div><b>{c.name}</b><small>{c.hours}</small></div></div>)}</div>
    </>}
  </Phone>
}

// ------------------------------------------------------------------ 11-13 complaints and requests
function RaiseComplaint({ n }: { n: string }) {
  const { t, hi } = useT(); const [sp] = useSearchParams(); const nav = useNavigate(); const me = useMe(); const { conn } = useConn(me.data); const cats = useC<any>('/consumer/v1/complaints')
  const [cat, setCat] = useState(sp.get('cat') || ''); const [sub, setSub] = useState(''); const [desc, setDesc] = useState(''); const [photos, setPhotos] = useState(0); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const row = cats.data?.categories.find((c: any) => c.category === cat)
  const submit = async () => { setErr(''); setBusy(true); try { const r = await capi<any>('/consumer/v1/complaints', { body: { connection: conn.consumer_no, category: cat, sub, description: desc, photos, device_id: 'cn-' + Date.now() } }); toast.success((hi ? 'शिकायत दर्ज: ' : 'Complaint raised: ') + r.complaint.id); nav(R('12', '?id=' + r.complaint.id)) } catch (e) { setErr(errMsg(e)) } setBusy(false) }
  return <Phone n={n} title={t('raise')} back={R('12')}>
    {cats.loading || !conn ? <Loading /> : <div className="op-form">
      <label>{t('connection')}<input className="inp" readOnly value={conn.consumer_no} /></label>
      <label>{t('category')}<select className="inp" value={cat} onChange={e => { setCat(e.target.value); setSub('') }}><option value="">—</option>{cats.data.categories.map((c: any) => <option key={c.category} value={c.category}>{catL(c.category, hi)}</option>)}</select></label>
      {row && <label>{t('sub')}<select className="inp" value={sub} onChange={e => setSub(e.target.value)}><option value="">—</option>{row.subs.map((s: string) => <option key={s}>{s}</option>)}</select></label>}
      <label>{t('describe')}<textarea className="inp" rows={3} value={desc} onChange={e => setDesc(e.target.value)} /></label>
      <div className="op-photos"><span className="txt s">{t('photo')}{row?.photo ? (hi ? ' (ज़रूरी)' : ' (required)') : ''}</span><div className="op-row">{Array.from({ length: photos }, (_, i) => <span key={i} className="op-thumb">IMG {i + 1}</span>)}{photos < 2 && <button className="btn btn-secondary" onClick={() => setPhotos(photos + 1)}>+ {t('photo')}</button>}</div></div>
      <div className="txt s">{t('location')}: {conn.address}</div>
      {row && <div className="txt s">{hi ? `${row.sla_h} घंटे में हल करने का लक्ष्य` : `Target: resolved within ${row.sla_h} h`}</div>}
      {err && <div className="ban err" role="alert">{err}</div>}
      <button className="btn btn-primary" disabled={busy} onClick={submit}>{t('submit')}</button>
    </div>}
  </Phone>
}
function TrackComplaints({ n }: { n: string }) {
  const { t, hi } = useT(); const [sp] = useSearchParams(); const id = sp.get('id'); const list = useC<any>('/consumer/v1/complaints'); const one = useC<any>(id ? '/consumer/v1/complaints/' + id : null, [id])
  const stTxt = (s: string) => t(('status_' + s) as K)
  return <Phone n={n} title={id || t('track')} back={id ? R('12') : undefined}>
    {!id ? <>{list.loading || !list.data ? <Loading /> : list.error ? <ErrorBanner e={list.error} /> : <div className="lst">{list.data.data.length === 0 && <div className="li">{hi ? 'कोई शिकायत नहीं।' : 'No complaints.'}</div>}{list.data.data.map((c: any) => <Li key={c.id} to={R('12', '?id=' + c.id)} title={`${c.id} · ${catL(c.category, hi)}`} sub={fmtDateTime(c.raised_at)} right={<span className={'bdg ' + (CMP_ST[c.status] || 'b-grey')}>{stTxt(c.status)}</span>} />)}</div>}
      <Link className="btn btn-primary" to={R('11')}>{t('raise')}</Link><Link className="btn btn-secondary" to={R('18')}>{t('contact')}</Link></>
      : one.loading || !one.data ? <Loading /> : one.error ? <ErrorBanner e={one.error} /> : (() => { const c = one.data.complaint; return <>
        <div className="card op-card"><span><span className={'bdg ' + (CMP_ST[c.status] || 'b-grey')}>{stTxt(c.status)}</span></span><b>{catL(c.category, hi)} · {c.sub}</b><span>{c.description}</span>{!['resolved', 'closed'].includes(c.status) && <small className="txt s">{c.sla.over ? t('overSla') : `${Math.max(0, Math.round(c.sla.left_h))} ${t('hoursLeft')}`}</small>}</div>
        <ol className="steps cn-steps">{['new', 'assigned', 'in_progress', 'resolved'].map(s => { const order = ['new', 'assigned', 'in_progress', 'resolved', 'closed']; const done = order.indexOf(c.status) >= order.indexOf(s); return <li key={s} className={done ? 'done' : ''}>{done ? '✓ ' : '○ '}{stTxt(s)}</li> })}</ol>
        <div className="lst">{c.events.map((e: any, i: number) => <div key={i} className="li"><div><b>{e.what}</b><small>{fmtDateTime(e.at)}{e.who ? ' · ' + e.who : ''}</small></div></div>)}</div>
      </> })()}
  </Phone>
}
function ServiceRequests({ n }: { n: string }) {
  const { t, hi } = useT(); const me = useMe(); const { conn } = useConn(me.data); const r = useC<any>('/consumer/v1/service-requests'); const [show, setShow] = useState(false)
  const [type, setType] = useState(''); const [reason, setReason] = useState(''); const [err, setErr] = useState('')
  const submit = async () => { setErr(''); try { const x = await capi<any>('/consumer/v1/service-requests', { body: { connection: conn.consumer_no, type, reason } }); toast.success((hi ? 'अनुरोध दर्ज: ' : 'Request raised: ') + x.request.id); setShow(false); setType(''); setReason(''); r.reload() } catch (e) { setErr(errMsg(e)) } }
  return <Phone n={n} title={t('requests')} back={R('12')}>
    {r.loading || !r.data ? <Loading /> : r.error ? <ErrorBanner e={r.error} /> : <>
      {!show ? <button className="btn btn-primary" onClick={() => setShow(true)}>{t('newReq')}</button> : <div className="op-form card op-card">
        <label>{t('type')}<select className="inp" value={type} onChange={e => setType(e.target.value)}><option value="">—</option>{r.data.types.map((x: string) => <option key={x}>{x}</option>)}</select></label>
        <label>{t('reason')}<input className="inp" value={reason} onChange={e => setReason(e.target.value)} /></label>
        <div className="txt s">{hi ? 'नया कनेक्शन ULB काउंटर या पोर्टल से।' : 'New connections are applied for at the ULB counter or the portal.'}</div>
        {err && <div className="ban err" role="alert">{err}</div>}
        <button className="btn btn-primary" onClick={submit}>{t('submit')}</button><button className="btn btn-secondary" onClick={() => setShow(false)}>{t('back')}</button>
      </div>}
      <div className="lst">{r.data.data.length === 0 && <div className="li">{hi ? 'कोई अनुरोध नहीं।' : 'No requests yet.'}</div>}{r.data.data.map((x: any) => <div key={x.id} className="li op-li"><div style={{ flex: 1 }}><b>{x.id} · {x.type}</b><small>{x.steps.map((s: string, i: number) => (i < x.step ? '✓ ' : i === x.step ? '● ' : '○ ') + s).join('  ')}</small>{x.note && <small>{x.note}</small>}</div><span className={'bdg ' + (x.status === 'completed' ? 'b-green' : x.status === 'waiting' ? 'b-orange' : x.status === 'rejected' ? 'b-red' : 'b-blue')}>{x.status.replace('_', ' ')}</span></div>)}</div>
    </>}
  </Phone>
}

// ------------------------------------------------------------------ 14 supply, 15 notifications, 17 profile, 18 help
function Supply({ n }: { n: string }) {
  const { t, hi } = useT(); const s = useC<any>('/consumer/v1/supply')
  return <Phone n={n} title={t('supply')} back={R('17')}>
    {s.loading || !s.data ? <Loading /> : s.error ? <ErrorBanner e={s.error} /> : s.data.data.map((x: any) => <div key={x.consumer_no} className="card op-card">
      <small className="txt s">{x.consumer_no} · {x.area}</small><span>{t('morning')} <b>{x.timings.morning}</b></span><span>{t('evening')} <b>{x.timings.evening}</b></span>
      {x.outages.length === 0 ? <span className="txt s">{t('noOutage')}</span> : x.outages.map((o: any) => <div key={o.id} className="ban warn cn-out"><b>{t('outage')} · {o.status === 'live' ? (hi ? 'अभी' : 'now') : (hi ? 'निर्धारित' : 'planned')}</b><br />{hi ? o.message_hi : o.message_en}<br /><small>{fmtDateTime(o.from)} – {fmtTime(o.to)}</small></div>)}
    </div>)}
    {s.data && !s.data.sms_enabled && <p className="txt s">{hi ? 'SMS अभी बंद है; सूचनाएँ ऐप में आएँगी।' : 'SMS is off for now; alerts come in the app.'}</p>}
  </Phone>
}
function Notifications({ n }: { n: string }) {
  const { t, hi } = useT(); const s = useC<any>('/consumer/v1/notifications')
  return <Phone n={n} title={t('notifications')} back={R('17')}>
    {s.loading || !s.data ? <Loading /> : s.error ? <ErrorBanner e={s.error} /> : <div className="lst">{s.data.data.slice(0, 25).map((x: any, i: number) => <Li key={i} to={R(x.link.split('?')[0], x.link.includes('?') ? '?' + x.link.split('?')[1] : '')} title={hi ? x.title_hi : x.title_en} sub={fmtDateTime(x.at)} />)}</div>}
  </Phone>
}
function Profile({ n }: { n: string }) {
  const { t, hi, lang } = useT(); const me = useMe(); const nav = useNavigate(); const [p, setP] = useState<any>(null)
  useEffect(() => { if (me.data) setP(me.data.prefs) }, [me.data])
  const save = async () => { try { const r = await capi<any>('/consumer/v1/prefs', { method: 'PUT', body: { ...p, lang } }); setP(r.prefs); toast.success(hi ? 'सहेजा गया' : 'Saved') } catch (e) { toast.error(errMsg(e)) } }
  const Tg = ({ k, label }: { k: string; label: string }) => <label className="li op-li op-chk"><input type="checkbox" checked={!!p?.[k]} onChange={e => setP({ ...p, [k]: e.target.checked })} /><span style={{ flex: 1 }}>{label}</span></label>
  return <Phone n={n} title={t('more')}>
    {me.loading || !p ? <Loading /> : me.error ? <ErrorBanner e={me.error} /> : <>
      <div className="card op-card"><b>{me.data.name}</b><small className="txt s">+91 {me.data.mobile} · {me.data.connections.length} {hi ? 'कनेक्शन' : 'connection(s)'}</small></div>
      <div className="card op-card" data-testid="kyc-profile"><b>{hi ? 'पहचान (KYC)' : 'Identity (KYC)'}</b><small className="txt s">{hi ? 'मोबाइल नंबर ओटीपी से सत्यापित। आधार या अन्य दस्तावेज़ ऐप में नहीं लिए जाते; नाम या पते में बदलाव के लिए ULB काउंटर पर जाएँ।' : 'Mobile number verified by OTP. The app does not take Aadhaar or other documents; to change name or address, visit the ULB counter.'}</small><span className="bdg b-grey" style={{ alignSelf: 'flex-start' }}>{hi ? 'दस्तावेज़ अपलोड: चरण 2' : 'Document upload: Phase 2'}</span></div>
      <div className="lst"><Li to={R('14')} title={t('supply')} /><Li to={R('15')} title={t('notifications')} /><Li to={R('04')} title={t('myConns')} /><Li to={R('18')} title={t('contact')} /></div>
      <b>{t('language')}</b><div className="cn-langs" role="radiogroup" aria-label={t('language')}>{[['hi', 'हिन्दी'], ['en', 'English']].map(([k, l]) => <button key={k} role="radio" aria-checked={lang === k} className={'btn ' + (lang === k ? 'btn-primary' : 'btn-secondary')} onClick={() => ui.set({ lang: k as 'en' | 'hi' })}>{l}</button>)}</div>
      <b>{t('notifications')}</b>
      <div className="lst"><Tg k="bill" label={hi ? 'बिल जारी होने पर' : 'When a bill is issued'} /><Tg k="outage" label={hi ? 'आपूर्ति बाधित होने पर' : 'Supply interruptions'} /><Tg k="high_use" label={hi ? 'अधिक उपयोग पर' : 'High use'} /><Tg k="sms" label={hi ? 'SMS से भी' : 'Also by SMS'} /></div>
      {!getDB().flags.sms_enabled && <small className="txt s">{hi ? 'SMS अभी चालू नहीं है।' : 'SMS is not live yet.'}</small>}
      <button className="btn btn-primary" onClick={save}>{t('save')}</button>
      <button className="btn btn-secondary" onClick={async () => { try { await api('/auth/logout', { method: 'POST', auth: cnToken.get() }) } catch { /* ignore */ } cnToken.set(null); nav(R('01')) }}>{t('signOut')}</button>
    </>}
  </Phone>
}
function Help({ n }: { n: string }) {
  const { t, hi } = useT()
  const faqs: [string, string][] = hi ? [['मेरा उपयोग कल का क्यों दिखता है?', 'मीटर दिन में एक बार डेटा भेजता है, इसलिए ऐप में डेटा की तारीख दिखती है।'], ['बिल का भुगतान कैसे करें?', 'जल कल काउंटर पर नकद, चेक या डीडी से। फेज़ 1 में ऑनलाइन भुगतान नहीं है।'], ['मोबाइल नंबर बदलना है?', 'पहचान पत्र के साथ ULB काउंटर पर जाएँ।']]
    : [['Why is my use shown for yesterday?', 'The meter sends data once a day, so the app shows the data date.'], ['How do I pay my bill?', 'At a Jal Kal counter by cash, cheque or DD. Online payment is not in Phase 1.'], ['How do I change my mobile number?', 'Visit the ULB counter with an ID proof.']]
  return <Phone n={n} title={t('contact')} back={R('12')}>
    <div className="card op-card"><b>Jal Kal Vibhag, Jhansi</b><span>{hi ? 'हेल्पलाइन (डेमो)' : 'Helpline (demo)'}: 0510-2440000</span><span>{hi ? 'समय' : 'Hours'}: 08:00–20:00</span><small className="txt s">Jal Kal Bhawan, Civil Lines, Jhansi 284001</small></div>
    <div className="lst">{faqs.map(([q, a]) => <details key={q} className="li cn-faq"><summary><b>{q}</b></summary><p>{a}</p></details>)}</div>
    <Link className="btn btn-primary" to={R('11')}>{t('raise')}</Link>
  </Phone>
}

const VIEWS: Record<string, (p: { n: string }) => JSX.Element> = {
  '04': Connections, '05': Home, '06': Usage, '07': HighUse, '08': Bills, '09': BillDetail, '10': PaymentStatus, '11': RaiseComplaint, '12': TrackComplaints,
  '13': ServiceRequests, '14': Supply, '15': Notifications, '16': DownloadUsage, '17': Profile, '18': Help,
}
