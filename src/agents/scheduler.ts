/**
 * 多智能体系统 — 资源调度器
 * 支持多种调度策略：轮询、最少负载、能力匹配、优先级
 */

import type { Task, SchedulingPolicy } from './types.js'
import { AgentStatus } from './types.js'
import type { WorkerPool } from './worker-pool.js'
import type { TaskQueue } from './task-queue.js'

/* ------------------------------------------------------------------ */
/*  调度策略接口                                                       */
/* ------------------------------------------------------------------ */

interface ScheduleResult {
  workerId: string
  taskId: string
}

/* ------------------------------------------------------------------ */
/*  资源调度器                                                         */
/* ------------------------------------------------------------------ */

export class Scheduler {
  private roundRobinIndex = 0

  constructor(
    private workerPool: WorkerPool,
    private taskQueue: TaskQueue,
    private policy: SchedulingPolicy = {
      strategy: 'round-robin',
      loadBalancing: {
        enabled: true,
        threshold: 80,
        rebalanceIntervalMs: 30000,
      },
      resourceWeights: {
        cpu: 0.4,
        memory: 0.3,
        taskCount: 0.3,
      },
    },
  ) {}

  /**
   * 执行调度
   */
  async schedule(): Promise<ScheduleResult | null> {
    const task = this.taskQueue.dequeue()
    if (!task) return null

    const workers = this.workerPool.listWorkers()
    if (workers.length === 0) return null

    let workerId: string | null = null

    switch (this.policy.strategy) {
      case 'round-robin':
        workerId = this.scheduleRoundRobin(workers)
        break
      case 'least-loaded':
        workerId = this.scheduleLeastLoaded(workers)
        break
      case 'capability-match':
        workerId = this.scheduleCapabilityMatch(workers, task)
        break
      case 'priority-based':
        workerId = this.schedulePriorityBased(workers, task)
        break
      default:
        workerId = this.scheduleRoundRobin(workers)
    }

    if (!workerId) return null

    await this.workerPool.executeTask(task)
    return { workerId, taskId: task.id }
  }

  /**
   * 轮询调度
   */
  private scheduleRoundRobin(workers: any[]): string {
    const worker = workers[this.roundRobinIndex % workers.length]
    this.roundRobinIndex++
    return worker.id
  }

  /**
   * 最少负载调度
   */
  private scheduleLeastLoaded(workers: any[]): string {
    let minLoad = Infinity
    let selectedWorker = workers[0]

    for (const worker of workers) {
      // 计算负载：已完成任务数 + 失败任务数
      const load = worker.tasksCompleted + worker.tasksFailed
      if (load < minLoad) {
        minLoad = load
        selectedWorker = worker
      }
    }

    return selectedWorker.id
  }

  /**
   * 能力匹配调度
   */
  private scheduleCapabilityMatch(workers: any[], _task: Task): string {
    // 根据任务类型和标签匹配工作线程
    // 简单实现：优先选择处理过相同类型任务的工作线程
    for (const worker of workers) {
      if (worker.status === AgentStatus.IDLE) {
        return worker.id
      }
    }

    return workers[0].id
  }

  /**
   * 优先级调度
   */
  private schedulePriorityBased(workers: any[], task: Task): string {
    // 高优先级任务分配给负载最低的工作线程
    if (task.priority >= 8) {
      return this.scheduleLeastLoaded(workers)
    }

    // 低优先级任务使用轮询
    return this.scheduleRoundRobin(workers)
  }

  /**
   * 设置调度策略
   */
  setPolicy(policy: SchedulingPolicy): void {
    this.policy = policy
  }

  /**
   * 获取当前策略
   */
  getPolicy(): SchedulingPolicy {
    return this.policy
  }
}
