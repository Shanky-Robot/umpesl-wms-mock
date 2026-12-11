import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * Initial schema for the saved-views module.
 *
 *   saved_view             — user-owned filter+sort presets, scoped to a
 *                            grid via resource_key
 *   saved_view_permission  — sharing entries (per-user or per-role) when
 *                            visibility = "shared"
 */
export class Migration20260413120000 extends Migration {

  override async up(): Promise<void> {
    // ── saved_view ──────────────────────────────────────────────────────
    this.addSql(`
      create table if not exists "saved_view" (
        "id" text not null,
        "resource_key" text not null,
        "name" text not null,
        "owner_id" text not null,
        "visibility" text check ("visibility" in ('private', 'shared')) not null default 'private',
        "filter_model" jsonb not null default '{}',
        "sort_model" jsonb not null default '[]',
        "is_pinned" boolean not null default false,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        "deleted_at" timestamptz null,
        constraint "saved_view_pkey" primary key ("id")
      );
    `)

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saved_view_resource_key" ON "saved_view" ("resource_key") WHERE deleted_at IS NULL;`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saved_view_owner_id" ON "saved_view" ("owner_id") WHERE deleted_at IS NULL;`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saved_view_visibility" ON "saved_view" ("visibility") WHERE deleted_at IS NULL;`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saved_view_deleted_at" ON "saved_view" ("deleted_at") WHERE deleted_at IS NULL;`)

    // ── saved_view_permission ───────────────────────────────────────────
    this.addSql(`
      create table if not exists "saved_view_permission" (
        "id" text not null,
        "saved_view_id" text not null,
        "target_type" text check ("target_type" in ('user', 'role')) not null,
        "target_id" text not null,
        "target_name" text null,
        "level" text check ("level" in ('view', 'edit')) not null default 'view',
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        "deleted_at" timestamptz null,
        constraint "saved_view_permission_pkey" primary key ("id"),
        constraint "saved_view_permission_view_fk" foreign key ("saved_view_id") references "saved_view" ("id") on delete cascade
      );
    `)

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saved_view_permission_view" ON "saved_view_permission" ("saved_view_id") WHERE deleted_at IS NULL;`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saved_view_permission_target" ON "saved_view_permission" ("target_type", "target_id") WHERE deleted_at IS NULL;`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saved_view_permission_deleted_at" ON "saved_view_permission" ("deleted_at") WHERE deleted_at IS NULL;`)
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "saved_view_permission" cascade;`)
    this.addSql(`drop table if exists "saved_view" cascade;`)
  }
}
