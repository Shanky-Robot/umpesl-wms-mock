import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261029033448 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "wms_dma" add column if not exists "original_code" text null, add column if not exists "name_hi" text null;`);

    this.addSql(`alter table if exists "wms_sub_dma" add column if not exists "original_code" text null, add column if not exists "name_hi" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "wms_dma" drop column if exists "original_code", drop column if exists "name_hi";`);

    this.addSql(`alter table if exists "wms_sub_dma" drop column if exists "original_code", drop column if exists "name_hi";`);
  }

}
