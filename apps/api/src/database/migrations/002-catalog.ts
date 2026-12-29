import { BIG_ID, ID, TABLE, TIMESTAMPS } from './columns.ts';

export const catalog = {
  name: '002-catalog',
  up: [
    `CREATE TABLE motorcycle_categories (
      ${ID},
      name VARCHAR(80) NOT NULL,
      slug VARCHAR(100) NOT NULL,
      sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      ${TIMESTAMPS},
      UNIQUE KEY uk_mc_slug (slug)
    ) ${TABLE}`,
    `INSERT INTO motorcycle_categories (name, slug, sort_order) VALUES
      ('Matic', 'matic', 1), ('Cub / Bebek', 'cub-bebek', 2), ('Sport', 'sport', 3),
      ('Big Bike', 'big-bike', 4), ('Electric Vehicle (EV)', 'electric-vehicle', 5)`,
    `CREATE TABLE motorcycle_models (
      ${ID},
      category_id INT UNSIGNED NOT NULL,
      name VARCHAR(120) NOT NULL,
      slug VARCHAR(140) NOT NULL,
      model_code VARCHAR(40) NULL,
      engine_cc DECIMAL(6,1) UNSIGNED NULL,
      year_start SMALLINT UNSIGNED NULL,
      year_end SMALLINT UNSIGNED NULL,
      photo_path VARCHAR(255) NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      ${TIMESTAMPS},
      UNIQUE KEY uk_mm_slug (slug),
      KEY ix_mm_category (category_id, is_active, name),
      KEY ix_mm_created (is_active, created_at),
      CONSTRAINT fk_mm_category FOREIGN KEY (category_id) REFERENCES motorcycle_categories (id),
      CONSTRAINT ck_mm_years CHECK (year_end IS NULL OR year_start IS NULL OR year_end >= year_start)
    ) ${TABLE}`,
    // Index fungsional: tanpa COALESCE, dua varian tanpa tahun akan lolos sebagai unik.
    `CREATE TABLE motorcycle_variants (
      ${ID},
      model_id INT UNSIGNED NOT NULL,
      name VARCHAR(120) NOT NULL,
      variant_code VARCHAR(40) NULL,
      year_start SMALLINT UNSIGNED NULL,
      year_end SMALLINT UNSIGNED NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      ${TIMESTAMPS},
      UNIQUE KEY uk_mv_model_name_year (model_id, name, (COALESCE(year_start, 0))),
      CONSTRAINT fk_mv_model FOREIGN KEY (model_id) REFERENCES motorcycle_models (id),
      CONSTRAINT ck_mv_years CHECK (year_end IS NULL OR year_start IS NULL OR year_end >= year_start)
    ) ${TABLE}`,
    `CREATE TABLE catalogs (
      ${ID},
      model_id INT UNSIGNED NOT NULL,
      title VARCHAR(190) NOT NULL,
      slug VARCHAR(210) NOT NULL,
      period_start SMALLINT UNSIGNED NULL,
      period_end SMALLINT UNSIGNED NULL,
      current_version_id INT UNSIGNED NULL,
      status ENUM('draft', 'published', 'archived') NOT NULL DEFAULT 'draft',
      allow_download BOOLEAN NOT NULL DEFAULT TRUE,
      published_at DATETIME(3) NULL,
      ${TIMESTAMPS},
      UNIQUE KEY uk_catalogs_slug (slug),
      KEY ix_catalogs_model (model_id, status),
      KEY ix_catalogs_status (status, published_at),
      CONSTRAINT fk_catalogs_model FOREIGN KEY (model_id) REFERENCES motorcycle_models (id)
    ) ${TABLE}`,
    `CREATE TABLE catalog_versions (
      ${ID},
      catalog_id INT UNSIGNED NOT NULL,
      version_label VARCHAR(40) NOT NULL,
      public_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      file_path VARCHAR(255) NOT NULL,
      file_size BIGINT UNSIGNED NOT NULL,
      sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      page_count INT UNSIGNED NULL,
      text_status ENUM('native', 'ocr', 'none') NULL,
      process_status ENUM('pending', 'processing', 'ready', 'failed') NOT NULL DEFAULT 'pending',
      process_error VARCHAR(500) NULL,
      uploaded_by INT UNSIGNED NULL,
      ${TIMESTAMPS},
      UNIQUE KEY uk_cv_public (public_id),
      UNIQUE KEY uk_cv_label (catalog_id, version_label),
      KEY ix_cv_sha (sha256),
      CONSTRAINT fk_cv_catalog FOREIGN KEY (catalog_id) REFERENCES catalogs (id),
      CONSTRAINT fk_cv_user FOREIGN KEY (uploaded_by) REFERENCES users (id) ON DELETE SET NULL
    ) ${TABLE}`,
    `ALTER TABLE catalogs ADD CONSTRAINT fk_catalogs_version
      FOREIGN KEY (current_version_id) REFERENCES catalog_versions (id)`,
    `CREATE TABLE catalog_variants (
      catalog_id INT UNSIGNED NOT NULL,
      variant_id INT UNSIGNED NOT NULL,
      ${TIMESTAMPS},
      PRIMARY KEY (catalog_id, variant_id),
      KEY ix_cva_variant (variant_id),
      CONSTRAINT fk_cva_catalog FOREIGN KEY (catalog_id) REFERENCES catalogs (id) ON DELETE CASCADE,
      CONSTRAINT fk_cva_variant FOREIGN KEY (variant_id) REFERENCES motorcycle_variants (id)
    ) ${TABLE}`,
    'SET SESSION innodb_ft_enable_stopword = OFF',
    `CREATE TABLE catalog_pages (
      ${BIG_ID},
      version_id INT UNSIGNED NOT NULL,
      page_number INT UNSIGNED NOT NULL,
      width SMALLINT UNSIGNED NULL,
      height SMALLINT UNSIGNED NULL,
      text_content MEDIUMTEXT NULL,
      ${TIMESTAMPS},
      UNIQUE KEY uk_cp_page (version_id, page_number),
      FULLTEXT KEY ft_cp_text (text_content) WITH PARSER ngram,
      CONSTRAINT fk_cp_version FOREIGN KEY (version_id) REFERENCES catalog_versions (id) ON DELETE CASCADE
    ) ${TABLE}`,
  ],
};
