import {
  WorkspaceProject,
  WorkspaceItem,
  WorkspaceItemHistory,
} from '../../types/workspace';

export interface ProjectRow {
  id: string;
  title: string;
  description: string;
  category: string;
  is_pinned: number;
  is_archived: number;
  created_at: number;
  updated_at: number;
}

export interface ItemRow {
  id: string;
  project_id: string;
  item_type: 'calculation' | 'note' | 'summary';
  calculator_id: string | null;
  title: string;
  inputs_json: string | null;
  results_json: string | null;
  notes: string | null;
  order_index: number;
  created_at: number;
  updated_at: number;
}

export interface HistoryRow {
  id: string;
  item_id: string;
  inputs_json: string | null;
  results_json: string | null;
  notes_snapshot: string | null;
  created_at: number;
}

export const mapProjectRow = (row: ProjectRow): WorkspaceProject => ({
  id: row.id,
  title: row.title,
  description: row.description || '',
  category: row.category || 'general',
  isPinned: row.is_pinned === 1,
  isArchived: row.is_archived === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const mapItemRow = (row: ItemRow): WorkspaceItem => {
  let inputs: Record<string, any> | undefined;
  let results: any | undefined;

  if (row.inputs_json) {
    try {
      inputs = JSON.parse(row.inputs_json);
    } catch {
      inputs = undefined;
    }
  }

  if (row.results_json) {
    try {
      results = JSON.parse(row.results_json);
    } catch {
      results = undefined;
    }
  }

  return {
    id: row.id,
    projectId: row.project_id,
    itemType: row.item_type,
    calculatorId: row.calculator_id || undefined,
    title: row.title,
    inputs,
    results,
    notes: row.notes || '',
    orderIndex: row.order_index,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

export const mapHistoryRow = (row: HistoryRow): WorkspaceItemHistory => {
  let inputs: Record<string, any> | undefined;
  let results: any | undefined;

  if (row.inputs_json) {
    try {
      inputs = JSON.parse(row.inputs_json);
    } catch {
      inputs = undefined;
    }
  }

  if (row.results_json) {
    try {
      results = JSON.parse(row.results_json);
    } catch {
      results = undefined;
    }
  }

  return {
    id: row.id,
    itemId: row.item_id,
    inputs,
    results,
    notesSnapshot: row.notes_snapshot || '',
    createdAt: row.created_at,
  };
};
