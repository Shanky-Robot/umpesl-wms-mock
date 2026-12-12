// CA-15 Logo per level: platform → project → circle/zone → ULB. A level without its own logo shows the level above.
// Logos of other organisations are never drawn: ULB/project logos in the seed are neutral placeholders.
import { getDB, persist } from './db'

export type Logo = { kind: 'platform' } | { kind: 'image'; src: string; name: string } | { kind: 'placeholder'; text: string; sub: string; hue: number }
export interface LogoEntry { logo: Logo; at: string; by: string }
const SEED: Record<string, LogoEntry> = {
  platform: { logo: { kind: 'platform' }, at: '2026-10-01T04:30:00.000Z', by: 'Ravi Sharma (SA)' },
  prj_ump: { logo: { kind: 'placeholder', text: 'UMP', sub: 'AMRUT 2.0 project', hue: 205 }, at: '2026-10-01T04:30:00.000Z', by: 'Ravi Sharma (SA)' },
  ulb_jhs: { logo: { kind: 'placeholder', text: 'JHS', sub: 'Jhansi (placeholder)', hue: 28 }, at: '2026-11-12T06:10:00.000Z', by: 'Neha Agarwal (PA)' },
}
export function logos(): Record<string, LogoEntry> { const db = getDB(); if (!db.records.logos) { db.records.logos = JSON.parse(JSON.stringify(SEED)); persist() } return db.records.logos as any }
export function chainOf(nodeId: string | null | undefined): string[] {
  const org = getDB().org; const out: string[] = []; let n = nodeId ? org.find(x => x.id === nodeId) : undefined
  while (n) { if (n.kind !== 'dma' && n.kind !== 'sub_dma') out.push(n.id); n = n.parent_id ? org.find(x => x.id === n!.parent_id) : undefined }
  out.push('platform'); return out
}
/** The logo shown for a scope node, and the level it comes from. */
export function resolveLogo(nodeId: string | null | undefined): { logo: Logo; from: string } {
  const l = logos(); for (const id of chainOf(nodeId)) if (l[id]) return { logo: l[id].logo, from: id }
  return { logo: { kind: 'platform' }, from: 'platform' }
}
