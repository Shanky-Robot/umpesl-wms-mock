import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260806113509 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "vendor_item" drop constraint if exists "vendor_item_vendor_id_inventory_item_id_unique";`);
    this.addSql(`alter table if exists "user_location" drop constraint if exists "user_location_user_id_stock_location_id_unique";`);
    this.addSql(`alter table if exists "location_profile" drop constraint if exists "location_profile_code_unique";`);
    this.addSql(`alter table if exists "location_profile" drop constraint if exists "location_profile_stock_location_id_unique";`);
    this.addSql(`create table if not exists "location_profile" ("id" text not null, "stock_location_id" text not null, "location_type" text check ("location_type" in ('warehouse', 'store')) not null, "code" text not null, "parent_location_id" text null, "is_active" boolean not null default true, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "location_profile_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_location_profile_stock_location_id_unique" ON "location_profile" ("stock_location_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_location_profile_code_unique" ON "location_profile" ("code") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_location_profile_deleted_at" ON "location_profile" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "user_location" ("id" text not null, "user_id" text not null, "stock_location_id" text not null, "is_default" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "user_location_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_user_location_deleted_at" ON "user_location" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_user_location_user_id_stock_location_id_unique" ON "user_location" ("user_id", "stock_location_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_user_location_user_id" ON "user_location" ("user_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "vendor_item" ("id" text not null, "vendor_id" text not null, "inventory_item_id" text not null, "vendor_sku" text null, "unit_price" numeric not null, "currency" text not null default 'INR', "lead_time_days" integer null, "min_order_quantity" integer not null default 1, "order_multiple" integer not null default 1, "is_preferred" boolean not null default false, "is_active" boolean not null default true, "metadata" jsonb null, "raw_unit_price" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "vendor_item_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_vendor_item_deleted_at" ON "vendor_item" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_vendor_item_vendor_id_inventory_item_id_unique" ON "vendor_item" ("vendor_id", "inventory_item_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_vendor_item_inventory_item_id" ON "vendor_item" ("inventory_item_id") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "vendor" add column if not exists "lead_time_days" integer not null default 7, add column if not exists "lead_time_variance_days" integer null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "location_profile" cascade;`);

    this.addSql(`drop table if exists "user_location" cascade;`);

    this.addSql(`drop table if exists "vendor_item" cascade;`);

    this.addSql(`alter table if exists "vendor" drop column if exists "lead_time_days", drop column if exists "lead_time_variance_days";`);
  }

}
