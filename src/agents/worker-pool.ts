/**
 * 多智能体系统 — 工作线程池
 * 基于 Promise 池的动态工作线程管理
 */

import { EventEmitter } from 'node:events'
import { AgentStatus, type Task } from './types.js'

/* ------------------------------------------------------------------ */
/*  工作线程池                                                         */
/* ------------------------------------------------------------------ */

export interface WorkerPoolConfig {
  minWorkers?: number
  maxWorkers?: number
  idleTimeoutMs?: number
  heartbeatIntervalMs?: number
}

interface WorkerState {
  id: string
  status: AgentStatus
  currentTask?: Task
  tasksCompleted: number
  tasksFailed: number
  lastHeartbeat: number
  createdAt: number
  idleStartTime?: number
}

export class WorkerPool extends EventEmitter {
  private workers = new Map<string, WorkerState>()
  private taskHandlers = new Map<string, (task: Task) => Promise<unknown>>()
  private heartbeatIntervals = new Map<string, NodeJS.Timeout>()
  private idleCheckInterval: NodeJS.Timeout | null = null

  private workerIdCounter = 0

  constructor(
    private minWorkers = 2,
    private maxWorkers = 16,
    private idleTimeoutMs = 300_000,
    private heartbeatIntervalMs = 30_000,
  ) {
    super()
  }

  /**
   * 初始化工作线程池
   */
  async initialize(): Promise<void> {
    // 创建最小数量的工作线程
    for (let i = 0; i < this.minWorkers; i++) {
      this.createWorker()
    }

    // 启动空闲检测
    this.startIdleCheck()
  }

  /**
   * 创建工作线程
   */
  private createWorker(): string {
    if (this.workers.size >= this.maxWorkers) {
      throw new Error(`Worker pool is at max capacity: ${this.maxWorkers}`)
    }

    const id = `agent_${Date.now()}_${++this.workerIdCounter}`
    const worker: WorkerState = {
      id,
      status: AgentStatus.IDLE,
      tasksCompleted: 0,
      tasksFailed: 0,
      lastHeartbeat: Date.now(),
      createdAt: Date.now(),
    }

    this.workers.set(id, worker)
    this.startHeartbeat(id)
    this.emit('worker:created', id)

    return id
  }

  /**
   * 销毁工作线程
   */
  private destroyWorker(id: string): void {
    const interval = this.heartbeatIntervals.get(id)
    if (interval) {
      clearInterval(interval)
      this.heartbeatIntervals.delete(id)
    }

    this.workers.delete(id)
    this.emit('worker:destroyed', id)
  }

  /**
   * 启动心跳检测
   */
  private startHeartbeat(workerId: string): void {
    const interval = setInterval(() => {
      const worker = this.workers.get(workerId)
      if (!worker) {
        clearInterval(interval)
        return
      }

      worker.lastHeartbeat = Date.now()
      this.emit('worker:heartbeat', workerId)
    }, this.heartbeatIntervalMs)

    this.heartbeatIntervals.set(workerId, interval)
  }

  /**
   * 启动空闲检测
   */
  private startIdleCheck(): void {
    this.idleCheckInterval = setInterval(() => {
      const now = Date.now()
      const toRemove: string[] = []

      for (const [id, worker] of this.workers) {
        // 检查是否超过最小工作线程数
        if (this.workers.size <= this.minWorkers) break

        // 检查是否空闲超时
        if (
          worker.status === AgentStatus.IDLE &&
          worker.idleStartTime &&
          now - worker.idleStartTime > this.idleTimeoutMs
        ) {
          toRemove.push(id)
        }
      }

      toRemove.forEach((id) => this.destroyWorker(id))
    }, this.heartbeatIntervalMs)
  }

  /**
   * 获取可用工作线程
   */
  private getAvailableWorker(): string | null {
    // 优先选择空闲的工作线程
    for (const [id, worker] of this.workers) {
      if (worker.status === 'idle') {
        return id
      }
    }

    // 如果没有空闲的，尝试创建新的
    if (this.workers.size < this.maxWorkers) {
      return this.createWorker()
    }

    return null
  }

  /**
   * 分配任务给工作线程
   */
  async executeTask(task: Task): Promise<unknown> {
    const workerId = this.getAvailableWorker()
    if (!workerId) {
      throw new Error('No available workers')
    }

    const worker = this.workers.get(workerId)!
    worker.status = AgentStatus.BUSY
    worker.currentTask = task
    this.emit('worker:busy', workerId)

    try {
      const handler = this.taskHandlers.get(task.type)
      if (!handler) {
        throw new Error(`No handler for task type: ${task.type}`)
      }

      task.startedAt = Date.now()
      const result = await handler(task)

      worker.tasksCompleted++
      return result
    } catch (err) {
      worker.tasksFailed++
      this.emit('worker:error', workerId, err instanceof Error ? err : new Error(String(err)))
      throw err
    } finally {
      worker.status = AgentStatus.IDLE
      worker.currentTask = undefined
      worker.idleStartTime = Date.now()
      this.emit('worker:idle', workerId)
    }
  }

  /**
   * 注册任务处理器
   */
  registerHandler(taskType: string, handler: (task: Task) => Promise<unknown>): void {
    this.taskHandlers.set(taskType, handler)
  }

  /**
   * 获取工作线程信息
   */
  getWorkerInfo(workerId: string) {
    const worker = this.workers.get(workerId)
    if (!worker) return null

    return {
      id: worker.id,
      status: worker.status,
      tasksCompleted: worker.tasksCompleted,
      tasksFailed: worker.tasksFailed,
      currentTaskId: worker.currentTask?.id,
      uptime: Date.now() - worker.createdAt,
      lastHeartbeat: worker.lastHeartbeat,
    }
  }

  /**
   * 列表所有工作线程
   */
  listWorkers() {
    return Array.from(this.workers.values()).map((w) => ({
      id: w.id,
      status: w.status,
      tasksCompleted: w.tasksCompleted,
      tasksFailed: w.tasksFailed,
      currentTaskId: w.currentTask?.id,
      uptime: Date.now() - w.createdAt,
      lastHeartbeat: w.lastHeartbeat,
    }))
  }

  /**
   * 获取池状态
   */
  getPoolStats() {
    const workers = Array.from(this.workers.values())
    const idle = workers.filter((w) => w.status === 'idle').length
    const busy = workers.filter((w) => w.status === 'busy').length

    return {
      total: workers.length,
      idle,
      busy,
      minWorkers: this.minWorkers,
      maxWorkers: this.maxWorkers,
      totalTasksCompleted: workers.reduce((sum, w) => sum + w.tasksCompleted, 0),
      totalTasksFailed: workers.reduce((sum, w) => sum + w.tasksFailed, 0),
    }
  }

  /**
   * 关闭工作线程池
   */
  async shutdown(): Promise<void> {
    if (this.idleCheckInterval) {
      clearInterval(this.idleCheckInterval)
      this.idleCheckInterval = null
    }

    for (const [id] of this.workers) {
      this.destroyWorker(id)
    }

    this.workers.clear()
    this.taskHandlers.clear()
  }
}
