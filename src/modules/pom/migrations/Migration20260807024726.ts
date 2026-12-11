import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260807024726 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "indent" drop constraint if exists "indent_indent_number_unique";`);
    this.addSql(`alter table if exists "grn" drop constraint if exists "grn_grn_number_unique";`);
    this.addSql(`create table if not exists "grn" ("id" text not null, "grn_number" text not null, "indent_id" text null, "from_location_id" text not null, "to_location_id" text not null, "status" text check ("status" in ('dispatched', 'in_transit', 'received', 'partially_received', 'cancelled')) not null default 'dispatched', "dispatched_at" timestamptz not null, "dispatched_by" text not null, "received_at" timestamptz null, "received_by" text null, "vehicle_ref" text null, "notes" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "grn_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_grn_grn_number_unique" ON "grn" ("grn_number") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_grn_deleted_at" ON "grn" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_grn_to_location_id_status" ON "grn" ("to_location_id", "status") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "grn_line" ("id" text not null, "grn_id" text not null, "indent_line_id" text null, "inventory_item_id" text not null, "quantity_dispatched" integer not null, "quantity_received" integer not null default 0, "variance_reason" text null, "uom" text not null default 'EA', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "grn_line_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_grn_line_deleted_at" ON "grn_line" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "indent" ("id" text not null, "indent_number" text not null, "store_location_id" text not null, "warehouse_location_id" text not null, "status" text check ("status" in ('draft', 'submitted', 'approved', 'partially_fulfilled', 'fulfilled', 'cancelled')) not null default 'draft', "requested_date" timestamptz not null, "required_by_date" timestamptz null, "requested_by" text not null, "approved_by" text null, "approved_at" timestamptz null, "notes" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "indent_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_indent_indent_number_unique" ON "indent" ("indent_number") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_indent_deleted_at" ON "indent" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_indent_store_location_id_status" ON "indent" ("store_location_id", "status") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "indent_line" ("id" text not null, "indent_id" text not null, "inventory_item_id" text not null, "quantity_requested" integer not null, "quantity_approved" integer null, "quantity_dispatched" integer not null default 0, "uom" text not null default 'EA', "status" text check ("status" in ('pending', 'partially_dispatched', 'dispatched', 'cancelled')) not null default 'pending', "notes" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "indent_line_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_indent_line_deleted_at" ON "indent_line" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "stock_movement" ("id" text not null, "inventory_item_id" text not null, "location_id" text not null, "quantity" integer not null, "movement_type" text check ("movement_type" in ('po_receipt', 'indent_issue', 'grn_receipt', 'adjustment', 'transfer_in', 'transfer_out', 'wastage')) not null, "reference_type" text null, "reference_id" text null, "occurred_at" timestamptz not null, "unit_cost" numeric null, "reason" text null, "reverses_movement_id" text null, "created_by" text not null, "raw_unit_cost" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "stock_movement_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_stock_movement_deleted_at" ON "stock_movement" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_stock_movement_inventory_item_id_location_id_occurred_at" ON "stock_movement" ("inventory_item_id", "location_id", "occurred_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_stock_movement_reference_type_reference_id" ON "stock_movement" ("reference_type", "reference_id") WHERE deleted_at IS NULL;`);

    // ── Append-only enforcement (SC-4, FR-22) ────────────────────────────────
    // The ledger is the training data for the planned forecasting feature, so
    // "we only ever update it carefully" is not a guarantee anyone can verify
    // later. Corrections are posted as compensating rows instead. Follows the
    // `audit_log` precedent (CLAUDE.md logging rule 9).
    //
    // Revoked from the connecting role as well as PUBLIC, for deployments that
    // connect as a least-privileged user.
    this.addSql(`REVOKE UPDATE, DELETE ON TABLE "stock_movement" FROM PUBLIC;`);
    this.addSql(`DO $$ BEGIN EXECUTE format('REVOKE UPDATE, DELETE ON TABLE "stock_movement" FROM %I', current_user); END $$;`);

    // The REVOKE alone is NOT enough: a superuser bypasses privilege checks
    // entirely, and this application connects as one. Verified by attempting an
    // UPDATE after the revoke — it succeeded. The trigger is the enforcement
    // that actually holds; the revoke is the second layer under least
    // privilege.
    //
    // A future migration that genuinely must rewrite history has to drop this
    // trigger first — which is the point: it makes that a deliberate act rather
    // than an accident.
    this.addSql(`
      create or replace function "stock_movement_append_only"() returns trigger as $$
      begin
        raise exception 'stock_movement is append-only (%): post a compensating movement instead', TG_OP
          using errcode = 'restrict_violation';
      end;
      $$ language plpgsql;
    `);
    this.addSql(`drop trigger if exists "stock_movement_append_only" on "stock_movement";`);
    this.addSql(`
      create trigger "stock_movement_append_only"
        before update or delete on "stock_movement"
        for each row execute function "stock_movement_append_only"();
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "grn" cascade;`);

    this.addSql(`drop table if exists "grn_line" cascade;`);

    this.addSql(`drop table if exists "indent" cascade;`);

    this.addSql(`drop table if exists "indent_line" cascade;`);

    this.addSql(`drop table if exists "stock_movement" cascade;`);

    this.addSql(`drop function if exists "stock_movement_append_only"();`);
  }

}
