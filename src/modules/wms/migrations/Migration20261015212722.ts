import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import { enableTenantRlsSql } from "@cortex/tenancy";

/** WMS tables, all tenant-scoped (one ULB per row). */
const TENANT_TABLES = ["wms_dma", "wms_sub_dma", "wms_consumer", "wms_smart_meter"];

export class Migration20261015212722 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "wms_sub_dma" drop constraint if exists "wms_sub_dma_tenant_id_code_unique";`);
    this.addSql(`alter table if exists "wms_smart_meter" drop constraint if exists "wms_smart_meter_serial_unique";`);
    this.addSql(`alter table if exists "wms_dma" drop constraint if exists "wms_dma_tenant_id_code_unique";`);
    this.addSql(`alter table if exists "wms_consumer" drop constraint if exists "wms_consumer_tenant_id_consumer_number_unique";`);
    this.addSql(`create table if not exists "wms_consumer" ("id" text not null, "tenant_id" text not null, "consumer_number" text not null, "name" text not null, "category" text check ("category" in ('domestic', 'commercial', 'industrial', 'institutional', 'bulk')) not null default 'domestic', "status" text check ("status" in ('active', 'inactive')) not null default 'active', "address" text null, "phone" text null, "sub_dma_id" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "wms_consumer_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_consumer_deleted_at" ON "wms_consumer" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_consumer_tenant_id" ON "wms_consumer" ("tenant_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_consumer_sub_dma_id" ON "wms_consumer" ("sub_dma_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_consumer_tenant_id_consumer_number_unique" ON "wms_consumer" ("tenant_id", "consumer_number") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "wms_dma" ("id" text not null, "tenant_id" text not null, "code" text not null, "name" text not null, "description" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "wms_dma_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_dma_deleted_at" ON "wms_dma" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_dma_tenant_id" ON "wms_dma" ("tenant_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_dma_tenant_id_code_unique" ON "wms_dma" ("tenant_id", "code") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "wms_smart_meter" ("id" text not null, "tenant_id" text not null, "serial" text not null, "vendor" text null, "size" text not null default 'DN15', "status" text check ("status" in ('installed', 'active', 'faulty', 'removed')) not null default 'installed', "consumer_id" text null, "sub_dma_id" text null, "installed_at" timestamptz null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "wms_smart_meter_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_smart_meter_serial_unique" ON "wms_smart_meter" ("serial") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_smart_meter_deleted_at" ON "wms_smart_meter" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_smart_meter_tenant_id" ON "wms_smart_meter" ("tenant_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_smart_meter_consumer_id" ON "wms_smart_meter" ("consumer_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_smart_meter_sub_dma_id" ON "wms_smart_meter" ("sub_dma_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "wms_sub_dma" ("id" text not null, "tenant_id" text not null, "dma_id" text not null, "code" text not null, "name" text not null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "wms_sub_dma_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_sub_dma_deleted_at" ON "wms_sub_dma" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_sub_dma_tenant_id" ON "wms_sub_dma" ("tenant_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_sub_dma_dma_id" ON "wms_sub_dma" ("dma_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_sub_dma_tenant_id_code_unique" ON "wms_sub_dma" ("tenant_id", "code") WHERE deleted_at IS NULL;`);

    // Database-level ULB isolation (row-level security). Binds every
    // NON-superuser role — reporting, map servers, direct SQL — to the ULB
    // set per transaction in `app.tenant_id` (no ULB set → no rows). The
    // app's own superuser connection is protected by the tenancy helpers
    // in the service instead (PostgreSQL superusers bypass RLS).
    for (const table of TENANT_TABLES) {
      for (const sql of enableTenantRlsSql(table)) {
        this.addSql(sql);
      }
    }
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "wms_consumer" cascade;`);

    this.addSql(`drop table if exists "wms_dma" cascade;`);

    this.addSql(`drop table if exists "wms_smart_meter" cascade;`);

    this.addSql(`drop table if exists "wms_sub_dma" cascade;`);
  }

}
