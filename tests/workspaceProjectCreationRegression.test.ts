import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations, setDatabaseInstance, closeDatabase } from '../src/services/workspace/database';
import { WorkspaceRepository } from '../src/services/workspace/workspaceRepository';

/**
 * Creates an Expo SQLite-compatible async adapter over Node.js native DatabaseSync.
 * Enables running end-to-end migrations, queries, and repositories on a real SQLite engine.
 */
function createExpoSqliteAdapter(syncDb: DatabaseSync) {
  return {
    execAsync: async (sql: string) => {
      syncDb.exec(sql);
    },
    getFirstAsync: async <T>(sql: string, ...params: any[]): Promise<T | null> => {
      const stmt = syncDb.prepare(sql);
      const row = stmt.get(...params);
      return (row as T) ?? null;
    },
    getAllAsync: async <T>(sql: string, ...params: any[]): Promise<T[]> => {
      const stmt = syncDb.prepare(sql);
      const rows = stmt.all(...params);
      return rows as T[];
    },
    runAsync: async (sql: string, ...params: any[]) => {
      const stmt = syncDb.prepare(sql);
      const res = stmt.run(...params);
      return { lastInsertRowId: Number(res.lastInsertRowid), changes: Number(res.changes) };
    },
    withTransactionAsync: async <T>(cb: () => Promise<T>): Promise<T> => {
      syncDb.exec('BEGIN TRANSACTION;');
      try {
        const result = await cb();
        syncDb.exec('COMMIT;');
        return result;
      } catch (err) {
        syncDb.exec('ROLLBACK;');
        throw err;
      }
    },
    closeSync: () => {
      syncDb.close();
    },
  };
}

test('REGRESSION TEST 1: Create project with normal English name', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  const project = await WorkspaceRepository.createProject({
    title: 'Personal Budget 2026',
    description: 'Annual expense and savings breakdown',
    category: 'finance',
  });

  assert.ok(project.id);
  assert.equal(project.title, 'Personal Budget 2026');
  assert.equal(project.description, 'Annual expense and savings breakdown');
  assert.equal(project.category, 'finance');
  assert.equal(project.isPinned, false);
  assert.equal(project.isArchived, false);
  assert.ok(project.createdAt > 0);
  assert.ok(project.updatedAt > 0);

  // Verify persistence in SQLite
  const row = syncDb.prepare('SELECT * FROM workspace_projects WHERE id = ?').get(project.id) as any;
  assert.ok(row);
  assert.equal(row.title, 'Personal Budget 2026');
  await closeDatabase();
});

test('REGRESSION TEST 2: Create project with Gujarati name', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  const gujaratiTitle = 'ઘર ખર્ચ અને રોકાણ હિસાબ';
  const gujaratiDesc = '૨૦૨૬ ના વાર્ષિક ખર્ચાઓ અને બચત';

  const project = await WorkspaceRepository.createProject({
    title: gujaratiTitle,
    description: gujaratiDesc,
    category: 'business',
  });

  assert.equal(project.title, gujaratiTitle);
  assert.equal(project.description, gujaratiDesc);

  const row = syncDb.prepare('SELECT * FROM workspace_projects WHERE id = ?').get(project.id) as any;
  assert.ok(row);
  assert.equal(row.title, gujaratiTitle);
  assert.equal(row.description, gujaratiDesc);
  await closeDatabase();
});

test('REGRESSION TEST 3: Create project with Hindi name', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  const hindiTitle = 'दुकान का मासिक हिसाब और उधारी';
  const hindiDesc = 'किराना और थोक बिक्री का रिकॉर्ड';

  const project = await WorkspaceRepository.createProject({
    title: hindiTitle,
    description: hindiDesc,
    category: 'business',
  });

  assert.equal(project.title, hindiTitle);
  assert.equal(project.description, hindiDesc);

  const row = syncDb.prepare('SELECT * FROM workspace_projects WHERE id = ?').get(project.id) as any;
  assert.ok(row);
  assert.equal(row.title, hindiTitle);
  assert.equal(row.description, hindiDesc);
  await closeDatabase();
});

