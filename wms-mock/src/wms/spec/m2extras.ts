// v1.8 (17-12-2026 SCADA prompt): small additions on top of the generated Module 2 engine pages (the engine itself is never hand-edited).
// - M2-20: the plant alarm banner opens the affected element's page and highlights the element.
// - M2-01 / M2-21: the test push also shows a payload whose source differs from the login's source type: accepted and flagged "source mismatch".

const ALARM_LINKS: [RegExp, string, string][] = [
  [/P2 Filter bed C differential pressure high \(10:31\)/, '/scada/plants/WTP?hl=Filter+bed+C', 'Filter bed C'],
  [/P2 Clariflocculator 2 torque high \(09:58\)/, '/alarms', ''],
]
let scrolledFor = ''

function linkBanner(r: HTMLElement, nav: (to: string) => void) {
  const ban = [...r.querySelectorAll<HTMLElement>('.ban')].find(b => /active alarms/.test(b.textContent || ''))
  if (!ban || ban.dataset.linked) return
  for (const [re, to, el] of ALARM_LINKS) {
    const w = document.createTreeWalker(ban, NodeFilter.SHOW_TEXT); let n: Node | null; let t: Text | null = null; let m: RegExpExecArray | null = null
    while ((n = w.nextNode())) { m = re.exec(n.nodeValue || ''); if (m) { t = n as Text; break } }
    if (!t || !m) continue
    const after = t.splitText(m.index); after.splitText(m[0].length)
    const b = document.createElement('button'); b.className = 'lnk m2-alarm-link'; b.textContent = m[0]; b.dataset.testid = 'plant-alarm-link'
    b.title = el ? `Open the page of ${el} and highlight it` : 'Open the alarm list'
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); scrolledFor = ''; nav(to) })
    after.replaceWith(b)
  }
  ban.dataset.linked = '1'
}

function highlight(r: HTMLElement) {
  const want = new URLSearchParams(location.search).get('hl'); if (!want) return
  const card = [...r.querySelectorAll<HTMLElement>('.card')].find(c => (c.querySelector(':scope > .ch')?.firstChild?.nodeValue || '').trim() === want) || null
  if (!card) return
  card.classList.add('m2-hl'); card.setAttribute('data-testid', 'plant-highlight')
  if (scrolledFor !== location.search) { scrolledFor = location.search; card.scrollIntoView({ block: 'center' }) }
}

function sourceMismatch(r: HTMLElement) {
  const ov = r.querySelector<HTMLElement>('.ov'); if (!ov || ov.querySelector('[data-testid=source-mismatch]')) return
  const tb = [...ov.querySelectorAll<HTMLTableSectionElement>('tbody')].find(t => /Token issued|Accepted/.test(t.textContent || '')); if (!tb) return
  const cols = tb.rows[0]?.cells.length || 3
  const tr = document.createElement('tr'); tr.dataset.testid = 'source-mismatch'
  const cells = ['Second push', 'Direct PLC', 'Payload said town_scada · accepted, flagged in the ingestion log']
  for (let i = 0; i < cols; i++) { const td = document.createElement('td'); td.textContent = cells[i] ?? ''; if (i === 1) { const s = document.createElement('span'); s.className = 'bdg b-orange'; s.style.marginLeft = '6px'; s.textContent = 'source mismatch'; td.appendChild(s) } tr.appendChild(td) }
  tb.appendChild(tr)
}

export function enhanceM2(r: HTMLElement, S: any, nav: (to: string) => void) {
  if (S.page === 'plant') { linkBanner(r, nav); highlight(r) }
  if (S.page === 'sources' && S.ov === 'testpush') sourceMismatch(r)
}
