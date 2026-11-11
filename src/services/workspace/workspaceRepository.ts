import { getDatabase } from './database';
import {
  WorkspaceProject,
  WorkspaceItem,
  WorkspaceItemHistory,
  CreateProjectInput,
  UpdateProjectInput,
  CreateWorkspaceItemInput,
  UpdateWorkspaceItemInput,
} from '../../types/workspace';
import {
  ProjectRow,
  ItemRow,
  HistoryRow,
  mapProjectRow,
  mapItemRow,
  mapHistoryRow,
} from './workspaceMappers';

export {
  ProjectRow,
  ItemRow,
  HistoryRow,
  mapProjectRow,
  mapItemRow,
  mapHistoryRow,
};

const generateId = (): string => {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
};

export class WorkspaceRepository {
  // Projects
  static async getProjects(includeArchived = false): Promise<WorkspaceProject[]> {
    const db = await getDatabase();
    const query = includeArchived
      ? 'SELECT * FROM workspace_projects ORDER BY is_pinned DESC, updated_at DESC;'
      : 'SELECT * FROM workspace_projects WHERE is_archived = 0 ORDER BY is_pinned DESC, updated_at DESC;';
    const rows = await db.getAllAsync<ProjectRow>(query);
    return rows.map(mapProjectRow);
  }

