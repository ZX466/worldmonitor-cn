/**
 * 多智能体系统 — 监控模块
 * 实时指标收集、状态追踪、告警
 */

import { EventEmitter } from 'node:events'
import type { AgentMetricsSnapshot, Task } from './types.js'

/* ------------------------------------------------------------------ */
/*  指标收集器                                                         */
/* ------------------------------------------------------------------ */

export interface MetricsSnapshot {
  timestamp: number
  agents: Map<string, AgentMetricsSnapshot>
  tasks: {
    total: number
    pending: number
    running: number
    completed: number
    failed: number
    avgDurationMs: number
  }
  system: {
    uptime: number
    memoryUsageMB: number
  }
}

export class Monitor extends EventEmitter {
  private agentMetrics = new Map<string, AgentMetricsSnapshot>()
  private taskMetrics: {
    total: number
    completed: number
    failed: number
    durations: number[]
  } = {
    total: 0,
    completed: 0,
    failed: 0,
    durations: [],
  }

  private startTime = Date.now()
  private collectionInterval: NodeJS.Timeout | null = null

  /**
   * 启动监控
   */
  start(intervalMs = 10_000): void {
    if (this.collectionInterval) return

    this.collectionInterval = setInterval(() => {
      this.collect()
    }, intervalMs)
  }

  /**
   * 停止监控
   */
  stop(): void {
    if (this.collectionInterval) {
      clearInterval(this.collectionInterval)
      this.collectionInterval = null
    }
  }

  /**
   * 收集指标
   */
  collect(): MetricsSnapshot {
    const metrics: MetricsSnapshot = {
      timestamp: Date.now(),
      agents: new Map(this.agentMetrics),
      tasks: {
        total: this.taskMetrics.total,
        pending: 0,
        running: 0,
        completed: this.taskMetrics.completed,
        failed: this.taskMetrics.failed,
        avgDurationMs:
          this.taskMetrics.durations.length > 0
            ? this.taskMetrics.durations.reduce((a, b) => a + b, 0) /
              this.taskMetrics.durations.length
            : 0,
      },
      system: {
        uptime: Date.now() - this.startTime,
        memoryUsageMB:
          typeof process !== 'undefined' && process.memoryUsage
            ? Math.round(process.memoryUsage().heapUsed / 1024 / 1024)
            : 0,
      },
    }

    this.emit('metrics:collected', metrics)
    this.checkAlerts(metrics)
    return metrics
  }

  /**
   * 更新智能体指标
   */
  updateAgentMetrics(agentId: string, metrics: AgentMetricsSnapshot): void {
    this.agentMetrics.set(agentId, metrics)
  }

  /**
   * 记录任务完成
   */
  recordTaskCompleted(task: Task): void {
    this.taskMetrics.total++
    this.taskMetrics.completed++

    if (task.startedAt && task.completedAt) {
      const duration = task.completedAt - task.startedAt
      this.taskMetrics.durations.push(duration)

      // 保持最近 1000 个数据点
      if (this.taskMetrics.durations.length > 1000) {
        this.taskMetrics.durations.shift()
      }
    }
  }

  /**
   * 记录任务失败
   */
  recordTaskFailed(): void {
    this.taskMetrics.total++
    this.taskMetrics.failed++
  }

  /**
   * 检查告警条件
   */
  private checkAlerts(metrics: MetricsSnapshot): void {
    // 检查内存使用
    if (metrics.system.memoryUsageMB > 1024) {
      this.emit('alert:raised', 'warn', `High memory usage: ${metrics.system.memoryUsageMB}MB`)
    }

    // 检查失败率
    if (metrics.tasks.total > 0) {
      const failureRate = metrics.tasks.failed / metrics.tasks.total
      if (failureRate > 0.1) {
        this.emit(
          'alert:raised',
          'warn',
          `High task failure rate: ${(failureRate * 100).toFixed(1)}%`,
        )
      }
    }

    // 检查智能体错误
    for (const [agentId, agentMetrics] of metrics.agents) {
      if (agentMetrics.tasksFailed > 5) {
        this.emit(
          'alert:raised',
          'error',
          `Agent ${agentId} has high failure count: ${agentMetrics.tasksFailed}`,
        )
      }
    }
  }

  /**
   * 获取当前指标快照
   */
  getSnapshot(): MetricsSnapshot {
    return this.collect()
  }

  /**
   * 清空指标
   */
  reset(): void {
    this.agentMetrics.clear()
    this.taskMetrics = {
      total: 0,
      completed: 0,
      failed: 0,
      durations: [],
    }
    this.startTime = Date.now()
  }
}
