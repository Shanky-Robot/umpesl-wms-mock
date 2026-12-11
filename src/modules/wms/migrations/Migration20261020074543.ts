import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261020074543 extends Migration {

  /**
   * Scope paths for hierarchical isolation inside a ULB (`@cortex/tenancy`).
   * Generated as NOT NULL columns, which fails on tables that already hold
   * rows, so the columns are added nullable, back-filled from the existing
   * links (DMA → Sub-DMA → consumer → meter), and only then made NOT NULL
   * where every row has a node to sit under.
   */
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "wms_dma" add column if not exists "scope_path" text null;`);
    this.addSql(`alter table if exists "wms_sub_dma" add column if not exists "scope_path" text null;`);
    this.addSql(`alter table if exists "wms_consumer" add column if not exists "scope_path" text null;`);
    this.addSql(`alter table if exists "wms_smart_meter" add column if not exists "scope_path" text null;`);

    // DMA: its own id. Sub-DMA: <dma path>/<own id>.
    this.addSql(`update "wms_dma" set "scope_path" = "id" where "scope_path" is null;`);
    this.addSql(`update "wms_sub_dma" s set "scope_path" = d."scope_path" || '/' || s."id" from "wms_dma" d where d."id" = s."dma_id" and s."scope_path" is null;`);
    // Consumer: its Sub-DMA's path (null when not placed in one).
    this.addSql(`update "wms_consumer" c set "scope_path" = s."scope_path" from "wms_sub_dma" s where s."id" = c."sub_dma_id" and c."scope_path" is null;`);
    // Meter: its own Sub-DMA's path, else its consumer's.
    this.addSql(`update "wms_smart_meter" m set "scope_path" = s."scope_path" from "wms_sub_dma" s where s."id" = m."sub_dma_id" and m."scope_path" is null;`);
    this.addSql(`update "wms_smart_meter" m set "scope_path" = c."scope_path" from "wms_consumer" c where c."id" = m."consumer_id" and m."sub_dma_id" is null and m."scope_path" is null;`);

    this.addSql(`alter table if exists "wms_dma" alter column "scope_path" set not null;`);
    this.addSql(`alter table if exists "wms_sub_dma" alter column "scope_path" set not null;`);

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_dma_tenant_id_scope_path" ON "wms_dma" ("tenant_id", "scope_path") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_sub_dma_tenant_id_scope_path" ON "wms_sub_dma" ("tenant_id", "scope_path") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_consumer_tenant_id_scope_path" ON "wms_consumer" ("tenant_id", "scope_path") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_wms_smart_meter_tenant_id_scope_path" ON "wms_smart_meter" ("tenant_id", "scope_path") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_wms_consumer_tenant_id_scope_path";`);
    this.addSql(`alter table if exists "wms_consumer" drop column if exists "scope_path";`);

    this.addSql(`drop index if exists "IDX_wms_dma_tenant_id_scope_path";`);
    this.addSql(`alter table if exists "wms_dma" drop column if exists "scope_path";`);

    this.addSql(`drop index if exists "IDX_wms_smart_meter_tenant_id_scope_path";`);
    this.addSql(`alter table if exists "wms_smart_meter" drop column if exists "scope_path";`);

    this.addSql(`drop index if exists "IDX_wms_sub_dma_tenant_id_scope_path";`);
    this.addSql(`alter table if exists "wms_sub_dma" drop column if exists "scope_path";`);
  }

}
