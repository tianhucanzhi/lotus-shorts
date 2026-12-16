/**
 * 数据库层：SQLite 连接 + 建表迁移 + 预编译语句集中管理。
 * 三张表：projects/graphs（画布数据）、settings（Key/baseUrl/网关地址）、runs（运行队列）。
 */
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

function tableColumns(db, table) {
  return db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name)
}

function ensureColumn(db, table, column, ddlType) {
  const cols = tableColumns(db, table)
  if (cols.includes(column)) return
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddlType}`)
}

export function openDatabase({ dataDir }) {
  mkdirSync(dataDir, { recursive: true })
  const db = new DatabaseSync(path.join(dataDir, 'canvas.db'))

  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      createdAt TEXT,
      updatedAt TEXT
    );
    CREATE TABLE IF NOT EXISTS graphs (
      projectId TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updatedAt TEXT
    );
    CREATE TABLE IF NOT EXISTS settings (
      name TEXT PRIMARY KEY,
      value TEXT
    );
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      projectId TEXT,
      nodeId TEXT,
      model TEXT,
      endpointPath TEXT,
      formData TEXT,
      status TEXT,
      taskLink TEXT,
      result TEXT,
      parsedResults TEXT,
      error TEXT,
      createdAt TEXT,
      updatedAt TEXT,
      finishedAt TEXT
    );
  `)

  // SaaS 多租户：项目归属 + 示例 meta（is_sample / sample_key / pack_version）
  ensureColumn(db, 'projects', 'ownerUserId', 'TEXT')
  ensureColumn(db, 'projects', 'meta', 'TEXT')
  // runs：归属用户 + 提交时携带的网关 Key（避免全局 settings 串号）
  ensureColumn(db, 'runs', 'ownerUserId', 'TEXT')
  ensureColumn(db, 'runs', 'apiKey', 'TEXT')

  const statements = {
    // ── 画布项目 ──
    listProjects: db.prepare('SELECT id, name, createdAt, updatedAt, ownerUserId, meta FROM projects ORDER BY updatedAt DESC'),
    listProjectsByOwner: db.prepare('SELECT id, name, createdAt, updatedAt, ownerUserId, meta FROM projects WHERE ownerUserId = ? ORDER BY updatedAt DESC'),
    getProject: db.prepare('SELECT id, name, createdAt, updatedAt, ownerUserId, meta FROM projects WHERE id = ?'),
    putProject: db.prepare(`INSERT INTO projects (id, name, createdAt, updatedAt, ownerUserId, meta) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        createdAt = excluded.createdAt,
        updatedAt = excluded.updatedAt,
        ownerUserId = COALESCE(excluded.ownerUserId, projects.ownerUserId),
        meta = COALESCE(excluded.meta, projects.meta)`),
    patchProject: db.prepare(`UPDATE projects SET
      name = COALESCE(?, name),
      updatedAt = COALESCE(?, updatedAt),
      meta = COALESCE(?, meta)
      WHERE id = ?`),
    claimUnownedProjects: db.prepare(`UPDATE projects SET ownerUserId = ? WHERE ownerUserId IS NULL OR ownerUserId = ''`),
    deleteProject: db.prepare('DELETE FROM projects WHERE id = ?'),
    // ── 画布图快照 ──
    getGraph: db.prepare('SELECT data FROM graphs WHERE projectId = ?'),
    putGraph: db.prepare(`INSERT INTO graphs (projectId, data, updatedAt) VALUES (?, ?, ?)
      ON CONFLICT(projectId) DO UPDATE SET data = excluded.data, updatedAt = excluded.updatedAt`),
    deleteGraph: db.prepare('DELETE FROM graphs WHERE projectId = ?'),
    graphNodeCounts: db.prepare('SELECT projectId, data FROM graphs'),
    // ── 设置（SaaS 下 name = u:{userId}:{key}）──
    listSettings: db.prepare('SELECT name, value FROM settings'),
    listSettingsByPrefix: db.prepare('SELECT name, value FROM settings WHERE name LIKE ?'),
    getSetting: db.prepare('SELECT value FROM settings WHERE name = ?'),
    putSetting: db.prepare(`INSERT INTO settings (name, value) VALUES (?, ?)
      ON CONFLICT(name) DO UPDATE SET value = excluded.value`),
    deleteSetting: db.prepare('DELETE FROM settings WHERE name = ?'),
  }

  const transaction = (fn) => {
    db.prepare('BEGIN').run()
    try {
      const result = fn()
      db.prepare('COMMIT').run()
      return result
    } catch (error) {
      db.prepare('ROLLBACK').run()
      throw error
    }
  }

  return { db, statements, transaction }
}
