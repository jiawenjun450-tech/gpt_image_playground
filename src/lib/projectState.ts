import type { AgentConversation, FavoriteCollection, ProjectItem, TaskRecord } from '../types'
import {
  DEFAULT_FAVORITE_COLLECTION_ID,
  DEFAULT_FAVORITE_COLLECTION_NAME,
  createDefaultFavoriteCollection,
  normalizeFavoriteCollectionIds,
  resolveDefaultFavoriteCollectionId,
} from './favoriteState'

export const DEFAULT_PROJECT_ID = 'default'
export const DEFAULT_PROJECT_NAME = '默认项目'
export const PROJECT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

export function normalizeProjectName(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

export function isValidProjectId(value: string) {
  return PROJECT_ID_PATTERN.test(value)
}

export function createDefaultProject(now = Date.now()): ProjectItem {
  return {
    id: DEFAULT_PROJECT_ID,
    name: DEFAULT_PROJECT_NAME,
    createdAt: now,
    updatedAt: now,
  }
}

export function getItemProjectId(item: { projectId?: string } | null | undefined): string {
  const id = typeof item?.projectId === 'string' ? item.projectId.trim() : ''
  return id || DEFAULT_PROJECT_ID
}

export function createProjectDefaultCollection(projectId: string, now = Date.now()): FavoriteCollection {
  if (projectId === DEFAULT_PROJECT_ID) return createDefaultFavoriteCollection(now)
  return {
    id: `${DEFAULT_FAVORITE_COLLECTION_ID}:${projectId}`,
    name: DEFAULT_FAVORITE_COLLECTION_NAME,
    projectId,
    createdAt: now,
    updatedAt: now,
  }
}

export function normalizeProjects(value: unknown, now = Date.now()): ProjectItem[] {
  const list = Array.isArray(value) ? value : []
  const normalized: ProjectItem[] = []
  const ids = new Set<string>()
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const raw = item as Partial<ProjectItem>
    const id = typeof raw.id === 'string' ? raw.id.trim() : ''
    if (!id || ids.has(id)) continue
    const name = normalizeProjectName(typeof raw.name === 'string' ? raw.name : '')
    if (!name) continue
    ids.add(id)
    normalized.push({
      id,
      name: name.slice(0, 60),
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
    })
  }
  if (!ids.has(DEFAULT_PROJECT_ID)) {
    normalized.unshift(createDefaultProject(now))
  }
  return normalized
}

export function resolveActiveProjectId(projects: ProjectItem[], preferredId: unknown): string {
  if (typeof preferredId === 'string' && projects.some((p) => p.id === preferredId)) return preferredId
  if (projects.some((p) => p.id === DEFAULT_PROJECT_ID)) return DEFAULT_PROJECT_ID
  return projects[0]?.id ?? DEFAULT_PROJECT_ID
}

export function resolveProjectRef(projects: ProjectItem[], ref: string): { project?: ProjectItem; error?: string } {
  const query = normalizeProjectName(ref)
  if (!query) return { error: '请提供项目 ID 或名称' }
  const byId = projects.find((p) => p.id === query)
  if (byId) return { project: byId }
  const byName = projects.filter((p) => p.name === query)
  if (byName.length === 1) return { project: byName[0] }
  const summary = projects.map((p) => `「${p.name}」(${p.id})`).join('、')
  if (byName.length > 1) return { error: `有多个项目同名「${query}」，请改用项目 ID：${summary}` }
  return { error: `找不到项目「${query}」，当前项目：${summary}` }
}

export function getProjectCollections(collections: FavoriteCollection[], projectId: string): FavoriteCollection[] {
  return collections.filter((c) => getItemProjectId(c) === projectId)
}

export function normalizeDefaultFavoriteCollectionIdByProject(value: unknown): Record<string, string | null> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: Record<string, string | null> = {}
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (!key.trim()) continue
    if (val === null || (typeof val === 'string' && val.trim())) {
      result[key] = val === null ? null : val
    }
  }
  return result
}

export function getProjectDefaultFavoriteCollectionId(
  collections: FavoriteCollection[],
  projectId: string,
  legacyDefaultId: string | null,
  byProject?: Record<string, string | null>,
): string | null {
  const projectCollections = getProjectCollections(collections, projectId)
  if (!projectCollections.length) return null
  if (byProject && Object.prototype.hasOwnProperty.call(byProject, projectId)) {
    return resolveDefaultFavoriteCollectionId(projectCollections, byProject[projectId])
  }
  if (projectId === DEFAULT_PROJECT_ID) {
    return resolveDefaultFavoriteCollectionId(projectCollections, legacyDefaultId)
  }
  return projectCollections[0]?.id ?? null
}

