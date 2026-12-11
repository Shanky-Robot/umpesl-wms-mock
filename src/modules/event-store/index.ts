import { Module } from "@medusajs/framework/utils"
import EventStoreModuleService from "./service"

export const EVENT_STORE_MODULE = "eventStoreModuleService"

export default Module(EVENT_STORE_MODULE, {
  service: EventStoreModuleService,
})
