import { useState, useEffect, useCallback } from 'react'
import Header from './components/Header'
import AgentPanel from './components/AgentPanel'
import MissionQueue from './components/MissionQueue'
import LiveFeed from './components/LiveFeed'
import MobileNav from './components/MobileNav'
import TaskDetailModal from './components/TaskDetailModal'
import CreateTaskModal from './components/CreateTaskModal'
import AgentProfilePanel from './components/AgentProfilePanel'
import MetricsPanel from './components/MetricsPanel'
import useWebSocket from './hooks/useWebSocket'
import { apiFetch } from './lib/api'
import { completeMissionOnBoard, removeMission, upsertMission } from './lib/board'

const EMPTY_MISSIONS = { queue: [], progress: [], review: [], done: [] }

function App() {
  const [agents, setAgents] = useState([])
  const [missions, setMissions] = useState(EMPTY_MISSIONS)
  const [feed, setFeed] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [activeView, setActiveView] = useState('missions')

  const [selectedTask, setSelectedTask] = useState(null)
  const [selectedTaskColumn, setSelectedTaskColumn] = useState(null)
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)

  const [selectedAgent, setSelectedAgent] = useState(null)
  const [isAgentProfileOpen, setIsAgentProfileOpen] = useState(false)

  const { isConnected, lastMessage, connectionStatus } = useWebSocket()

  const fetchData = useCallback(async () => {
    try {
      const [agentsRes, missionsRes, feedRes] = await Promise.all([
        apiFetch('/api/agents'),
        apiFetch('/api/missions'),
        apiFetch('/api/feed'),
      ])

      if (!agentsRes.ok || !missionsRes.ok || !feedRes.ok) {
        throw new Error('Failed to load dashboard data')
      }

      const [agentsJson, missionsJson, feedJson] = await Promise.all([
        agentsRes.json(),
        missionsRes.json(),
        feedRes.json(),
      ])

      setAgents(agentsJson.agents || [])
      setMissions({
        queue: missionsJson.queue || [],
        progress: missionsJson.progress || [],
        review: missionsJson.review || [],
        done: missionsJson.done || [],
      })
      setFeed(feedJson.feed || [])
      setLoadError(null)
    } catch (err) {
      console.error('Failed to fetch data:', err)
      setLoadError(err.message || 'Failed to load dashboard data')
    } finally {
      setLoading(false)
    }
  }, [])

  const handleOverlayClick = () => {
    setSidebarOpen(false)
  }

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') setSidebarOpen(false)
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [])

  useEffect(() => {
    if (sidebarOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [sidebarOpen])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const handleTaskClick = useCallback((task, column) => {
    setSelectedTask(task)
    setSelectedTaskColumn(column)
    setIsTaskModalOpen(true)
  }, [])

  const handleCloseTaskModal = useCallback(() => {
    setIsTaskModalOpen(false)
    setSelectedTask(null)
    setSelectedTaskColumn(null)
  }, [])

  const handleCompleteTask = useCallback(async (taskId) => {
    try {
      const response = await apiFetch(`/api/missions/${encodeURIComponent(taskId)}/complete`, {
        method: 'POST',
      })
      if (!response.ok) throw new Error('Failed to complete task')
      setMissions(prev => completeMissionOnBoard(prev, taskId, selectedTask || {}))
    } catch (err) {
      console.error('Failed to complete task:', err)
      throw err
    }
  }, [selectedTask])

  const handleNewTaskClick = useCallback(() => {
    setIsCreateModalOpen(true)
  }, [])

  const handleCloseCreateModal = useCallback(() => {
    setIsCreateModalOpen(false)
  }, [])

  const handleTaskCreated = useCallback((newTask) => {
    setMissions(prev => upsertMission(prev, newTask))
  }, [])

  const handleAgentClick = useCallback((agent) => {
    setSelectedAgent(agent)
    setIsAgentProfileOpen(true)
    setSidebarOpen(false)
  }, [])

  const handleCloseAgentProfile = useCallback(() => {
    setIsAgentProfileOpen(false)
    setSelectedAgent(null)
  }, [])

  useEffect(() => {
    if (!lastMessage) return

    const { type, payload } = lastMessage

    switch (type) {
      case 'agent:status':
        setAgents(prev => prev.map(agent =>
          agent.name === payload.name
            ? { ...agent, status: payload.status, currentTask: payload.currentTask, _updated: Date.now() }
            : agent
        ))
        break

      case 'agents:refresh':
        fetchData()
        break

      case 'mission:update':
      case 'mission:new':
        setMissions(prev => upsertMission(prev, payload))
        break

      case 'mission:complete':
        setMissions(prev => completeMissionOnBoard(prev, payload.id))
        break

      case 'mission:removed':
        setMissions(prev => {
          const next = removeMission(prev, payload.id)
          return { ...next, done: prev.done }
        })
        break

      case 'feed:activity':
        setFeed(prev => [{ ...payload, _new: true }, ...prev.slice(0, 29)])
        break

      case 'stats:update':
        break

      default:
        break
    }
  }, [lastMessage, fetchData])

  const activeCount = agents.filter(a => a.status === 'working').length
  const queuedCount = missions.queue.length + missions.progress.length

  return (
    <div className="min-h-screen bg-[#0f1419] flex flex-col">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <Header
        activeCount={activeCount}
        totalCount={agents.length}
        queuedMissions={queuedCount}
        isConnected={isConnected}
        connectionStatus={connectionStatus}
        onMenuClick={() => setSidebarOpen(true)}
        onNewTask={handleNewTaskClick}
      />

      <div
        className={`sidebar-overlay ${sidebarOpen ? 'active' : ''}`}
        onClick={handleOverlayClick}
        aria-hidden="true"
      />

      {loadError && (
        <div className="mx-4 mt-3 rounded-lg border border-red-800 bg-red-900/20 px-4 py-3 text-sm text-red-300" role="alert">
          {loadError}. Confirm the API server is running, then refresh.
        </div>
      )}

      <div className="hidden md:block px-4 py-3 border-b border-gray-800">
        <MetricsPanel />
      </div>

      <div id="main-content" className="hidden md:flex flex-1 overflow-hidden">
        <AgentPanel agents={agents} loading={loading} onAgentClick={handleAgentClick} />
        <MissionQueue missions={missions} loading={loading} onTaskClick={handleTaskClick} />
        <LiveFeed feed={feed} loading={loading} isConnected={isConnected} />
      </div>

      <div className="flex md:hidden flex-1 overflow-hidden">
        <div className={`mobile-sidebar ${sidebarOpen ? 'open' : ''}`}>
          <AgentPanel
            agents={agents}
            loading={loading}
            isMobile={true}
            onClose={() => setSidebarOpen(false)}
            onAgentClick={handleAgentClick}
          />
        </div>

        <div className="flex-1 overflow-auto main-content">
          {activeView === 'agents' && (
            <AgentPanel agents={agents} loading={loading} isMobile={true} inline={true} onAgentClick={handleAgentClick} />
          )}
          {activeView === 'missions' && (
            <MissionQueue missions={missions} loading={loading} isMobile={true} onTaskClick={handleTaskClick} />
          )}
          {activeView === 'feed' && (
            <LiveFeed feed={feed} loading={loading} isMobile={true} isConnected={isConnected} />
          )}
        </div>
      </div>

      <MobileNav activeView={activeView} onViewChange={setActiveView} />

      <TaskDetailModal
        task={selectedTask}
        column={selectedTaskColumn}
        isOpen={isTaskModalOpen}
        onClose={handleCloseTaskModal}
        onComplete={handleCompleteTask}
      />

      <CreateTaskModal
        isOpen={isCreateModalOpen}
        onClose={handleCloseCreateModal}
        onSubmit={handleTaskCreated}
      />

      <AgentProfilePanel
        agent={selectedAgent}
        isOpen={isAgentProfileOpen}
        onClose={handleCloseAgentProfile}
        onTaskClick={handleTaskClick}
      />
    </div>
  )
}

export default App
