import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ProjectItem } from '../types'
import { createProject, deleteProject, renameProject, useStore } from '../store'
import { getAppLayer } from '../lib/dialogLayers'
import { DEFAULT_PROJECT_ID, getItemProjectId } from '../lib/projectState'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { usePreventBackgroundScroll } from '../hooks/usePreventBackgroundScroll'
import { CloseIcon, EditIcon, TrashIcon } from './icons'

export default function ProjectSwitcher() {
  const projects = useStore((s) => s.projects)
  const activeProjectId = useStore((s) => s.activeProjectId)
  const setActiveProjectId = useStore((s) => s.setActiveProjectId)
  const tasks = useStore((s) => s.tasks)
  const conversations = useStore((s) => s.agentConversations)
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)
  const privacyMode = useStore((s) => Boolean(s.privacyMode))

  const [menuOpen, setMenuOpen] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const triggerRef = useRef<HTMLDivElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0]

  const taskCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const task of tasks) {
      const pid = getItemProjectId(task)
      counts.set(pid, (counts.get(pid) ?? 0) + 1)
    }
    return counts
  }, [tasks])

  useCloseOnEscape(menuOpen, () => setMenuOpen(false))
  useCloseOnEscape(manageOpen, () => setManageOpen(false))
  usePreventBackgroundScroll(manageOpen, modalRef)

  useEffect(() => {
    if (!menuOpen) return
    const handleOutside = (e: MouseEvent) => {
      if (triggerRef.current && !triggerRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [menuOpen])

  useEffect(() => {
    if (!manageOpen) return
    setDraftName('')
    setEditingId(null)
    setEditingName('')
  }, [manageOpen])

  if (privacyMode) return null

  const handleCreate = () => {
    if (!draftName.trim()) return
    const created = createProject(draftName)
    if (!created) return
    setDraftName('')
  }

  const startRename = (e: React.MouseEvent, project: ProjectItem) => {
    e.stopPropagation()
    setEditingId(project.id)
    setEditingName(project.name)
  }

  const confirmRename = () => {
    if (editingId && editingName.trim()) renameProject(editingId, editingName)
    setEditingId(null)
    setEditingName('')
  }

  const handleDelete = (e: React.MouseEvent, project: ProjectItem) => {
    e.stopPropagation()
    if (project.id === DEFAULT_PROJECT_ID) return
    const projectTaskCount = taskCounts.get(project.id) ?? 0
    const projectConversationCount = conversations.filter((c) => getItemProjectId(c) === project.id).length
    const hasData = projectTaskCount > 0 || projectConversationCount > 0
    setConfirmDialog({
      title: '删除项目',
      message: hasData
        ? `确定要删除项目「${project.name}」吗？不勾选下方选项时，项目内的任务和对话将移回默认项目。`
        : `确定要删除空项目「${project.name}」吗？`,
      checkbox: hasData
        ? {
            label: `同时删除项目内的 ${projectTaskCount} 个任务${projectConversationCount > 0 ? `和 ${projectConversationCount} 个对话` : ''}`,
            tone: 'danger',
          }
        : undefined,
      awaitAction: true,
      action: async (deleteData = false) => {
        await deleteProject(project.id, deleteData)
      },
    })
  }

  return (
    <div ref={triggerRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        className="flex max-w-[140px] sm:max-w-[180px] items-center gap-1.5 rounded-xl border border-transparent bg-black/[0.04] px-2.5 py-1.5 text-xs sm:text-sm font-medium text-gray-700 transition-colors hover:bg-black/[0.07] dark:bg-white/[0.06] dark:text-gray-200 dark:hover:bg-white/[0.1]"
        title={`当前项目：${activeProject?.name ?? '默认项目'}`}
      >
        <svg className="h-3.5 w-3.5 shrink-0 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
        </svg>
        <span className="truncate">{activeProject?.name ?? '默认项目'}</span>
        <svg className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${menuOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {menuOpen && (
        <div className="absolute left-0 top-full mt-2 w-60 rounded-2xl border border-gray-200 bg-white/95 p-1.5 shadow-xl backdrop-blur-xl dark:border-white/10 dark:bg-[#1c1c1e]/95 z-50 animate-dropdown-down">
          <div className="max-h-64 overflow-y-auto custom-scrollbar space-y-0.5">
            {projects.map((project) => {
              const isActive = project.id === activeProjectId
              const count = taskCounts.get(project.id) ?? 0
              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => {
                    setActiveProjectId(project.id)
                    setMenuOpen(false)
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-blue-500/10 text-blue-600 font-medium dark:bg-blue-500/20 dark:text-blue-400'
                      : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{project.name}</span>
                  <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500">{count}</span>
                </button>
              )
            })}
          </div>
          <div className="mt-1.5 border-t border-gray-100 pt-1.5 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                setManageOpen(true)
              }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
            >
              <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              新建 / 管理项目
            </button>
          </div>
        </div>
      )}

      {manageOpen && createPortal(
        <div data-no-drag-select className="fixed inset-0 z-[105] flex items-center justify-center p-4 sm:p-0" onClick={() => setManageOpen(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-overlay-in" />
          <div
            ref={modalRef}
            className="relative z-10 flex max-h-[85vh] w-full max-w-[420px] flex-col overflow-hidden rounded-3xl bg-white/90 dark:bg-gray-900/90 backdrop-blur-xl border border-white/50 dark:border-white/[0.08] shadow-[0_8px_40px_rgb(0,0,0,0.12)] dark:shadow-[0_8px_40px_rgb(0,0,0,0.4)] ring-1 ring-black/5 dark:ring-white/10 animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 pt-6 pb-4 shrink-0 relative border-b border-gray-100 dark:border-[#333]">
              <button
                type="button"
                onClick={() => setManageOpen(false)}
                className="absolute right-5 top-5 rounded-full p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.06] dark:hover:text-gray-200"
                aria-label="关闭"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
              <h2 className="mb-1.5 pr-8 text-lg font-semibold text-gray-800 dark:text-gray-100">管理项目</h2>
              <p className="text-[13px] text-gray-500 dark:text-gray-400">每个项目拥有独立的任务、Agent 对话和收藏夹。</p>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar py-2">
              {projects.map((project) => {
                const isActive = project.id === activeProjectId
                const isDefault = project.id === DEFAULT_PROJECT_ID
                const count = taskCounts.get(project.id) ?? 0
                return (
                  <div
                    key={project.id}
                    onClick={() => {
                      if (editingId === project.id) return
                      setActiveProjectId(project.id)
                    }}
                    className={`group flex items-center justify-between gap-2 px-5 py-2.5 transition-colors cursor-pointer ${
                      isActive ? 'bg-blue-50/70 dark:bg-blue-500/10' : 'hover:bg-gray-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      {editingId === project.id ? (
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              confirmRename()
                            } else if (e.key === 'Escape') {
                              e.preventDefault()
                              setEditingId(null)
                            }
                          }}
                          onBlur={confirmRename}
                          autoFocus
                          className="h-7 w-full rounded border border-blue-400/50 bg-white px-2 text-sm text-gray-900 outline-none focus:border-blue-500 dark:border-white/20 dark:bg-black/20 dark:text-white"
                        />
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-medium text-gray-800 dark:text-gray-100">{project.name}</span>
                            {isActive && <span className="shrink-0 rounded-full bg-blue-500 px-1.5 py-px text-[10px] font-medium text-white">当前</span>}
                          </div>
                          <div className="truncate text-xs text-gray-400 dark:text-gray-500">
                            ID: {project.id} · {count} 个任务
                          </div>
                        </>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => startRename(e, project)}
                        className="rounded-md p-1.5 text-gray-400 transition hover:bg-gray-200 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-white"
                        title="重命名"
                      >
                        <EditIcon className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isDefault}
                        onClick={(e) => handleDelete(e, project)}
                        className={`rounded-md p-1.5 transition ${
                          isDefault
                            ? 'cursor-not-allowed text-gray-300 dark:text-gray-600'
                            : 'text-gray-400 hover:bg-gray-200 hover:text-red-500 dark:hover:bg-white/10 dark:hover:text-red-400'
                        }`}
                        title={isDefault ? '默认项目不能删除' : '删除项目'}
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="border-t border-gray-200 p-5 dark:border-[#333] shrink-0">
              <div className="flex gap-2.5">
                <input
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreate()
                  }}
                  type="text"
                  placeholder="新建项目名称..."
                  className="min-w-0 flex-1 rounded-xl border border-transparent bg-black/[0.04] px-3.5 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-500 dark:bg-white/[0.06] dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleCreate}
                  disabled={!draftName.trim()}
                  className="inline-flex items-center justify-center rounded-xl bg-blue-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  新建
                </button>
              </div>
            </div>
          </div>
        </div>,
        getAppLayer(),
      )}
    </div>
  )
}