/** 确保每个项目至少有一个收藏夹，且各项目默认收藏夹映射有效 */
export function ensureProjectCollections(
  projects: ProjectItem[],
  collections: FavoriteCollection[],
  legacyDefaultId: string | null,
  byProject: Record<string, string | null> = {},
  now = Date.now(),
) {
  const projectIds = new Set(projects.map((p) => p.id))
  const nextCollections = collections.map((c) => {
    const pid = getItemProjectId(c)
    if (projectIds.has(pid)) return c
    const { projectId: _, ...rest } = c
    return rest
  })
  const nextByProject: Record<string, string | null> = {}
  for (const project of projects) {
    let scoped = getProjectCollections(nextCollections, project.id)
    if (!scoped.length) {
      const created = createProjectDefaultCollection(project.id, now)
      nextCollections.push(created)
      scoped = [created]
    }
    nextByProject[project.id] = getProjectDefaultFavoriteCollectionId(nextCollections, project.id, legacyDefaultId, byProject)
  }
  return {
    collections: nextCollections,
    defaultFavoriteCollectionId: nextByProject[DEFAULT_PROJECT_ID] ?? null,
    defaultFavoriteCollectionIdByProject: nextByProject,
  }
}

/** 合并导入的项目，并为导入数据中引用但未声明的项目补建条目 */
export function mergeProjects(
  current: ProjectItem[],
  imported: unknown,
  referencedProjectIds: string[] = [],
  now = Date.now(),
) {
  const base = normalizeProjects(current, now)
  const importedList = Array.isArray(imported) ? normalizeProjects(imported, now) : []
  const ids = new Set(base.map((p) => p.id))
  const merged = [...base]
  for (const project of importedList) {
    if (ids.has(project.id)) continue
    ids.add(project.id)
    merged.push(project)
  }
  for (const rawId of referencedProjectIds) {
    const id = typeof rawId === 'string' ? rawId.trim() : ''
    if (!id || ids.has(id)) continue
    ids.add(id)
    merged.push({ id, name: id.slice(0, 60), createdAt: now, updatedAt: now })
  }
  return merged
}

/** 将项目收藏夹按新顺序写回总列表，不改变其他项目的收藏夹及顺序 */
export function reorderProjectCollections(
  allCollections: FavoriteCollection[],
  projectId: string,
  orderedProjectCollections: FavoriteCollection[],
): FavoriteCollection[] {
  let cursor = 0
  const result: FavoriteCollection[] = []
  for (const collection of allCollections) {
    if (getItemProjectId(collection) === projectId) {
      const replacement = orderedProjectCollections[cursor++]
      if (replacement) result.push(replacement)
    } else {
      result.push(collection)
    }
  }
  while (cursor < orderedProjectCollections.length) {
    result.push(orderedProjectCollections[cursor++])
  }
  return result
}

/** 收集项目中需要更新或删除的任务与对话（用于删除项目） */
export function getProjectDeletionPlan(
  tasks: TaskRecord[],
  conversations: AgentConversation[],
  collections: FavoriteCollection[],
  projectId: string,
  deleteData: boolean,
) {
  const projectCollectionIds = new Set(getProjectCollections(collections, projectId).map((c) => c.id))
  const remainingCollections = collections.filter((c) => getItemProjectId(c) !== projectId)
  const taskIdsToDelete: string[] = []
  const tasksToMove: TaskRecord[] = []
  for (const task of tasks) {
    if (getItemProjectId(task) !== projectId) continue
    if (deleteData) {
      taskIdsToDelete.push(task.id)
      continue
    }
    const keptCollections = normalizeFavoriteCollectionIds(task.favoriteCollectionIds).filter((id) => !projectCollectionIds.has(id))
    const { projectId: _, ...rest } = task
    tasksToMove.push({
      ...rest,
      favoriteCollectionIds: keptCollections,
      isFavorite: keptCollections.length > 0,
    })
  }
  const conversationIdsToDelete = deleteData
    ? conversations.filter((c) => getItemProjectId(c) === projectId).map((c) => c.id)
    : []
  const updatedConversations: AgentConversation[] = deleteData
    ? conversations.filter((c) => getItemProjectId(c) !== projectId)
    : conversations.map((c): AgentConversation => {
        if (getItemProjectId(c) !== projectId) return c
        const { projectId: _, ...rest } = c
        return rest
      })
  return {
    remainingCollections,
    taskIdsToDelete,
    tasksToMove,
    conversationIdsToDelete,
    updatedConversations,
  }
}
