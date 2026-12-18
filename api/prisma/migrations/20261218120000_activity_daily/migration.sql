CREATE TABLE "activity_daily" (
    "tenant_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "surface" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "activity_daily_pkey" PRIMARY KEY ("tenant_id", "day", "surface", "actor")
);

ALTER TABLE "activity_daily" ADD CONSTRAINT "activity_daily_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
