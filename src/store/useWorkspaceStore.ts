import { create } from 'zustand';
import {
  WorkspaceProject,
  WorkspaceItem,
  CreateProjectInput,
  UpdateProjectInput,
  CreateWorkspaceItemInput,
  UpdateWorkspaceItemInput,
} from '../types/workspace';
import { WorkspaceRepository } from '../services/workspace/workspaceRepository';

interface WorkspaceState {
  projects: WorkspaceProject[];
  currentProject: WorkspaceProject | null;
  currentItems: WorkspaceItem[];
  isLoading: boolean;
  error: string | null;

  // Actions
  loadProjects: (includeArchived?: boolean) => Promise<void>;
  selectProject: (id: string) => Promise<void>;
  clearCurrentProject: () => void;
  createProject: (input: CreateProjectInput) => Promise<WorkspaceProject>;
  updateProject: (id: string, input: UpdateProjectInput) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;

  addItem: (input: CreateWorkspaceItemInput) => Promise<WorkspaceItem>;
  updateItem: (id: string, input: UpdateWorkspaceItemInput) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  reorderItems: (itemIds: string[]) => Promise<void>;
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  projects: [],
  currentProject: null,
  currentItems: [],
  isLoading: false,
  error: null,

  loadProjects: async (includeArchived = false) => {
    set({ isLoading: true, error: null });
    try {
      const projects = await WorkspaceRepository.getProjects(includeArchived);
      set({ projects, isLoading: false });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to load projects', isLoading: false });
    }
  },

  selectProject: async (id: string) => {
    set({ isLoading: true, error: null });
    try {
      const project = await WorkspaceRepository.getProjectById(id);
      if (project) {
        const items = await WorkspaceRepository.getItemsByProject(id);
        set({ currentProject: project, currentItems: items, isLoading: false });
      } else {
        set({ currentProject: null, currentItems: [], isLoading: false });
      }
    } catch (err: any) {
      set({ error: err?.message || 'Failed to select project', isLoading: false });
    }
  },

  clearCurrentProject: () => {
    set({ currentProject: null, currentItems: [] });
  },

  createProject: async (input: CreateProjectInput) => {
    set({ isLoading: true, error: null });
    try {
      const newProject = await WorkspaceRepository.createProject(input);
      set((state) => ({
        projects: [newProject, ...state.projects],
        isLoading: false,
      }));
      return newProject;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to create project', isLoading: false });
      throw err;
    }
  },

  updateProject: async (id: string, input: UpdateProjectInput) => {
    try {
      const updated = await WorkspaceRepository.updateProject(id, input);
      if (updated) {
        set((state) => ({
          projects: state.projects.map((p) => (p.id === id ? updated : p)),
          currentProject: state.currentProject?.id === id ? updated : state.currentProject,
        }));
      }
    } catch (err: any) {
      set({ error: err?.message || 'Failed to update project' });
      throw err;
    }
  },

  deleteProject: async (id: string) => {
    try {
      await WorkspaceRepository.deleteProject(id);
      set((state) => ({
        projects: state.projects.filter((p) => p.id !== id),
        currentProject: state.currentProject?.id === id ? null : state.currentProject,
        currentItems: state.currentProject?.id === id ? [] : state.currentItems,
      }));
    } catch (err: any) {
      set({ error: err?.message || 'Failed to delete project' });
      throw err;
    }
  },

  addItem: async (input: CreateWorkspaceItemInput) => {
    try {
      const newItem = await WorkspaceRepository.createItem(input);
      set((state) => ({
        currentItems: [...state.currentItems, newItem],
      }));
      return newItem;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to add item' });
      throw err;
    }
  },

  updateItem: async (id: string, input: UpdateWorkspaceItemInput) => {
    try {
      const updated = await WorkspaceRepository.updateItem(id, input);
      if (updated) {
        set((state) => ({
          currentItems: state.currentItems.map((item) => (item.id === id ? updated : item)),
        }));
      }
    } catch (err: any) {
      set({ error: err?.message || 'Failed to update item' });
      throw err;
    }
  },

  deleteItem: async (id: string) => {
    try {
      await WorkspaceRepository.deleteItem(id);
      set((state) => ({
        currentItems: state.currentItems.filter((item) => item.id !== id),
      }));
    } catch (err: any) {
      set({ error: err?.message || 'Failed to delete item' });
      throw err;
    }
  },

  reorderItems: async (itemIds: string[]) => {
    const currentProject = get().currentProject;
    if (!currentProject) return;

    // Optimistically update local order
    const currentItemsMap = new Map(get().currentItems.map((item) => [item.id, item]));
    const reordered: WorkspaceItem[] = [];
    itemIds.forEach((id, index) => {
      const item = currentItemsMap.get(id);
      if (item) {
        reordered.push({ ...item, orderIndex: index });
      }
    });

    set({ currentItems: reordered });

    try {
      await WorkspaceRepository.reorderItems(currentProject.id, itemIds);
    } catch (err: any) {
      // Revert if failed
      const items = await WorkspaceRepository.getItemsByProject(currentProject.id);
      set({ currentItems: items, error: err?.message || 'Failed to reorder' });
    }
  },
}));
