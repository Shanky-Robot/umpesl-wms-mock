import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260818015131 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "packaging_unit" drop column if exists "category";`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "packaging_unit" add column if not exists "category" text check ("category" in ('unit', 'logistics')) not null default 'unit';`);
  }

}
