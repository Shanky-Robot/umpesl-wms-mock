import { model } from "@medusajs/framework/utils"

const EventStoreEntry = model.define("event_store_entry", {
  id: model.id().primaryKey(),
  aggregate_id: model.text(),
  aggregate_type: model.text(),
  event_type: model.text(),
  event_data: model.json(),
  metadata: model.json().nullable(),
  version: model.number(),
})
.indexes([
  {
    on: ["aggregate_id", "version"],
    unique: true,
    name: "IDX_event_store_aggregate_version",
  },
  {
    on: ["aggregate_id", "aggregate_type"],
    name: "IDX_event_store_aggregate_lookup",
  },
  {
    on: ["event_type"],
    name: "IDX_event_store_event_type",
  },
])

export default EventStoreEntry
