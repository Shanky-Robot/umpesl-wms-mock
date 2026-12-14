// v1.4 · Where the delivered EPANET models are, and the same personal-data filter scripts/v13/bundle-inp.mjs applies
// (drop comment lines with an e-mail or phone number; [TITLE] keeps only "Scenario:" and "Date:").
import fs from 'node:fs'
import path from 'node:path'
export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')
export const SRC = process.env.WMS_MODELS || '/Users/shanky/Documents/UMPESL/WMS/01. UMPESL Data/9. Hydraulic Model from Source to Consumer'
const W10 = '1. APPROVED WITH 10% LENGTH', WO10 = '2. APPROVED WITHOUT 10% LENGTH'
export const FILES = {
  'Jhansi_SourceToEnd.inp': 'Jhansi/INP Files Jhansi/Jhansi_SourceToEnd.inp', 'BAREILLY.inp': 'BAREILLY/3. EPANET/BAREILLY.inp',
  'LAKHIMPUR.inp': `LAKHIMPUR/${W10}/3. EPANET/LAKHIMPUR.inp`, 'LAKHIMPUR-2.inp': `LAKHIMPUR/${WO10}/3. EPANET/LAKHIMPUR-2.inp`,
  'FARRUKHABAD.inp': `FARRUKHABAD/${W10}/3. EPANET/FARRUKHABAD.inp`, 'FARRUKHABAD-2.inp': `FARRUKHABAD/${WO10}/3. EPANET/FARRUKHABAD-2.inp`,
  'Etawah_ULB_with10%.inp': 'Etawah/Output with 10 %/Etawah_ULB_with10%.inp', 'Etawah_ULB_without10%.inp': 'Etawah/Output Without 10%/Etawah_ULB_without10%.inp',
}
const PII = /[A-Za-z][\w.+-]*@[\w-]+\.[A-Za-z]{2,}|(?<![\d.])(?:\+?91[\s-]?)?[6-9]\d{9}(?![\d.])/
/** The delivered text with personal-data lines removed (same rule as the v1.3 bundle). */
export function readClean(inpName) {
  const rel = FILES[inpName]; if (!rel) throw new Error('No path for ' + inpName)
  let sec = ''; let dropped = 0
  const kept = fs.readFileSync(path.join(SRC, rel), 'latin1').split(/\r?\n/).filter(l => { const t = l.trim(); if (/^\[.*\]$/.test(t)) sec = t.toUpperCase()
    if (sec === '[TITLE]' && t && t !== '[TITLE]' && !/^(Scenario|Date)\s*:/i.test(t)) { dropped++; return false }
    if (PII.test(l)) { dropped++; return false } return true })
  return { text: kept.join('\n'), dropped, path: path.join(SRC, rel) }
}
/** Model versions in the order of src/wms/modules/ghm/data/index.json. */
export function variants() {
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/wms/modules/ghm/data/index.json'), 'utf8'))
  return index.flatMap(t => (t.variants || []).map(v => ({ ...v, town: t.key, town_name: t.name, ulb_id: t.ulb_id })))
}
export const TOWN_ULB = { jhansi: 'ulb_jhs', bareilly: 'ulb_brl', lakhimpur: 'ulb_lkp', farrukhabad: 'ulb_fkb', etawah: 'ulb_etw' }
