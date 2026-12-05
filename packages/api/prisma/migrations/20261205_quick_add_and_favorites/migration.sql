-- Quick add: a log entry may have no saved food and carry its own name.
ALTER TABLE "food_logs" ADD COLUMN     "name" VARCHAR(255),
ALTER COLUMN "food_item_id" DROP NOT NULL;

-- Per-user favorite foods (food_items is shared by all users).
CREATE TABLE "favorite_foods" (
    "user_id" UUID NOT NULL,
    "food_item_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorite_foods_pkey" PRIMARY KEY ("user_id","food_item_id")
);

ALTER TABLE "favorite_foods" ADD CONSTRAINT "favorite_foods_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "favorite_foods" ADD CONSTRAINT "favorite_foods_food_item_id_fkey" FOREIGN KEY ("food_item_id") REFERENCES "food_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
