import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260810110655 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "demand_override" ("id" text not null, "inventory_item_id" text not null, "location_scope" jsonb null, "date_from" timestamptz not null, "date_to" timestamptz not null, "multiplier_bps" integer null, "absolute_delta" integer null, "reason" text not null, "created_by" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "demand_override_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_demand_override_deleted_at" ON "demand_override" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_demand_override_inventory_item_id_date_from_date_to" ON "demand_override" ("inventory_item_id", "date_from", "date_to") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "demand_override" cascade;`);
  }

}
