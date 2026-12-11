import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Links event_outbox_entry to event_store_entry via FK (one-to-one).
 * Removes redundant columns from event_outbox_entry that already exist
 * in event_store_entry: aggregate_type, aggregate_id, event_type, payload.
 *
 * FK is ON DELETE RESTRICT (default) — outbox rows can be deleted freely,
 * but an event_store_entry cannot be deleted while an outbox entry references it.
 * This is intentional: event_store_entry rows are immutable audit records.
 */
export class Migration20260402000000 extends Migration {

  override async up(): Promise<void> {
    // 1. Add FK column as nullable first so existing rows don't violate NOT NULL.
    //    Orphaned outbox rows (no matching store entry) are deleted before the
    //    NOT NULL constraint is applied.
    this.addSql(`ALTER TABLE "event_outbox_entry" ADD COLUMN "event_store_entry_id" text NULL;`);
    this.addSql(`DELETE FROM "event_outbox_entry" WHERE "event_store_entry_id" IS NULL;`);
    this.addSql(`ALTER TABLE "event_outbox_entry" ALTER COLUMN "event_store_entry_id" SET NOT NULL;`);

    // 2. Unique index — enforces one-to-one cardinality
    this.addSql(`CREATE UNIQUE INDEX "IDX_outbox_event_store_entry_unique" ON "event_outbox_entry" ("event_store_entry_id") WHERE deleted_at IS NULL;`);

    // 3. FK constraint — no ON DELETE CASCADE, defaults to RESTRICT
    this.addSql(`ALTER TABLE "event_outbox_entry" ADD CONSTRAINT "FK_event_outbox_entry_event_store_entry" FOREIGN KEY ("event_store_entry_id") REFERENCES "event_store_entry" ("id");`);

    // 4. Drop redundant columns
    this.addSql(`ALTER TABLE "event_outbox_entry" DROP COLUMN "aggregate_type";`);
    this.addSql(`ALTER TABLE "event_outbox_entry" DROP COLUMN "aggregate_id";`);
    this.addSql(`ALTER TABLE "event_outbox_entry" DROP COLUMN "event_type";`);
    this.addSql(`ALTER TABLE "event_outbox_entry" DROP COLUMN "payload";`);
  }

  override async down(): Promise<void> {
    // Reverse: restore redundant columns, drop FK and unique index
    this.addSql(`ALTER TABLE "event_outbox_entry" ADD COLUMN "aggregate_type" text NOT NULL DEFAULT '';`);
    this.addSql(`ALTER TABLE "event_outbox_entry" ADD COLUMN "aggregate_id" text NOT NULL DEFAULT '';`);
    this.addSql(`ALTER TABLE "event_outbox_entry" ADD COLUMN "event_type" text NOT NULL DEFAULT '';`);
    this.addSql(`ALTER TABLE "event_outbox_entry" ADD COLUMN "payload" jsonb NOT NULL DEFAULT '{}';`);

    this.addSql(`ALTER TABLE "event_outbox_entry" DROP CONSTRAINT "FK_event_outbox_entry_event_store_entry";`);
    this.addSql(`DROP INDEX IF EXISTS "IDX_outbox_event_store_entry_unique";`);
    this.addSql(`ALTER TABLE "event_outbox_entry" DROP COLUMN "event_store_entry_id";`);
  }

}
