import { BIG_ID, CREATED, ID, TABLE, TIMESTAMPS } from './columns.ts';

export const accessControl = {
  name: '001-access-control',
  up: [
    `CREATE TABLE roles (
      ${ID},
      code VARCHAR(40) NOT NULL,
      name VARCHAR(80) NOT NULL,
      is_system BOOLEAN NOT NULL DEFAULT FALSE,
      ${TIMESTAMPS},
      UNIQUE KEY uk_roles_code (code)
    ) ${TABLE}`,
    `CREATE TABLE permissions (
      ${ID},
      code VARCHAR(60) NOT NULL,
      description VARCHAR(190) NOT NULL,
      ${TIMESTAMPS},
      UNIQUE KEY uk_permissions_code (code)
    ) ${TABLE}`,
    `CREATE TABLE role_permissions (
      role_id INT UNSIGNED NOT NULL,
      permission_id INT UNSIGNED NOT NULL,
      ${CREATED},
      PRIMARY KEY (role_id, permission_id),
      KEY ix_role_permissions_permission (permission_id),
      CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE,
      CONSTRAINT fk_rp_permission FOREIGN KEY (permission_id) REFERENCES permissions (id) ON DELETE CASCADE
    ) ${TABLE}`,
    `CREATE TABLE users (
      ${ID},
      role_id INT UNSIGNED NOT NULL,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(190) COLLATE utf8mb4_0900_as_ci NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
      last_login_at DATETIME(3) NULL,
      ${TIMESTAMPS},
      UNIQUE KEY uk_users_email (email),
      KEY ix_users_role (role_id, is_active),
      CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles (id)
    ) ${TABLE}`,
    // id = SHA-256 dari token cookie; token asli tidak pernah disimpan.
    `CREATE TABLE sessions (
      id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      last_seen_at DATETIME(3) NOT NULL,
      expires_at DATETIME(3) NOT NULL,
      ${TIMESTAMPS},
      KEY ix_sessions_user (user_id),
      KEY ix_sessions_expires (expires_at),
      CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ${TABLE}`,
    `CREATE TABLE activity_logs (
      ${BIG_ID},
      user_id INT UNSIGNED NULL,
      action VARCHAR(80) NOT NULL,
      entity_type VARCHAR(60) NULL,
      entity_id BIGINT UNSIGNED NULL,
      before_json JSON NULL,
      after_json JSON NULL,
      ip VARCHAR(45) NULL,
      ${CREATED},
      KEY ix_activity_entity (entity_type, entity_id),
      KEY ix_activity_user (user_id, created_at),
      KEY ix_activity_created (created_at),
      CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
    ) ${TABLE}`,
  ],
};
