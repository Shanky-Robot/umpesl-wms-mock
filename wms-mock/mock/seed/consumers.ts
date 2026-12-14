// Consumers (generated deterministically on start, not persisted; edits are stored as overrides in the DB).
// Field names follow the Data Dictionary (consumer.consumer_no, category, connection_date, tariff_group …).
import { fakerEN_IN as faker } from '@faker-js/faker'
export interface Consumer {
  id: string; consumer_no: string; name: string; mobile: string; address: string; ward: string; category: 'Domestic' | 'Commercial' | 'Institutional' | 'Industrial'
  tariff_group: string; ulb_id: string; dma_id: string; sub_dma_id: string; connection_date: string; meter_serial: string; household_size: number; status: 'active' | 'disconnected' | 'pending_meter'
}
const STREETS = ['Civil Lines', 'Sipri Bazar', 'Nai Basti', 'Prem Nagar', 'Sadar Bazar', 'Lahargird', 'Nandanpura', 'Talpura', 'Babina Road', 'Gwalior Road', 'Medical College Road', 'Kanpur Road', 'Rani Mahal', 'Pichhore', 'Barua Sagar Road']
let cache: Consumer[] | null = null
/** Jhansi connections in the GIS connection layer (scripts/v13/read-gis.py). */
export const JHS_CONNECTIONS = 2957
export function consumers(): Consumer[] {
  if (cache) return cache
  faker.seed(4812)
  const out: Consumer[] = []
  // The two demo consumer-app connections first (APP-CN / v1.2 values).
  out.push({ id: 'con_jhs_004512', consumer_no: 'JHS/03/004512', name: 'Ramesh Saxena', mobile: '9876543221', address: '12 Civil Lines, Jhansi 284001', ward: 'Ward-12', category: 'Domestic', tariff_group: 'DOM-A', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_03', sub_dma_id: 'dma_jhs_03_a', connection_date: '2026-08-14', meter_serial: 'RPL-JHS-0045121', household_size: 5, status: 'active' })
  out.push({ id: 'con_jhs_004513', consumer_no: 'JHS/03/004513', name: 'Ramesh Saxena (shop)', mobile: '9876543221', address: 'Shop 4, Civil Lines Market, Jhansi', ward: 'Ward-12', category: 'Commercial', tariff_group: 'COM-A', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_03', sub_dma_id: 'dma_jhs_03_b', connection_date: '2026-08-16', meter_serial: 'RPL-JHS-0045130', household_size: 0, status: 'active' })
  out.push({ id: 'con_jhs_007781', consumer_no: 'JHS/02/007781', name: 'Geeta Devi', mobile: '9415022107', address: '7 Sadar Bazar, Jhansi', ward: 'Ward-19', category: 'Domestic', tariff_group: 'DOM-A', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_02', sub_dma_id: 'dma_jhs_02_a', connection_date: '2026-09-02', meter_serial: 'RPL-JHS-0077810', household_size: 4, status: 'active' })
  // BA prompt v1.3 §3 (D-50): Jhansi connections as in the GIS connection layer – 2,957 in all: DMA-02 984 (2A 606, 2B 378),
  // DMA-03 1,214 (3A 380, 3B 372, 3C 462) and 759 with no DMA in the GIS ("DMA not assigned", excluded from balances, V13-Q7).
  const SLOTS: [string, string, number][] = [['02', 'a', 605], ['02', 'b', 378], ['03', 'a', 378], ['03', 'b', 372], ['03', 'c', 462], ['', '', 759]]
  const slotOf = (i: number) => { let k = i; for (const sl of SLOTS) { if (k < sl[2]) return sl; k -= sl[2] } return SLOTS[SLOTS.length - 1] }
  for (let i = 0; out.length < JHS_CONNECTIONS; i++) {
    const [dd, sub] = slotOf(i)
    const n = 1000 + i, cat = i % 23 === 0 ? 'Commercial' : i % 97 === 0 ? 'Institutional' : i % 211 === 0 ? 'Industrial' : 'Domestic'
    out.push({ id: `con_jhs_${String(n).padStart(6, '0')}`, consumer_no: `JHS/${dd || 'NA'}/${String(n).padStart(6, '0')}`, name: faker.person.fullName(), mobile: '9' + faker.string.numeric(9),
      address: `${faker.number.int({ min: 1, max: 240 })} ${STREETS[i % STREETS.length]}, Jhansi`, ward: 'Ward-' + (1 + (i % 60)), category: cat as Consumer['category'], tariff_group: cat === 'Domestic' ? 'DOM-A' : cat === 'Commercial' ? 'COM-A' : cat === 'Institutional' ? 'INS-A' : 'IND-A',
      ulb_id: 'ulb_jhs', dma_id: dd ? `dma_jhs_${dd}` : '', sub_dma_id: dd ? `dma_jhs_${dd}_${sub}` : '', connection_date: `2026-${String(7 + (i % 5)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
      meter_serial: 'RPL-JHS-' + String(1000000 + i * 7).slice(-7), household_size: 2 + (i % 6), status: i % 131 === 0 ? 'disconnected' : i % 53 === 0 ? 'pending_meter' : 'active' })
  }
  cache = out; return out
}
