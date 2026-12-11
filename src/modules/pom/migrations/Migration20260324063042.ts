import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260324063042 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "vendor" drop constraint if exists "vendor_vendor_code_unique";`);
    this.addSql(`create table if not exists "vendor" ("id" text not null, "vendor_code" text not null, "name" text not null, "legal_name" text not null, "vendor_type" text check ("vendor_type" in ('manufacturer', 'distributor', 'service_provider', 'oem')) not null default 'distributor', "status" text check ("status" in ('pending_approval', 'active', 'inactive', 'blacklisted')) not null default 'pending_approval', "gst_number" text null, "pan_number" text null, "msme_registered" boolean not null default false, "msme_number" text null, "msme_category" text check ("msme_category" in ('micro', 'small', 'medium')) null, "primary_contact_name" text not null, "primary_contact_email" text not null, "primary_contact_phone" text not null, "website" text null, "address_line_1" text not null, "address_line_2" text null, "city" text not null, "state" text not null, "postal_code" text not null, "country" text not null default 'IN', "bank_name" text null, "bank_account_number" text null, "bank_ifsc_code" text null, "bank_branch" text null, "payment_terms_default" text not null default 'Net 30', "credit_limit" numeric null, "credit_days" integer not null default 30, "rating" integer null, "total_orders" integer not null default 0, "total_order_value" numeric not null default 0, "on_time_delivery_rate" integer null, "quality_rating" integer null, "notes" text null, "blacklist_reason" text null, "blacklisted_at" timestamptz null, "metadata" jsonb null, "raw_credit_limit" jsonb null, "raw_total_order_value" jsonb not null default '{"value":"0","precision":20}', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "vendor_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_vendor_vendor_code_unique" ON "vendor" ("vendor_code") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_vendor_deleted_at" ON "vendor" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "purchase_order" add column if not exists "department" text null, add column if not exists "priority" text check ("priority" in ('low', 'medium', 'high', 'critical')) not null default 'medium';`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "vendor" cascade;`);

    this.addSql(`alter table if exists "purchase_order" drop column if exists "department", drop column if exists "priority";`);
  }

}
