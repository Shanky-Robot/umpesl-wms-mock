import { Module } from "@medusajs/framework/utils"
import SavedViewsService from "./service"

export const SAVED_VIEWS_MODULE = "saved_views"

export default Module(SAVED_VIEWS_MODULE, {
  service: SavedViewsService,
})
