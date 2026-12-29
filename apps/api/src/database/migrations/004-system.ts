import { BIG_ID, CREATED, TABLE, TIMESTAMPS } from './columns.ts';

export const system = {
  name: '004-system',
  up: [
    `CREATE TABLE system_settings (
      \`key\` VARCHAR(80) NOT NULL PRIMARY KEY,
      value_json JSON NOT NULL,
      is_public BOOLEAN NOT NULL DEFAULT FALSE,
      updated_by INT UNSIGNED NULL,
      ${TIMESTAMPS},
      CONSTRAINT fk_ss_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
    ) ${TABLE}`,
    `CREATE TABLE user_favorites (
      ${BIG_ID},
      user_id INT UNSIGNED NOT NULL,
      catalog_id INT UNSIGNED NOT NULL,
      ${TIMESTAMPS},
      UNIQUE KEY uk_uf (user_id, catalog_id),
      KEY ix_uf_catalog (catalog_id),
      CONSTRAINT fk_uf_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
      CONSTRAINT fk_uf_catalog FOREIGN KEY (catalog_id) REFERENCES catalogs (id) ON DELETE CASCADE
    ) ${TABLE}`,
    `CREATE TABLE search_logs (
      ${BIG_ID},
      query_norm VARCHAR(100) NOT NULL,
      result_count INT UNSIGNED NOT NULL,
      source VARCHAR(20) NOT NULL,
      ${CREATED},
      KEY ix_sl_created (created_at),
      KEY ix_sl_query (query_norm)
    ) ${TABLE}`,
    `CREATE TABLE jobs (
      ${BIG_ID},
      type VARCHAR(60) NOT NULL,
      payload_json JSON NOT NULL,
      status ENUM('queued', 'running', 'done', 'failed') NOT NULL DEFAULT 'queued',
      attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
      run_after DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      locked_at DATETIME(3) NULL,
      last_error VARCHAR(1000) NULL,
      ${TIMESTAMPS},
      KEY ix_jobs_queue (status, run_after)
    ) ${TABLE}`,
    `CREATE TABLE analytics_daily (
      ${BIG_ID},
      day DATE NOT NULL,
      metric VARCHAR(40) NOT NULL,
      catalog_id INT UNSIGNED NULL,
      total INT UNSIGNED NOT NULL DEFAULT 0,
      ${TIMESTAMPS},
      UNIQUE KEY uk_ad (day, metric, (COALESCE(catalog_id, 0))),
      KEY ix_ad_catalog (catalog_id, day),
      CONSTRAINT fk_ad_catalog FOREIGN KEY (catalog_id) REFERENCES catalogs (id) ON DELETE CASCADE
    ) ${TABLE}`,
    `CREATE TABLE push_subscriptions (
      ${BIG_ID},
      endpoint_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      endpoint VARCHAR(1000) NOT NULL,
      p256dh VARCHAR(255) NOT NULL,
      auth VARCHAR(100) NOT NULL,
      ${TIMESTAMPS},
      UNIQUE KEY uk_ps_endpoint (endpoint_hash)
    ) ${TABLE}`,
  ],
};
