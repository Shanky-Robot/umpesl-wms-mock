import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260817065701 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "product_packaging" drop constraint if exists "product_packaging_product_id_packaging_unit_id_unique";`);
    this.addSql(`alter table if exists "packaging_unit" drop constraint if exists "packaging_unit_code_unique";`);
    this.addSql(`create table if not exists "packaging_unit" ("id" text not null, "code" text not null, "name" text not null, "description" text null, "category" text check ("category" in ('unit', 'logistics')) not null default 'unit', "is_active" boolean not null default true, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "packaging_unit_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_packaging_unit_deleted_at" ON "packaging_unit" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_packaging_unit_code_unique" ON "packaging_unit" ("code") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "product_packaging" ("id" text not null, "product_id" text not null, "packaging_unit_id" text not null, "tier" integer not null, "conversion_factor" integer not null, "is_default_sales_unit" boolean not null default false, "gtin" text null, "is_active" boolean not null default true, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_packaging_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_packaging_deleted_at" ON "product_packaging" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_product_packaging_product_id_packaging_unit_id_unique" ON "product_packaging" ("product_id", "packaging_unit_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_packaging_product_id_tier" ON "product_packaging" ("product_id", "tier") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "product_packaging_price" ("id" text not null, "product_packaging_id" text not null, "rate" numeric not null, "currency" text not null default 'INR', "basis" text check ("basis" in ('cost_plus_margin', 'mrp_less_discount', 'absolute')) not null default 'absolute', "margin_pct" numeric null, "discount_pct" numeric null, "is_derived" boolean not null default false, "segment_ref" text null, "valid_from" timestamptz null, "valid_to" timestamptz null, "metadata" jsonb null, "raw_rate" jsonb not null, "raw_margin_pct" jsonb null, "raw_discount_pct" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_packaging_price_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_packaging_price_deleted_at" ON "product_packaging_price" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_packaging_price_product_packaging_id_segment_ref" ON "product_packaging_price" ("product_packaging_id", "segment_ref") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "packaging_unit" cascade;`);

    this.addSql(`drop table if exists "product_packaging" cascade;`);

    this.addSql(`drop table if exists "product_packaging_price" cascade;`);
  }

}
