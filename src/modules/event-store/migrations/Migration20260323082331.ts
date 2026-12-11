import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260323082331 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "event_outbox_entry" ("id" text not null, "aggregate_type" text not null, "aggregate_id" text not null, "event_type" text not null, "payload" jsonb not null, "published" boolean not null default false, "published_at" timestamptz null, "retry_count" integer not null default 0, "last_error" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "event_outbox_entry_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_outbox_entry_deleted_at" ON "event_outbox_entry" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_outbox_unpublished" ON "event_outbox_entry" ("published", "created_at") WHERE published = false AND deleted_at IS NULL;`);

    this.addSql(`create table if not exists "event_store_entry" ("id" text not null, "aggregate_id" text not null, "aggregate_type" text not null, "event_type" text not null, "event_data" jsonb not null, "metadata" jsonb null, "version" integer not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "event_store_entry_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_store_entry_deleted_at" ON "event_store_entry" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_event_store_aggregate_version" ON "event_store_entry" ("aggregate_id", "version") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_store_aggregate_lookup" ON "event_store_entry" ("aggregate_id", "aggregate_type") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_store_event_type" ON "event_store_entry" ("event_type") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "event_outbox_entry" cascade;`);

    this.addSql(`drop table if exists "event_store_entry" cascade;`);
  }

}
