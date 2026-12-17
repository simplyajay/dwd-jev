/*
  Warnings:

  - A unique constraint covering the columns `[gso]` on the table `chart_of_accounts` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "chart_of_accounts_gso_key" ON "chart_of_accounts"("gso");
