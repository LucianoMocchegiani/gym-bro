ALTER TABLE "member_signups" ALTER COLUMN "pack_id" DROP NOT NULL;
ALTER TABLE "member_signups" DROP CONSTRAINT "member_signups_pack_id_fkey";
ALTER TABLE "member_signups" ADD CONSTRAINT "member_signups_pack_id_fkey"
  FOREIGN KEY ("pack_id") REFERENCES "packs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
