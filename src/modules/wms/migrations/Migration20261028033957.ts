import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import { enableTenantRlsSql } from "@cortex/tenancy";

/** Network tables that gain the ULB they sit in. */
const NETWORK_TABLES = ["wms_dma", "wms_sub_dma", "wms_consumer", "wms_smart_meter"];

export class Migration20261028033957 extends Migration {

  /**
   * Projects as the tenant (SRS Module 1): Circles and ULBs become WMS
   * records inside the Project, and every network row records its ULB.
   *
   * `ulb_id` is generated NOT NULL, which fails on tables that already hold
   * rows. It is added nullable and made NOT NULL here only where a table is
   * empty (a fresh install). On a database with PoC data the move into the
   * Project (src/scripts/migrate-wms-to-projects.ts) fills it and then sets
   * NOT NULL itself.
   *
   * Uniqueness follows BR-H-11: DMA codes per ULB, Sub-DMA codes per DMA,
   * consumer numbers per ULB; Circle and ULB codes per Project.
   */
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "wms_sub_dma" drop constraint if exists "wms_sub_dma_dma_id_code_unique";`);
    this.addSql(`alter table if exists "wms_dma" drop constraint if exists "wms_dma_tenant_id_ulb_id_code_unique";`);
    this.addSql(`alter table if exists "wms_consumer" drop constraint if exists "wms_consumer_tenant_id_ulb_id_consumer_number_unique";`);
    this.addSql(`alter table if exists "wms_ulb" drop constraint if exists "wms_ulb_tenant_id_code_unique";`);
    this.addSql(`alter table if exists "wms_circle" drop constraint if exists "wms_circle_tenant_id_code_unique";`);
    this.addSql(`create table if not exists "wms_circle" ("id" text not null, "tenant_id" text not null, "scope_path" text not null, "code" text not null, "name" text not null, "name_hi" text null, "status" text check ("status" in ('draft', 'submitted', 'approved')) not null default 'draft', "submitted_by" text null, "submitted_at" timestamptz null, "approved_by" text null, "approved_at" timestamptz null, "rejection_reason" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "wms_circle_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_circle_deleted_at" ON "wms_circle" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_circle_tenant_id" ON "wms_circle" ("tenant_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_circle_tenant_id_scope_path" ON "wms_circle" ("tenant_id", "scope_path") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_circle_tenant_id_code_unique" ON "wms_circle" ("tenant_id", "code") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "wms_ulb" ("id" text not null, "tenant_id" text not null, "scope_path" text not null, "circle_id" text not null, "code" text not null, "name" text not null, "name_hi" text null, "status" text check ("status" in ('pending', 'active')) not null default 'pending', "submitted_by" text null, "approved_by" text null, "approved_at" timestamptz null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "wms_ulb_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_ulb_deleted_at" ON "wms_ulb" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_ulb_tenant_id" ON "wms_ulb" ("tenant_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_ulb_tenant_id_scope_path" ON "wms_ulb" ("tenant_id", "scope_path") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_ulb_circle_id" ON "wms_ulb" ("circle_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_ulb_tenant_id_code_unique" ON "wms_ulb" ("tenant_id", "code") WHERE deleted_at IS NULL;`);

    this.addSql(`drop index if exists "IDX_wms_consumer_tenant_id_consumer_number_unique";`);

    this.addSql(`alter table if exists "wms_consumer" add column if not exists "ulb_id" text null;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_consumer_ulb_id" ON "wms_consumer" ("ulb_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_consumer_tenant_id_ulb_id_consumer_number_unique" ON "wms_consumer" ("tenant_id", "ulb_id", "consumer_number") WHERE deleted_at IS NULL;`);

    this.addSql(`drop index if exists "IDX_wms_dma_tenant_id_code_unique";`);

    this.addSql(`alter table if exists "wms_dma" add column if not exists "ulb_id" text null;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_dma_ulb_id" ON "wms_dma" ("ulb_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_dma_tenant_id_ulb_id_code_unique" ON "wms_dma" ("tenant_id", "ulb_id", "code") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "wms_smart_meter" add column if not exists "ulb_id" text null;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_smart_meter_ulb_id" ON "wms_smart_meter" ("ulb_id") WHERE deleted_at IS NULL;`);

    this.addSql(`drop index if exists "IDX_wms_sub_dma_dma_id";`);
    this.addSql(`drop index if exists "IDX_wms_sub_dma_tenant_id_code_unique";`);

    this.addSql(`alter table if exists "wms_sub_dma" add column if not exists "ulb_id" text null;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_sub_dma_ulb_id" ON "wms_sub_dma" ("ulb_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_sub_dma_dma_id_code_unique" ON "wms_sub_dma" ("dma_id", "code") WHERE deleted_at IS NULL;`);

    for (const table of NETWORK_TABLES) {
      this.addSql(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM "${table}" WHERE "ulb_id" IS NULL) THEN ALTER TABLE "${table}" ALTER COLUMN "ulb_id" SET NOT NULL; END IF; END $$;`);
    }

    // Database-level Project isolation, as on the other WMS tables.
    for (const table of ["wms_circle", "wms_ulb"]) {
      for (const sql of enableTenantRlsSql(table)) {
        this.addSql(sql);
      }
    }
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "wms_circle" cascade;`);

    this.addSql(`drop table if exists "wms_ulb" cascade;`);

    this.addSql(`drop index if exists "IDX_wms_consumer_ulb_id";`);
    this.addSql(`drop index if exists "IDX_wms_consumer_tenant_id_ulb_id_consumer_number_unique";`);
    this.addSql(`alter table if exists "wms_consumer" drop column if exists "ulb_id";`);

    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_consumer_tenant_id_consumer_number_unique" ON "wms_consumer" ("tenant_id", "consumer_number") WHERE deleted_at IS NULL;`);

    this.addSql(`drop index if exists "IDX_wms_dma_ulb_id";`);
    this.addSql(`drop index if exists "IDX_wms_dma_tenant_id_ulb_id_code_unique";`);
    this.addSql(`alter table if exists "wms_dma" drop column if exists "ulb_id";`);

    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_dma_tenant_id_code_unique" ON "wms_dma" ("tenant_id", "code") WHERE deleted_at IS NULL;`);

    this.addSql(`drop index if exists "IDX_wms_smart_meter_ulb_id";`);
    this.addSql(`alter table if exists "wms_smart_meter" drop column if exists "ulb_id";`);

    this.addSql(`drop index if exists "IDX_wms_sub_dma_ulb_id";`);
    this.addSql(`drop index if exists "IDX_wms_sub_dma_dma_id_code_unique";`);
    this.addSql(`alter table if exists "wms_sub_dma" drop column if exists "ulb_id";`);

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_sub_dma_dma_id" ON "wms_sub_dma" ("dma_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_wms_sub_dma_tenant_id_code_unique" ON "wms_sub_dma" ("tenant_id", "code") WHERE deleted_at IS NULL;`);
  }

}
