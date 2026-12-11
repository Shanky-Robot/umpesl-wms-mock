import { Module } from "@medusajs/framework/utils"
import POMService from "./service"

export const POM_MODULE = "pom"

export default Module(POM_MODULE, {
  service: POMService,
})
