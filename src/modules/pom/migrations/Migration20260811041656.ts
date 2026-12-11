import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260811041656 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "reorder_suggestion" ("id" text not null, "run_id" text not null, "inventory_item_id" text not null, "location_id" text not null, "status" text check ("status" in ('ok', 'exception', 'no_vendor', 'insufficient_history', 'no_demand', 'not_required')) not null, "outcome" text check ("outcome" in ('pending', 'drafted', 'submitted', 'dismissed', 'superseded')) not null default 'pending', "on_hand" integer not null, "reserved" integer not null, "on_order" integer not null, "committed" integer not null, "inventory_position" integer not null, "mean_daily_demand_milli" integer not null, "demand_stddev_milli" integer not null default 0, "demand_source" text not null, "sample_days" integer not null, "lead_time_days" integer not null, "review_period_days" integer not null, "transit_days" integer not null default 0, "protection_period_days" integer not null, "service_level_percent" integer not null, "safety_stock" integer not null, "reorder_point" integer not null, "cycle_cover_days" integer not null, "order_up_to" integer not null, "raw_quantity" integer not null, "final_quantity" integer null, "projected_depletion_date" timestamptz null, "latest_safe_order_date" timestamptz null, "recommended_order_date" timestamptz null, "is_overdue" boolean not null default false, "days_overdue" integer not null default 0, "vendor_id" text null, "vendor_deciding_step" text null, "unit_price" numeric null, "constraint_trail" jsonb null, "exception_codes" jsonb null, "decision_basis" jsonb null, "purchase_order_id" text null, "metadata" jsonb null, "raw_unit_price" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "reorder_suggestion_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_reorder_suggestion_deleted_at" ON "reorder_suggestion" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_reorder_suggestion_run_id" ON "reorder_suggestion" ("run_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_reorder_suggestion_inventory_item_id_location_id" ON "reorder_suggestion" ("inventory_item_id", "location_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_reorder_suggestion_location_id_outcome" ON "reorder_suggestion" ("location_id", "outcome") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "replenishment_run" ("id" text not null, "location_id" text not null, "mode" text check ("mode" in ('live', 'dry_run')) not null default 'live', "status" text check ("status" in ('running', 'completed', 'failed', 'suppressed')) not null default 'running', "started_at" timestamptz not null, "finished_at" timestamptz null, "engine_version" text not null, "counts_by_status" jsonb null, "suppressed_reason" text null, "error_message" text null, "triggered_by" text not null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "replenishment_run_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_replenishment_run_deleted_at" ON "replenishment_run" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_replenishment_run_location_id_started_at" ON "replenishment_run" ("location_id", "started_at") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "reorder_rule" add column if not exists "scope" text check ("scope" in ('item', 'category', 'location_default')) not null default 'item', add column if not exists "target_cycle_cover_days" integer null, add column if not exists "min_sample_days" integer not null default 14, add column if not exists "manual_rop" integer null, add column if not exists "autonomy_level" integer null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "reorder_suggestion" cascade;`);

    this.addSql(`drop table if exists "replenishment_run" cascade;`);

    this.addSql(`alter table if exists "reorder_rule" drop column if exists "scope", drop column if exists "target_cycle_cover_days", drop column if exists "min_sample_days", drop column if exists "manual_rop", drop column if exists "autonomy_level";`);
  }

}
