import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260810095944 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "item_profile" drop constraint if exists "item_profile_inventory_item_id_unique";`);
    this.addSql(`create table if not exists "item_profile" ("id" text not null, "inventory_item_id" text not null, "is_perishable" boolean not null default false, "shelf_life_days" integer null, "min_residual_shelf_life_days" integer null, "storage_class" text check ("storage_class" in ('ambient', 'chilled', 'frozen', 'hazardous')) not null default 'ambient', "service_level_percent" integer null, "abc_class" text check ("abc_class" in ('A', 'B', 'C')) null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "item_profile_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_item_profile_inventory_item_id_unique" ON "item_profile" ("inventory_item_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_item_profile_deleted_at" ON "item_profile" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "vendor_lead_time_observation" ("id" text not null, "vendor_id" text not null, "inventory_item_id" text not null, "purchase_order_id" text not null, "submitted_at" timestamptz not null, "first_receipt_at" timestamptz not null, "full_receipt_at" timestamptz null, "lead_time_days" integer not null, "was_complete" boolean not null default false, "po_origin" text not null default 'manual', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "vendor_lead_time_observation_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_vendor_lead_time_observation_deleted_at" ON "vendor_lead_time_observation" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_vendor_lead_time_observation_vendor_id_inventory_item_id_created_at" ON "vendor_lead_time_observation" ("vendor_id", "inventory_item_id", "created_at") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "purchase_order" add column if not exists "location_id" text null, add column if not exists "origin" text not null default 'manual';`);

    this.addSql(`alter table if exists "purchase_order_delivery" add column if not exists "quantity_rejected" integer not null default 0, add column if not exists "rejection_reason" text null, add column if not exists "batch_no" text null, add column if not exists "expiry_date" timestamptz null, add column if not exists "unit_cost" numeric null, add column if not exists "ledger_posted" boolean not null default false, add column if not exists "raw_unit_cost" jsonb null;`);

    this.addSql(`alter table if exists "purchase_order_line_item" add column if not exists "inventory_item_id" text null;`);

    this.addSql(`alter table if exists "vendor" add column if not exists "lead_time_observation_count" integer not null default 0, add column if not exists "order_calendar" jsonb null, add column if not exists "min_order_value" numeric null, add column if not exists "autonomy_level" integer not null default 0, add column if not exists "raw_min_order_value" jsonb null;`);
    this.addSql(`alter table if exists "vendor" rename column "lead_time_variance_days" to "lead_time_stddev_days";`);

    this.addSql(`alter table if exists "vendor_item" add column if not exists "case_pack_size" integer null, add column if not exists "pallet_size" integer null, add column if not exists "priority_rank" integer null, add column if not exists "contract_id" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "item_profile" cascade;`);

    this.addSql(`drop table if exists "vendor_lead_time_observation" cascade;`);

    this.addSql(`alter table if exists "purchase_order" drop column if exists "location_id", drop column if exists "origin";`);

    this.addSql(`alter table if exists "purchase_order_delivery" drop column if exists "quantity_rejected", drop column if exists "rejection_reason", drop column if exists "batch_no", drop column if exists "expiry_date", drop column if exists "unit_cost", drop column if exists "ledger_posted", drop column if exists "raw_unit_cost";`);

    this.addSql(`alter table if exists "purchase_order_line_item" drop column if exists "inventory_item_id";`);

    this.addSql(`alter table if exists "vendor" drop column if exists "lead_time_observation_count", drop column if exists "order_calendar", drop column if exists "min_order_value", drop column if exists "autonomy_level", drop column if exists "raw_min_order_value";`);

    this.addSql(`alter table if exists "vendor" rename column "lead_time_stddev_days" to "lead_time_variance_days";`);

    this.addSql(`alter table if exists "vendor_item" drop column if exists "case_pack_size", drop column if exists "pallet_size", drop column if exists "priority_rank", drop column if exists "contract_id";`);
  }

}
