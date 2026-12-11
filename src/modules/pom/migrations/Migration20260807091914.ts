import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260807091914 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "reorder_rule" drop constraint if exists "reorder_rule_inventory_item_id_location_id_unique";`);
    this.addSql(`create table if not exists "reorder_rule" ("id" text not null, "inventory_item_id" text not null, "location_id" text not null, "min_quantity" integer not null, "max_quantity" integer not null, "safety_stock" integer not null default 0, "reorder_point" integer null, "preferred_vendor_id" text null, "review_period_days" integer not null default 1, "consumption_window_days" integer not null default 30, "is_active" boolean not null default true, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "reorder_rule_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_reorder_rule_deleted_at" ON "reorder_rule" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_reorder_rule_inventory_item_id_location_id_unique" ON "reorder_rule" ("inventory_item_id", "location_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_reorder_rule_location_id_is_active" ON "reorder_rule" ("location_id", "is_active") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "reorder_rule" cascade;`);
  }

}
