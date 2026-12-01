import { describe, expect, it } from 'vitest'
import { DEFAULT_PARAMS, type AgentConversation, type FavoriteCollection, type ProjectItem, type TaskRecord } from '../types'
import { DEFAULT_FAVORITE_COLLECTION_ID, createDefaultFavoriteCollection } from './favoriteState'
import {
  DEFAULT_PROJECT_ID,
  createDefaultProject,
  createProjectDefaultCollection,
  ensureProjectCollections,
  getItemProjectId,
  getProjectCollections,
  getProjectDefaultFavoriteCollectionId,
  getProjectDeletionPlan,
  mergeProjects,
  normalizeProjects,
  reorderProjectCollections,
  resolveActiveProjectId,
  resolveProjectRef,
} from './projectState'

function makeTask(patch: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: 'task-1',
    prompt: 'test',
    params: { ...DEFAULT_PARAMS },
    inputImageIds: [],
    outputImages: [],
    status: 'done',
    error: null,
    createdAt: 1,
    finishedAt: 2,
    elapsed: 1,
    ...patch,
  }
}

function makeConversation(patch: Partial<AgentConversation> = {}): AgentConversation {
  return {
    id: 'conv-1',
    title: '对话',
    createdAt: 1,
    updatedAt: 1,
    rounds: [],
    messages: [],
    ...patch,
  }
}

describe('projectState', () => {
  it('规范化项目列表并始终保留默认项目', () => {
    const projects = normalizeProjects([
      { id: 'game-a', name: '  游戏 A  ', createdAt: 5, updatedAt: 6 },
      { id: 'game-a', name: '重复 ID' },
      { id: '', name: '无效' },
      { id: 'empty', name: '   ' },
    ], 10)

    expect(projects).toEqual([
      createDefaultProject(10),
      { id: 'game-a', name: '游戏 A', createdAt: 5, updatedAt: 6 },
    ])
    expect(resolveActiveProjectId(projects, 'game-a')).toBe('game-a')
    expect(resolveActiveProjectId(projects, 'missing')).toBe(DEFAULT_PROJECT_ID)
  })

  it('按 ID 或唯一名称解析项目，同名时提示改用 ID', () => {
    const projects: ProjectItem[] = [
      createDefaultProject(1),
      { id: 'game-a', name: 'RPG', createdAt: 2, updatedAt: 2 },
      { id: 'game-b', name: 'RPG', createdAt: 3, updatedAt: 3 },
      { id: 'ui', name: '界面图标', createdAt: 4, updatedAt: 4 },
    ]

    expect(resolveProjectRef(projects, 'game-b').project?.id).toBe('game-b')
    expect(resolveProjectRef(projects, '界面图标').project?.id).toBe('ui')
    expect(resolveProjectRef(projects, 'RPG').error).toContain('有多个项目同名')
    expect(resolveProjectRef(projects, '不存在').error).toContain('找不到项目')
  })

  it('为每个项目维护独立收藏夹与默认收藏夹，且兼容默认项目旧字段', () => {
    const projects: ProjectItem[] = [
      createDefaultProject(1),
      { id: 'game-a', name: '游戏 A', createdAt: 2, updatedAt: 2 },
    ]
    const defaultCol = createDefaultFavoriteCollection(1)
    const ensured = ensureProjectCollections(projects, [defaultCol], DEFAULT_FAVORITE_COLLECTION_ID, {}, 10)

    expect(getProjectCollections(ensured.collections, DEFAULT_PROJECT_ID)).toHaveLength(1)
    expect(getProjectCollections(ensured.collections, 'game-a')).toEqual([createProjectDefaultCollection('game-a', 10)])
    expect(getProjectDefaultFavoriteCollectionId(ensured.collections, DEFAULT_PROJECT_ID, DEFAULT_FAVORITE_COLLECTION_ID, ensured.defaultFavoriteCollectionIdByProject)).toBe(DEFAULT_FAVORITE_COLLECTION_ID)
    expect(getProjectDefaultFavoriteCollectionId(ensured.collections, 'game-a', DEFAULT_FAVORITE_COLLECTION_ID, ensured.defaultFavoriteCollectionIdByProject)).toBe(`${DEFAULT_FAVORITE_COLLECTION_ID}:game-a`)
  })

  it('仅重排目标项目内的收藏夹顺序，不影响其他项目', () => {
    const a1: FavoriteCollection = { id: 'a1', name: 'A1', createdAt: 1, updatedAt: 1 }
    const b1: FavoriteCollection = { id: 'b1', name: 'B1', projectId: 'game-a', createdAt: 2, updatedAt: 2 }
    const a2: FavoriteCollection = { id: 'a2', name: 'A2', createdAt: 3, updatedAt: 3 }
    const b2: FavoriteCollection = { id: 'b2', name: 'B2', projectId: 'game-a', createdAt: 4, updatedAt: 4 }

    const reordered = reorderProjectCollections([a1, b1, a2, b2], 'game-a', [b2, b1])
    expect(reordered.map((c) => c.id)).toEqual(['a1', 'b2', 'a2', 'b1'])
  })

  it('删除项目时支持移回默认项目或彻底删除项目内数据', () => {
    const defaultCol = createDefaultFavoriteCollection(1)
    const projCol: FavoriteCollection = { id: 'c-proj', name: '立绘', projectId: 'game-a', createdAt: 2, updatedAt: 2 }
    const tasks = [
      makeTask({ id: 't-default', isFavorite: true, favoriteCollectionIds: [defaultCol.id] }),
      makeTask({ id: 't-proj', projectId: 'game-a', isFavorite: true, favoriteCollectionIds: [projCol.id] }),
    ]
    const conversations = [
      makeConversation({ id: 'conv-default' }),
      makeConversation({ id: 'conv-proj', projectId: 'game-a' }),
    ]

    const movePlan = getProjectDeletionPlan(tasks, conversations, [defaultCol, projCol], 'game-a', false)
    expect(movePlan.taskIdsToDelete).toEqual([])
    expect(movePlan.tasksToMove).toHaveLength(1)
    expect(getItemProjectId(movePlan.tasksToMove[0])).toBe(DEFAULT_PROJECT_ID)
    expect(movePlan.tasksToMove[0].isFavorite).toBe(false)
    expect(movePlan.updatedConversations.map((c) => getItemProjectId(c))).toEqual([DEFAULT_PROJECT_ID, DEFAULT_PROJECT_ID])

    const deletePlan = getProjectDeletionPlan(tasks, conversations, [defaultCol, projCol], 'game-a', true)
    expect(deletePlan.taskIdsToDelete).toEqual(['t-proj'])
    expect(deletePlan.conversationIdsToDelete).toEqual(['conv-proj'])
    expect(deletePlan.updatedConversations.map((c) => c.id)).toEqual(['conv-default'])
  })

  it('合并导入的项目并自动补建任务引用的缺失项目', () => {
    const merged = mergeProjects([createDefaultProject(1)], [{ id: 'p1', name: '项目一', createdAt: 2, updatedAt: 2 }], ['p2', DEFAULT_PROJECT_ID], 10)
    expect(merged.map((p) => p.id)).toEqual([DEFAULT_PROJECT_ID, 'p1', 'p2'])
  })
})
