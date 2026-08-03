/**
 * 多智能体系统 — 任务队列
 * 内存版实现，支持优先级、重试、依赖关系
 */

import { EventEmitter } from 'node:events'
import type { Task, TaskStatus, TaskSubmitOptions } from './types.js'
import { TaskStatus as TS } from './types.js'

/* ------------------------------------------------------------------ */
/*  优先级队列节点                                                     */
/* ------------------------------------------------------------------ */

interface QueueNode<T> {
  value: T
  priority: number
}

class PriorityQueue<T> {
  private heap: QueueNode<T>[] = []

  enqueue(value: T, priority: number): void {
    const node: QueueNode<T> = { value, priority }
    this.heap.push(node)
    this.bubbleUp(this.heap.length - 1)
  }

  dequeue(): T | undefined {
    if (this.heap.length === 0) return undefined
    if (this.heap.length === 1) return this.heap.pop()!.value

    const root = this.heap[0]!.value
    const last = this.heap.pop()!
    this.heap[0] = last
    this.bubbleDown(0)
    return root
  }

  peek(): T | undefined {
    return this.heap[0]?.value
  }

  size(): number {
    return this.heap.length
  }

  private bubbleUp(idx: number): void {
    while (idx > 0) {
      const parentIdx = Math.floor((idx - 1) / 2)
      if (this.heap[idx]!.priority > this.heap[parentIdx]!.priority) {
        ;[this.heap[idx]!, this.heap[parentIdx]!] = [this.heap[parentIdx]!, this.heap[idx]!]
        idx = parentIdx
      } else {
        break
      }
    }
  }

  private bubbleDown(idx: number): void {
    while (true) {
      let largest = idx
      const left = 2 * idx + 1
      const right = 2 * idx + 2

      if (left < this.heap.length && this.heap[left]!.priority > this.heap[largest]!.priority) {
        largest = left
      }
      if (right < this.heap.length && this.heap[right]!.priority > this.heap[largest]!.priority) {
        largest = right
      }

      if (largest !== idx) {
        ;[this.heap[idx]!, this.heap[largest]!] = [this.heap[largest]!, this.heap[idx]!]
        idx = largest
      } else {
        break
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/*  任务队列                                                           */
/* ------------------------------------------------------------------ */

export interface TaskQueueEvents {
  'task:enqueued': (task: Task) => void
  'task:dequeued': (task: Task) => void
  'task:status-changed': (task: Task, oldStatus: TaskStatus) => void
  'task:retry': (task: Task, attempt: number) => void
}

export class TaskQueue extends EventEmitter<any> {
  private queue = new PriorityQueue<string>()
  private tasks = new Map<string, Task>()
  private tasksByStatus = new Map<TaskStatus, Set<string>>()
  private taskIdCounter = 0

  constructor() {
    super()
    // 初始化状态集合
    Object.values(TS).forEach((status) => {
      this.tasksByStatus.set(status, new Set())
    })
  }

  /**
   * 提交任务
   */
  submit<TPayload extends Record<string, unknown> = Record<string, unknown>>(
    options: TaskSubmitOptions<TPayload>,
  ): Task<TPayload> {
    const id = `task_${Date.now()}_${++this.taskIdCounter}`
    const now = Date.now()

    const task: Task<TPayload> = {
      id,
      type: options.type,
      priority: options.priority ?? 5,
      payload: options.payload,
      status: TS.PENDING,
      retries: 0,
      maxRetries: options.maxRetries ?? 3,
      createdAt: now,
      metadata: {
        timeout: options.timeout ?? 300_000,
        tags: options.tags ?? [],
        dependencies: options.dependencies ?? [],
      },
    }

    this.tasks.set(id, task)
    this.tasksByStatus.get(TS.PENDING)!.add(id)
    this.queue.enqueue(id, task.priority)

    this.emit('task:enqueued', task)
    return task
  }

  /**
   * 获取下一个待执行任务
   */
  dequeue(): Task | undefined {
    let taskId: string | undefined

    // 跳过已分配/已完成的任务
    while ((taskId = this.queue.peek())) {
      const task = this.tasks.get(taskId)
      if (!task) {
        this.queue.dequeue()
        continue
      }
      if (task.status === TS.PENDING) {
        break
      }
      this.queue.dequeue()
    }

    if (!taskId) return undefined

    this.queue.dequeue()
    const task = this.tasks.get(taskId)!
    this.setTaskStatus(task, TS.ASSIGNED)
    this.emit('task:dequeued', task)
    return task
  }

  /**
   * 更新任务状态
   */
  setTaskStatus(task: Task, newStatus: TaskStatus): void {
    const oldStatus = task.status
    if (oldStatus === newStatus) return

    this.tasksByStatus.get(oldStatus)?.delete(task.id)
    this.tasksByStatus.get(newStatus)?.add(task.id)

    task.status = newStatus
    this.emit('task:status-changed', task, oldStatus)
  }

  /**
   * 标记任务完成
   */
  complete(taskId: string, result: unknown): void {
    const task = this.tasks.get(taskId)
    if (!task) return

    task.result = result
    task.completedAt = Date.now()
    this.setTaskStatus(task, TS.COMPLETED)
  }

  /**
   * 标记任务失败
   */
  fail(taskId: string, error: string, retryable = true): void {
    const task = this.tasks.get(taskId)
    if (!task) return

    task.error = error
    task.retries++

    if (retryable && task.retries < task.maxRetries) {
      this.setTaskStatus(task, TS.RETRYING)
      this.emit('task:retry', task, task.retries)
      // 重新入队
      this.queue.enqueue(taskId, task.priority)
    } else {
      task.completedAt = Date.now()
      this.setTaskStatus(task, TS.FAILED)
    }
  }

  /**
   * 取消任务
   */
  cancel(taskId: string): void {
    const task = this.tasks.get(taskId)
    if (!task) return
    if (task.status === TS.COMPLETED || task.status === TS.FAILED) return

    task.completedAt = Date.now()
    this.setTaskStatus(task, TS.CANCELLED)
  }

  /**
   * 获取任务
   */
  get(taskId: string): Task | undefined {
    return this.tasks.get(taskId)
  }

  /**
   * 列表任务
   */
  list(status?: TaskStatus): Task[] {
    if (status) {
      const ids = this.tasksByStatus.get(status) ?? new Set()
      return Array.from(ids)
        .map((id) => this.tasks.get(id))
        .filter((t): t is Task => !!t)
    }
    return Array.from(this.tasks.values())
  }

  /**
   * 统计
   */
  stats() {
    const stats: Record<TaskStatus, number> = {} as any
    Object.values(TS).forEach((status) => {
      stats[status] = this.tasksByStatus.get(status)?.size ?? 0
    })
    return {
      total: this.tasks.size,
      queued: this.queue.size(),
      ...stats,
    }
  }

  /**
   * 清空队列
   */
  clear(): void {
    this.tasks.clear()
    this.tasksByStatus.forEach((set) => set.clear())
  }
}
