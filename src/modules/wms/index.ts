import { Module } from "@medusajs/framework/utils"

import WmsModuleService from "./service"

/** Container key of the WMS water-network module. */
export const WMS_MODULE = "wms"

export default Module(WMS_MODULE, {
  service: WmsModuleService,
})

export * from "./models"
export * from "./types"
export type {
  CircleRecord,
  ConsumerRecord,
  DmaRecord,
  ListedLevel,
  ListedNode,
  NetworkNode,
  NetworkNodeKind,
  NodeIdentity,
  SmartMeterRecord,
  SubDmaRecord,
  UlbRecord,
} from "./service"
export { WmsModuleService }
