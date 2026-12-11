import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260818045330 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "product_packaging" drop constraint if exists "product_packaging_inventory_item_id_packaging_unit_id_unique";`);
    this.addSql(`drop index if exists "IDX_product_packaging_product_id_packaging_unit_id_unique";`);
    this.addSql(`drop index if exists "IDX_product_packaging_product_id_tier";`);

    this.addSql(`alter table if exists "product_packaging" rename column "product_id" to "inventory_item_id";`);

    // The rename preserves values, and those values are PRODUCT ids sitting in
    // a column that now means inventory item. They cannot be translated: the
    // product→variant→inventory_item path only exists for variants with
    // `manage_inventory` enabled, and rows written before this migration were
    // not required to have one.
    //
    // A row still holding a `prod_` id could never resolve to stock, so it is
    // deleted rather than left to fail silently at read time. Its prices go
    // with it — they are keyed on the rung and would otherwise orphan.
    // Real inventory item ids are `iitem_`-prefixed, so this cannot match a
    // correctly-keyed row.
    this.addSql(`delete from "product_packaging_price" where "product_packaging_id" in (select "id" from "product_packaging" where "inventory_item_id" like 'prod\\_%');`);
    this.addSql(`delete from "product_packaging" where "inventory_item_id" like 'prod\\_%';`);

    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_product_packaging_inventory_item_id_packaging_unit_id_unique" ON "product_packaging" ("inventory_item_id", "packaging_unit_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_packaging_inventory_item_id_tier" ON "product_packaging" ("inventory_item_id", "tier") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_product_packaging_inventory_item_id_packaging_unit_id_unique";`);
    this.addSql(`drop index if exists "IDX_product_packaging_inventory_item_id_tier";`);

    this.addSql(`alter table if exists "product_packaging" rename column "inventory_item_id" to "product_id";`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_product_packaging_product_id_packaging_unit_id_unique" ON "product_packaging" ("product_id", "packaging_unit_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_packaging_product_id_tier" ON "product_packaging" ("product_id", "tier") WHERE deleted_at IS NULL;`);
  }

}