  static async getProjectById(id: string): Promise<WorkspaceProject | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<ProjectRow>(
      'SELECT * FROM workspace_projects WHERE id = ?;',
      id
    );
    return row ? mapProjectRow(row) : null;
  }

  static async createProject(input: CreateProjectInput): Promise<WorkspaceProject> {
    const db = await getDatabase();
    const now = Date.now();
    const id = generateId();
    const title = input.title ? input.title.trim() : '';
    if (!title) {
      throw new Error('Project title cannot be empty');
    }
    const description = input.description?.trim() || '';
    const category = (input.category?.trim().toLowerCase()) || 'general';

    await db.runAsync(
      `INSERT INTO workspace_projects (id, title, description, category, is_pinned, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, 0, ?, ?);`,
      id,
      title,
      description,
      category,
      now,
      now
    );

    return {
      id,
      title,
      description,
      category,
      isPinned: false,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
  }

  static async updateProject(id: string, input: UpdateProjectInput): Promise<WorkspaceProject | null> {
    const db = await getDatabase();
    const existing = await this.getProjectById(id);
    if (!existing) return null;

    const newTitle = input.title !== undefined ? input.title.trim() : existing.title;
    if (input.title !== undefined && !newTitle) {
      throw new Error('Project title cannot be empty');
    }

    const updated: WorkspaceProject = {
      ...existing,
      title: newTitle,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      category: input.category !== undefined ? (input.category.trim().toLowerCase() || 'general') : existing.category,
      isPinned: input.isPinned !== undefined ? input.isPinned : existing.isPinned,
      isArchived: input.isArchived !== undefined ? input.isArchived : existing.isArchived,
      updatedAt: Date.now(),
    };

    await db.runAsync(
      `UPDATE workspace_projects
       SET title = ?, description = ?, category = ?, is_pinned = ?, is_archived = ?, updated_at = ?
       WHERE id = ?;`,
      updated.title,
      updated.description,
      updated.category,
      updated.isPinned ? 1 : 0,
      updated.isArchived ? 1 : 0,
      updated.updatedAt,
      id
    );

    return updated;
  }

  static async deleteProject(id: string): Promise<boolean> {
    const db = await getDatabase();
    const result = await db.runAsync('DELETE FROM workspace_projects WHERE id = ?;', id);
    return result.changes > 0;
  }

  // Items
  static async getItemsByProject(projectId: string): Promise<WorkspaceItem[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<ItemRow>(
      'SELECT * FROM workspace_items WHERE project_id = ? ORDER BY order_index ASC, created_at ASC;',
      projectId
    );
    return rows.map(mapItemRow);
  }

  static async getItemById(id: string): Promise<WorkspaceItem | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<ItemRow>(
      'SELECT * FROM workspace_items WHERE id = ?;',
      id
    );
    return row ? mapItemRow(row) : null;
  }

  static async createItem(input: CreateWorkspaceItemInput): Promise<WorkspaceItem> {
    const db = await getDatabase();
    const now = Date.now();
    const id = generateId();

    // Determine next order_index if not provided
    let orderIndex = input.orderIndex;
    if (orderIndex === undefined) {
      const maxOrderRow = await db.getFirstAsync<{ maxOrder: number | null }>(
        'SELECT MAX(order_index) as maxOrder FROM workspace_items WHERE project_id = ?;',
        input.projectId
      );
      orderIndex = (maxOrderRow?.maxOrder ?? -1) + 1;
    }

    const inputsJson = input.inputs ? JSON.stringify(input.inputs) : null;
    const resultsJson = input.results ? JSON.stringify(input.results) : null;
    const notes = input.notes || '';

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO workspace_items (id, project_id, item_type, calculator_id, title, inputs_json, results_json, notes, order_index, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        id,
        input.projectId,
        input.itemType,
        input.calculatorId || null,
        input.title.trim(),
        inputsJson,
        resultsJson,
        notes,
        orderIndex,
        now,
        now
      );

      // Create initial history snapshot for calculations
      if (input.itemType === 'calculation') {
        const historyId = generateId();
        await db.runAsync(
          `INSERT INTO workspace_item_history (id, item_id, inputs_json, results_json, notes_snapshot, created_at)
           VALUES (?, ?, ?, ?, ?, ?);`,
          historyId,
          id,
          inputsJson,
          resultsJson,
          notes,
          now
        );
      }

      // Touch parent project's updated_at
      await db.runAsync(
        'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
        now,
        input.projectId
      );
    });

    return {
      id,
      projectId: input.projectId,
      itemType: input.itemType,
      calculatorId: input.calculatorId,
      title: input.title.trim(),
      inputs: input.inputs,
      results: input.results,
      notes,
      orderIndex,
      createdAt: now,
      updatedAt: now,
    };
  }

  static async updateItem(
    id: string,
    input: UpdateWorkspaceItemInput,
    createSnapshot = true
  ): Promise<WorkspaceItem | null> {
    const db = await getDatabase();
    const existing = await this.getItemById(id);
    if (!existing) return null;

    const now = Date.now();
    const updated: WorkspaceItem = {
      ...existing,
      title: input.title !== undefined ? input.title.trim() : existing.title,
      inputs: input.inputs !== undefined ? input.inputs : existing.inputs,
      results: input.results !== undefined ? input.results : existing.results,
      notes: input.notes !== undefined ? input.notes : existing.notes,
      orderIndex: input.orderIndex !== undefined ? input.orderIndex : existing.orderIndex,
      updatedAt: now,
    };

    const inputsJson = updated.inputs ? JSON.stringify(updated.inputs) : null;
    const resultsJson = updated.results ? JSON.stringify(updated.results) : null;
    const notes = updated.notes || '';

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE workspace_items
         SET title = ?, inputs_json = ?, results_json = ?, notes = ?, order_index = ?, updated_at = ?
         WHERE id = ?;`,
        updated.title,
        inputsJson,
        resultsJson,
        notes,
        updated.orderIndex,
        now,
        id
      );

      if (createSnapshot && updated.itemType === 'calculation') {
        const historyId = generateId();
        await db.runAsync(
          `INSERT INTO workspace_item_history (id, item_id, inputs_json, results_json, notes_snapshot, created_at)
           VALUES (?, ?, ?, ?, ?, ?);`,
          historyId,
          id,
          inputsJson,
          resultsJson,
          notes,
          now
        );
      }

      await db.runAsync(
        'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
        now,
        existing.projectId
      );
    });

    return updated;
  }

  static async deleteItem(id: string): Promise<boolean> {
    const db = await getDatabase();
    const existing = await this.getItemById(id);
    if (!existing) return false;

    const result = await db.runAsync('DELETE FROM workspace_items WHERE id = ?;', id);
    if (result.changes > 0) {
      await db.runAsync(
        'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
        Date.now(),
        existing.projectId
      );
      return true;
    }
    return false;
  }

  static async reorderItems(projectId: string, itemIds: string[]): Promise<void> {
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      for (let i = 0; i < itemIds.length; i++) {
        await db.runAsync(
          'UPDATE workspace_items SET order_index = ? WHERE id = ? AND project_id = ?;',
          i,
          itemIds[i],
          projectId
        );
      }
      await db.runAsync(
        'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
        Date.now(),
        projectId
      );
    });
  }

  // History Snapshots
  static async getItemHistory(itemId: string): Promise<WorkspaceItemHistory[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<HistoryRow>(
      'SELECT * FROM workspace_item_history WHERE item_id = ? ORDER BY created_at DESC LIMIT 50;',
      itemId
    );
    return rows.map(mapHistoryRow);
  }

  static async restoreSnapshot(itemId: string, historyId: string): Promise<WorkspaceItem | null> {
    const db = await getDatabase();
    const historyRow = await db.getFirstAsync<HistoryRow>(
      'SELECT * FROM workspace_item_history WHERE id = ? AND item_id = ?;',
      historyId,
      itemId
    );
    if (!historyRow) return null;

    const history = mapHistoryRow(historyRow);
    return this.updateItem(
      itemId,
      {
        inputs: history.inputs,
        results: history.results,
        notes: history.notesSnapshot,
      },
      true // creates a new snapshot recording the restore
    );
  }
}
