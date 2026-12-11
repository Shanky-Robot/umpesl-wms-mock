import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260810102033 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "item_daily_demand" drop constraint if exists "item_daily_demand_inventory_item_id_location_id_date_unique";`);
    this.addSql(`create table if not exists "item_daily_demand" ("id" text not null, "inventory_item_id" text not null, "location_id" text not null, "date" timestamptz not null, "units" integer not null default 0, "source" text check ("source" in ('pos_sale', 'grn_dispatch', 'indent_requested', 'wastage')) not null default 'grn_dispatch', "was_stockout" boolean not null default false, "excluded" boolean not null default false, "exclusion_reason" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "item_daily_demand_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_item_daily_demand_deleted_at" ON "item_daily_demand" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_item_daily_demand_inventory_item_id_location_id_date_unique" ON "item_daily_demand" ("inventory_item_id", "location_id", "date") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_item_daily_demand_location_id_date" ON "item_daily_demand" ("location_id", "date") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "item_daily_demand" cascade;`);
  }

}