test('REGRESSION TEST 4: Create project with emoji name: Sales Purchase 💰💸', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  const emojiTitle = 'Sales Purchase 💰💸';

  const project = await WorkspaceRepository.createProject({
    title: emojiTitle,
    description: '',
    category: 'GENERAL',
  });

  assert.ok(project.id);
  assert.equal(project.title, emojiTitle);
  assert.equal(project.description, '');
  assert.equal(project.category, 'general');

  const row = syncDb.prepare('SELECT * FROM workspace_projects WHERE id = ?').get(project.id) as any;
  assert.ok(row);
  assert.equal(row.title, emojiTitle);
  assert.equal(row.category, 'general');
  await closeDatabase();
});

test('REGRESSION TEST 5: Create project with empty description', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  // Test empty string, null, and undefined descriptions
  const proj1 = await WorkspaceRepository.createProject({
    title: 'Project With Empty String',
    description: '',
  });
  assert.equal(proj1.description, '');

  const proj2 = await WorkspaceRepository.createProject({
    title: 'Project With Whitespace Description',
    description: '   ',
  });
  assert.equal(proj2.description, '');

  const proj3 = await WorkspaceRepository.createProject({
    title: 'Project Without Description Field',
  });
  assert.equal(proj3.description, '');

  const allProjects = await WorkspaceRepository.getProjects();
  assert.equal(allProjects.length, 3);
  await closeDatabase();
});

test('REGRESSION TEST 6: Create project for every supported category', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  const categories = ['finance', 'business', 'trip', 'general', 'GENERAL', 'Business', 'TRIP'];
  for (const cat of categories) {
    const proj = await WorkspaceRepository.createProject({
      title: `Project for ${cat}`,
      category: cat,
    });
    assert.equal(proj.category, cat.trim().toLowerCase());
  }

  const saved = await WorkspaceRepository.getProjects();
  assert.equal(saved.length, categories.length);
  await closeDatabase();
});

test('REGRESSION TEST 7: Create multiple projects and query them in order', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  for (let i = 1; i <= 5; i++) {
    await WorkspaceRepository.createProject({
      title: `Project #${i}`,
      category: 'general',
    });
  }

  const projects = await WorkspaceRepository.getProjects();
  assert.equal(projects.length, 5);

  // Pin project #3
  const p3 = projects.find((p) => p.title === 'Project #3')!;
  await WorkspaceRepository.updateProject(p3.id, { isPinned: true });
  const updatedProjects = await WorkspaceRepository.getProjects();
  assert.equal(updatedProjects[0].isPinned, true);
  assert.equal(updatedProjects[0].title, 'Project #3');
  await closeDatabase();
});

import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

test('REGRESSION TEST 8: Verify projects persist after database close and reopen', async () => {
  const tempDbPath = path.join(os.tmpdir(), `test_workspace_persist_${Date.now()}.db`);
  try {
    // 1. Open database connection, run migrations, and create a project
    const syncDb1 = new DatabaseSync(tempDbPath);
    syncDb1.exec('PRAGMA foreign_keys = ON;');
    const adapter1 = createExpoSqliteAdapter(syncDb1);
    await runMigrations(adapter1 as any);
    setDatabaseInstance(adapter1 as any);

    const created = await WorkspaceRepository.createProject({
      title: 'Persistent Solar Project',
      description: '10kW On-grid inverter',
      category: 'business',
    });
    assert.ok(created.id);

    // 2. Close database connection completely
    await closeDatabase();

    // 3. Re-open database connection from disk file
    const syncDb2 = new DatabaseSync(tempDbPath);
    syncDb2.exec('PRAGMA foreign_keys = ON;');
    const adapter2 = createExpoSqliteAdapter(syncDb2);
    setDatabaseInstance(adapter2 as any);

    // 4. Verify project persists intact with all attributes
    const fetched = await WorkspaceRepository.getProjectById(created.id);
    assert.ok(fetched);
    assert.equal(fetched.title, 'Persistent Solar Project');
    assert.equal(fetched.description, '10kW On-grid inverter');
    assert.equal(fetched.category, 'business');

    await closeDatabase();
  } finally {
    try {
      if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
      const walPath = `${tempDbPath}-wal`;
      if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
      const shmPath = `${tempDbPath}-shm`;
      if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);
    } catch {
      // ignore temp cleanup
    }
  }
});

