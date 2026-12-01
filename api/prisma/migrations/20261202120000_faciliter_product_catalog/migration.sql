CREATE TABLE faciliter_product_categories (
  code varchar(48) PRIMARY KEY,
  name varchar(100) NOT NULL,
  sort_order smallint NOT NULL UNIQUE
);

INSERT INTO faciliter_product_categories (code, name, sort_order) VALUES
  ('electronics', 'Electrónica', 1),
  ('home-garden', 'Hogar y Jardín', 2),
  ('clothing-accessories', 'Ropa y Accesorios', 3),
  ('sports-fitness', 'Deportes y Fitness', 4),
  ('beauty-personal-care', 'Belleza y Cuidado Personal', 5),
  ('vehicles-accessories', 'Vehículos y Accesorios', 6),
  ('baby-toys', 'Bebés y Juguetes', 7),
  ('tools-construction', 'Herramientas y Construcción', 8),
  ('food-beverages', 'Alimentos y Bebidas', 9),
  ('pets', 'Mascotas', 10),
  ('other', 'Otros', 11);

ALTER TABLE products
  ADD COLUMN category_code varchar(48),
  ADD COLUMN sku varchar(64),
  ADD COLUMN brand varchar(120),
  ADD COLUMN model varchar(120),
  ADD COLUMN gtin varchar(14),
  ADD COLUMN weight_grams integer,
  ADD COLUMN length_mm integer,
  ADD COLUMN width_mm integer,
  ADD COLUMN height_mm integer,
  ADD CONSTRAINT products_category_fk FOREIGN KEY (category_code)
    REFERENCES faciliter_product_categories(code),
  ADD CONSTRAINT products_weight_positive CHECK (weight_grams IS NULL OR weight_grams > 0),
  ADD CONSTRAINT products_dimensions_positive CHECK (
    (length_mm IS NULL AND width_mm IS NULL AND height_mm IS NULL) OR
    (length_mm IS NOT NULL AND width_mm IS NOT NULL AND height_mm IS NOT NULL
      AND length_mm > 0 AND width_mm > 0 AND height_mm > 0)
  ),
  ADD CONSTRAINT products_gtin_format CHECK (
    gtin IS NULL OR gtin ~ '^([0-9]{8}|[0-9]{12,14})$'
  );
CREATE UNIQUE INDEX products_tenant_sku_unique
  ON products (tenant_id, lower(sku)) WHERE sku IS NOT NULL;

CREATE TABLE product_attribute_definitions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category_code varchar(48) REFERENCES faciliter_product_categories(code),
  key varchar(64) NOT NULL,
  label varchar(120) NOT NULL,
  value_type varchar(10) NOT NULL CHECK (value_type IN ('TEXT', 'NUMBER', 'BOOLEAN')),
  required boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX product_attribute_definitions_tenant_key_unique
  ON product_attribute_definitions (tenant_id, lower(key));

CREATE TABLE product_attribute_values (
  tenant_id uuid NOT NULL,
  product_id uuid NOT NULL,
  definition_id uuid NOT NULL,
  value jsonb NOT NULL,
  PRIMARY KEY (tenant_id, product_id, definition_id),
  CONSTRAINT product_attribute_values_product_fk FOREIGN KEY (tenant_id, product_id)
    REFERENCES products(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT product_attribute_values_definition_fk FOREIGN KEY (tenant_id, definition_id)
    REFERENCES product_attribute_definitions(tenant_id, id) ON DELETE CASCADE
);
