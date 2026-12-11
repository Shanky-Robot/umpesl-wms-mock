import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260128050849 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "purchase_order" drop constraint if exists "purchase_order_po_number_unique";`);
    this.addSql(`alter table if exists "contract" drop constraint if exists "contract_contract_number_unique";`);
    this.addSql(`create table if not exists "contract" ("id" text not null, "contract_number" text not null, "vendor_id" text not null, "title" text not null, "description" text null, "start_date" timestamptz not null, "end_date" timestamptz not null, "total_value" numeric not null default 0, "currency" text not null default 'INR', "status" text check ("status" in ('draft', 'active', 'expired', 'terminated')) not null default 'draft', "terms_and_conditions" text null, "metadata" jsonb null, "raw_total_value" jsonb not null default '{"value":"0","precision":20}', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "contract_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_contract_contract_number_unique" ON "contract" ("contract_number") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_contract_deleted_at" ON "contract" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "purchase_order" ("id" text not null, "po_number" text not null, "vendor_id" text not null, "status" text check ("status" in ('draft', 'submitted', 'approved', 'in_progress', 'partially_delivered', 'delivered', 'closed', 'cancelled')) not null default 'draft', "order_date" timestamptz not null, "expected_delivery_date" timestamptz not null, "actual_delivery_date" timestamptz null, "total_amount" numeric not null default 0, "currency" text not null default 'INR', "payment_terms" text null, "shipping_address" jsonb null, "billing_address" jsonb null, "notes" text null, "created_by" text not null, "approved_by" text null, "approved_at" timestamptz null, "cancelled_at" timestamptz null, "cancellation_reason" text null, "version" integer not null default 1, "parent_po_id" text null, "contract_id" text null, "metadata" jsonb null, "raw_total_amount" jsonb not null default '{"value":"0","precision":20}', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "purchase_order_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_purchase_order_po_number_unique" ON "purchase_order" ("po_number") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_deleted_at" ON "purchase_order" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "purchase_order_approval" ("id" text not null, "purchase_order_id" text not null, "approver_id" text not null, "approval_level" integer not null default 1, "status" text check ("status" in ('pending', 'approved', 'rejected')) not null default 'pending', "comments" text null, "approved_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "purchase_order_approval_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_approval_purchase_order_id" ON "purchase_order_approval" ("purchase_order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_approval_deleted_at" ON "purchase_order_approval" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "purchase_order_line_item" ("id" text not null, "purchase_order_id" text not null, "part_id" text null, "description" text not null, "quantity_ordered" integer not null, "quantity_received" integer not null default 0, "unit_of_measure" text not null default 'EA', "unit_price" numeric not null, "total_price" numeric not null, "expected_delivery_date" timestamptz null, "actual_delivery_date" timestamptz null, "status" text check ("status" in ('pending', 'partially_received', 'received', 'cancelled')) not null default 'pending', "notes" text null, "metadata" jsonb null, "raw_unit_price" jsonb not null, "raw_total_price" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "purchase_order_line_item_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_line_item_purchase_order_id" ON "purchase_order_line_item" ("purchase_order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_line_item_deleted_at" ON "purchase_order_line_item" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "purchase_order_delivery" ("id" text not null, "purchase_order_id" text not null, "line_item_id" text not null, "delivery_date" timestamptz not null, "quantity_delivered" integer not null, "received_by" text not null, "delivery_note_number" text null, "quality_check_status" text check ("quality_check_status" in ('pending', 'passed', 'failed', 'waived')) not null default 'pending', "quality_check_notes" text null, "notes" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "purchase_order_delivery_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_delivery_purchase_order_id" ON "purchase_order_delivery" ("purchase_order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_delivery_line_item_id" ON "purchase_order_delivery" ("line_item_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_purchase_order_delivery_deleted_at" ON "purchase_order_delivery" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "purchase_order_approval" add constraint "purchase_order_approval_purchase_order_id_foreign" foreign key ("purchase_order_id") references "purchase_order" ("id") on update cascade;`);

    this.addSql(`alter table if exists "purchase_order_line_item" add constraint "purchase_order_line_item_purchase_order_id_foreign" foreign key ("purchase_order_id") references "purchase_order" ("id") on update cascade;`);

    this.addSql(`alter table if exists "purchase_order_delivery" add constraint "purchase_order_delivery_purchase_order_id_foreign" foreign key ("purchase_order_id") references "purchase_order" ("id") on update cascade;`);
    this.addSql(`alter table if exists "purchase_order_delivery" add constraint "purchase_order_delivery_line_item_id_foreign" foreign key ("line_item_id") references "purchase_order_line_item" ("id") on update cascade;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "purchase_order_approval" drop constraint if exists "purchase_order_approval_purchase_order_id_foreign";`);

    this.addSql(`alter table if exists "purchase_order_line_item" drop constraint if exists "purchase_order_line_item_purchase_order_id_foreign";`);

    this.addSql(`alter table if exists "purchase_order_delivery" drop constraint if exists "purchase_order_delivery_purchase_order_id_foreign";`);

    this.addSql(`alter table if exists "purchase_order_delivery" drop constraint if exists "purchase_order_delivery_line_item_id_foreign";`);

    this.addSql(`drop table if exists "contract" cascade;`);

    this.addSql(`drop table if exists "purchase_order" cascade;`);

    this.addSql(`drop table if exists "purchase_order_approval" cascade;`);

    this.addSql(`drop table if exists "purchase_order_line_item" cascade;`);

    this.addSql(`drop table if exists "purchase_order_delivery" cascade;`);
  }

}
