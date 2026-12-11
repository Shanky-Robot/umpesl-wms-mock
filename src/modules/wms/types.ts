import type { ConsumerCategory, ConsumerStatus, MeterStatus } from "./models"

/**
 * Inputs to the WMS module's scoped methods. None carries a `tenant_id` or
 * a `scope_path`: the Project is stamped from the request's tenant context,
 * and paths are derived from the records named.
 */

export interface CreateCircleInput {
  code: string
  name: string
  name_hi?: string | null
}

export interface UpdateCircleInput {
  /** Draft Circles only. */
  code?: string
  name?: string
  name_hi?: string | null
}

export interface CreateUlbInput {
  circle_id: string
  code: string
  name: string
  name_hi?: string | null
}

export interface UpdateUlbInput {
  /** Pending ULBs of a draft Circle only. */
  code?: string
  /** Pending ULBs of a draft Circle only, into another draft Circle. */
  circle_id?: string
  name?: string
  name_hi?: string | null
}

export interface CreateDmaInput {
  ulb_id: string
  /** Normalised on save; the typed text is kept when it differs. */
  code: string
  name: string
  name_hi?: string | null
  description?: string | null
}

export interface UpdateDmaInput {
  /** Only while nothing sits under the DMA. */
  code?: string
  name?: string
  name_hi?: string | null
  description?: string | null
}

export interface CreateSubDmaInput {
  dma_id: string
  /** Normalised on save; the typed text is kept when it differs. */
  code: string
  name: string
  name_hi?: string | null
}

export interface UpdateSubDmaInput {
  /** Only while no consumer or meter sits in the Sub-DMA. */
  code?: string
  name?: string
  name_hi?: string | null
}

export interface CreateConsumerInput {
  consumer_number: string
  name: string
  category?: ConsumerCategory
  address?: string | null
  phone?: string | null
  /** Where it sits; without one, `ulb_id` places it at ULB level. */
  sub_dma_id?: string | null
  ulb_id?: string | null
}

export interface UpdateConsumerInput {
  name?: string
  category?: ConsumerCategory
  status?: ConsumerStatus
  address?: string | null
  phone?: string | null
  sub_dma_id?: string | null
}

export interface CreateMeterInput {
  serial: string
  vendor?: string | null
  size?: string
  consumer_id?: string | null
  sub_dma_id?: string | null
  /** Needed only when neither a consumer nor a Sub-DMA is given. */
  ulb_id?: string | null
  installed_at?: Date | null
}

export interface UpdateMeterInput {
  vendor?: string | null
  size?: string
  status?: MeterStatus
  consumer_id?: string | null
  sub_dma_id?: string | null
}

/** Paging for the list methods. */
export interface ListPage {
  take?: number
  skip?: number
}
