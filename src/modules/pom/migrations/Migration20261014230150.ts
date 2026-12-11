import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261014230150 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "vendor" add column if not exists "risk_level" text check ("risk_level" in ('low', 'medium', 'high')) not null default 'low', add column if not exists "risk_reason" text null, add column if not exists "risk_assessed_by" text null, add column if not exists "risk_assessed_at" timestamptz null, add column if not exists "created_by" text null;`);

    // Carry over any risk recorded in metadata, which the authorization
    // middleware read before this column existed. Only valid levels; anything
    // else keeps the default. `metadata.created_by` is NOT carried over: it
    // came from the request body, so it cannot back a segregation-of-duties
    // check — pre-existing vendors simply have no recorded creator.
    this.addSql(`update "vendor" set "risk_level" = "metadata"->>'risk_level' where "metadata"->>'risk_level' in ('low', 'medium', 'high');`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "vendor" drop column if exists "risk_level", drop column if exists "risk_reason", drop column if exists "risk_assessed_by", drop column if exists "risk_assessed_at", drop column if exists "created_by";`);
  }

}
