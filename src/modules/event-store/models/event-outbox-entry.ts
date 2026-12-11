import { model } from "@medusajs/framework/utils"

const EventOutboxEntry = model.define("event_outbox_entry", {
  id: model.id().primaryKey(),
  event_store_entry_id: model.text(),
  published: model.boolean().default(false),
  published_at: model.dateTime().nullable(),
  retry_count: model.number().default(0),
  last_error: model.text().nullable(),
})
.indexes([
  {
    on: ["published", "created_at"],
    name: "IDX_outbox_unpublished",
    where: "published = false",
  },
  {
    on: ["event_store_entry_id"],
    unique: true,
    name: "IDX_outbox_event_store_entry_unique",
  },
])

export default EventOutboxEntry
