-- CreateTable
CREATE TABLE "streak_recoveries" (
    "user_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "streak_recoveries_pkey" PRIMARY KEY ("user_id","date")
);

-- AddForeignKey
ALTER TABLE "streak_recoveries" ADD CONSTRAINT "streak_recoveries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
