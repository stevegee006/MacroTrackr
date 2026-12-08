-- CreateEnum
CREATE TYPE "ApiTokenKind" AS ENUM ('MANUAL', 'OAUTH');

-- CreateTable
CREATE TABLE "api_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "kind" "ApiTokenKind" NOT NULL DEFAULT 'MANUAL',
    "token_hash" VARCHAR(64) NOT NULL,
    "scopes" JSONB NOT NULL,
    "client_id" TEXT,
    "client_name" VARCHAR(200),
    "refresh_hash" VARCHAR(64),
    "prev_refresh_hash" VARCHAR(64),
    "refresh_rotated_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "connection_expires_at" TIMESTAMP(3),
    "last_used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "api_tokens_token_hash_key" ON "api_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "api_tokens_refresh_hash_key" ON "api_tokens"("refresh_hash");

-- CreateIndex
CREATE INDEX "api_tokens_user_id_idx" ON "api_tokens"("user_id");

-- CreateIndex
CREATE INDEX "api_tokens_prev_refresh_hash_idx" ON "api_tokens"("prev_refresh_hash");

-- AddForeignKey
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

