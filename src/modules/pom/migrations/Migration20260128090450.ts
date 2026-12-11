import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260128090450 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "purchase_order_approval" drop constraint if exists "purchase_order_approval_purchase_order_id_foreign";`);

    this.addSql(`alter table if exists "purchase_order_delivery" drop constraint if exists "purchase_order_delivery_purchase_order_id_foreign";`);
    this.addSql(`alter table if exists "purchase_order_delivery" drop constraint if exists "purchase_order_delivery_line_item_id_foreign";`);

    this.addSql(`alter table if exists "purchase_order_line_item" drop constraint if exists "purchase_order_line_item_purchase_order_id_foreign";`);

    this.addSql(`drop index if exists "IDX_purchase_order_approval_purchase_order_id";`);

    this.addSql(`drop index if exists "IDX_purchase_order_delivery_purchase_order_id";`);
    this.addSql(`drop index if exists "IDX_purchase_order_delivery_line_item_id";`);

    this.addSql(`drop index if exists "IDX_purchase_order_line_item_purchase_order_id";`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "purchase_order_approval" add constraint "purchase_order_approval_purchase_order_id_foreign" foreign key ("purchase_order_id") references "purchase_order" ("id") on update cascade;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_approval_purchase_order_id" ON "purchase_order_approval" ("purchase_order_id") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "purchase_order_line_item" add constraint "purchase_order_line_item_purchase_order_id_foreign" foreign key ("purchase_order_id") references "purchase_order" ("id") on update cascade;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_line_item_purchase_order_id" ON "purchase_order_line_item" ("purchase_order_id") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "purchase_order_delivery" add constraint "purchase_order_delivery_purchase_order_id_foreign" foreign key ("purchase_order_id") references "purchase_order" ("id") on update cascade;`);
    this.addSql(`alter table if exists "purchase_order_delivery" add constraint "purchase_order_delivery_line_item_id_foreign" foreign key ("line_item_id") references "purchase_order_line_item" ("id") on update cascade;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_delivery_purchase_order_id" ON "purchase_order_delivery" ("purchase_order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_delivery_line_item_id" ON "purchase_order_delivery" ("line_item_id") WHERE deleted_at IS NULL;`);
  }

}
