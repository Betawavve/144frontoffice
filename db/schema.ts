import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const cloudSaves = sqliteTable(
  'cloud_saves',
  {
    saveId: text('save_id').primaryKey(),
    tokenHash: text('token_hash').notNull(),
    objectKey: text('object_key').notNull(),
    gameVersion: text('game_version').notNull(),
    schemaVersion: integer('schema_version').notNull(),
    revision: integer('revision').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_cloud_saves_updated_at').on(table.updatedAt)],
);