test('REGRESSION TEST 9: Verify existing v1 Workspace data remains intact after migrations', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);

  // 1. Setup exact v1 schema and legacy records
  syncDb.exec(`
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY NOT NULL, applied_at INTEGER NOT NULL);
    CREATE TABLE workspace_projects (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      category TEXT DEFAULT 'general',
      is_pinned INTEGER DEFAULT 0,
      is_archived INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE workspace_items (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL,
      item_type TEXT NOT NULL,
      calculator_id TEXT,
      title TEXT NOT NULL,
      inputs_json TEXT,
      results_json TEXT,
      notes TEXT DEFAULT '',
      order_index INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    INSERT INTO schema_migrations (version, applied_at) VALUES (1, 1700000000000);
    INSERT INTO workspace_projects (id, title, description, category, created_at, updated_at)
    VALUES ('p_v1_legacy', 'V1 Legacy Agriculture Project', 'Drip irrigation calculation', 'general', 1700000000000, 1700000000000);

    INSERT INTO workspace_items (id, project_id, item_type, title, inputs_json, results_json, created_at, updated_at)
    VALUES ('item_v1_1', 'p_v1_legacy', 'calculation', 'Pump Motor KW', '{"hp":7.5}', '{"kw":5.59}', 1700000000000, 1700000000000);
  `);

  // 2. Run full migrations v1 -> v5
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  // 3. Verify legacy project and items are 100% intact
  const legacyProj = await WorkspaceRepository.getProjectById('p_v1_legacy');
  assert.ok(legacyProj);
  assert.equal(legacyProj.title, 'V1 Legacy Agriculture Project');
  assert.equal(legacyProj.description, 'Drip irrigation calculation');
  assert.equal(legacyProj.category, 'general');

  const legacyItems = await WorkspaceRepository.getItemsByProject('p_v1_legacy');
  assert.equal(legacyItems.length, 1);
  assert.equal(legacyItems[0].title, 'Pump Motor KW');
  assert.deepEqual(legacyItems[0].inputs, { hp: 7.5 });

  // 4. Create new project with exact bug reproduction inputs in upgraded database
  const newProj = await WorkspaceRepository.createProject({
    title: 'Sales Purchase 💰💸',
    description: '',
    category: 'GENERAL',
  });
  assert.ok(newProj.id);
  assert.equal(newProj.title, 'Sales Purchase 💰💸');

  // Both legacy and new project coexist safely
  const all = await WorkspaceRepository.getProjects();
  assert.equal(all.length, 2);
  await closeDatabase();
});

test('REGRESSION TEST 10: Verify failed creation does not leave partial records', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  const initialProjects = await WorkspaceRepository.getProjects();
  assert.equal(initialProjects.length, 0);

  // Attempt creation with empty title
  await assert.rejects(
    async () => {
      await WorkspaceRepository.createProject({
        title: '   ',
        description: 'Should fail',
        category: 'general',
      });
    },
    {
      name: 'Error',
      message: 'Project title cannot be empty',
    }
  );

  // Verify zero records were inserted
  const afterFailedProjects = await WorkspaceRepository.getProjects();
  assert.equal(afterFailedProjects.length, 0);
  await closeDatabase();
});

test('REGRESSION TEST 11: Concurrent database initialization does not race or crash', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);

  // Simulate multiple components / services racing to run migrations
  const concurrentRuns = Array.from({ length: 10 }, () => runMigrations(adapter as any));
  const results = await Promise.allSettled(concurrentRuns);

  // Every single call must succeed without transaction collisions
  for (const res of results) {
    assert.equal(res.status, 'fulfilled');
  }

  setDatabaseInstance(adapter as any);
  const proj = await WorkspaceRepository.createProject({
    title: 'Sales Purchase 💰💸',
    category: 'GENERAL',
  });
  assert.equal(proj.title, 'Sales Purchase 💰💸');
  await closeDatabase();
});
