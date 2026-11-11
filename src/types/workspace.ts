import { CalculationResult } from './calculator';

export type WorkspaceItemType = 'calculation' | 'note' | 'summary';

export interface WorkspaceProject {
  id: string;
  title: string;
  description: string;
  category: string;
  isPinned: boolean;
  isArchived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceItem {
  id: string;
  projectId: string;
  itemType: WorkspaceItemType;
  calculatorId?: string;
  title: string;
  inputs?: Record<string, any>;
  results?: CalculationResult;
  notes?: string;
  orderIndex: number;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceItemHistory {
  id: string;
  itemId: string;
  inputs?: Record<string, any>;
  results?: CalculationResult;
  notesSnapshot?: string;
  createdAt: number;
}

export interface CreateProjectInput {
  title: string;
  description?: string;
  category?: string;
}

export interface UpdateProjectInput {
  title?: string;
  description?: string;
  category?: string;
  isPinned?: boolean;
  isArchived?: boolean;
}

export interface CreateWorkspaceItemInput {
  projectId: string;
  itemType: WorkspaceItemType;
  calculatorId?: string;
  title: string;
  inputs?: Record<string, any>;
  results?: CalculationResult;
  notes?: string;
  orderIndex?: number;
}

export interface UpdateWorkspaceItemInput {
  title?: string;
  inputs?: Record<string, any>;
  results?: CalculationResult;
  notes?: string;
  orderIndex?: number;
}

export interface WorkspaceProjectWithItems extends WorkspaceProject {
  items: WorkspaceItem[];
}
