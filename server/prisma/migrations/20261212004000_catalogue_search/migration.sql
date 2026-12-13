CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "Product_public_search_trgm_idx" ON "Product" USING GIN (
  lower(name || ' ' || slug || ' ' || coalesce(description, '') || ' ' ||
    coalesce(category, '') || ' ' || coalesce(subcategory, '') || ' ' || coalesce(sku, '')) gin_trgm_ops
) WHERE active AND "deletedAt" IS NULL;
