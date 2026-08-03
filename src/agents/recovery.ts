/**
 * 多智能体系统 — 故障恢复
 * 自动重试、熔断器、任务重分配
 */

import { EventEmitter } from 'node:events'
import type { Task } from './types.js'

/* ------------------------------------------------------------------ */
/*  熔断器状态                                                         */
/* ------------------------------------------------------------------ */

enum CircuitState {
  CLOSED = 'closed',
  OPEN = 'open',
  HALF_OPEN = 'half_open',
}

interface CircuitBreakerState {
  state: CircuitState
  failureCount: number
  successCount: number
  lastFailureTime?: number
  openedAt?: number
}

/* ------------------------------------------------------------------ */
/*  故障恢复器                                                         */
/* ------------------------------------------------------------------ */

export class FailureRecovery extends EventEmitter {
  private circuitBreakers = new Map<string, CircuitBreakerState>()
  private retryQueues = new Map<string, Array<{ task: Task; attempt: number }>>()

  constructor(
    private maxRetries = 3,
    private retryDelayMs = 5_000,
    private backoffMultiplier = 2,
    private circuitBreakerThreshold = 5,
    private circuitBreakerResetMs = 60_000,
  ) {
    super()
  }

  /**
   * 计算重试延迟 (指数退避)
   */
  getRetryDelay(attempt: number): number {
    return this.retryDelayMs * Math.pow(this.backoffMultiplier, attempt - 1)
  }

  /**
   * 检查是否应该重试
   */
  shouldRetry(task: Task): boolean {
    return task.retries < task.maxRetries
  }

  /**
   * 记录失败
   */
  recordFailure(agentId: string): void {
    let breaker = this.circuitBreakers.get(agentId)
    if (!breaker) {
      breaker = {
        state: CircuitState.CLOSED,
        failureCount: 0,
        successCount: 0,
      }
      this.circuitBreakers.set(agentId, breaker)
    }

    breaker.failureCount++
    breaker.lastFailureTime = Date.now()

    // 检查是否应该打开熔断器
    if (
      breaker.state === CircuitState.CLOSED &&
      breaker.failureCount >= this.circuitBreakerThreshold
    ) {
      breaker.state = CircuitState.OPEN
      breaker.openedAt = Date.now()
      this.emit('recovery:circuit-open', agentId)
    }
  }

  /**
   * 记录成功
   */
  recordSuccess(agentId: string): void {
    let breaker = this.circuitBreakers.get(agentId)
    if (!breaker) {
      breaker = {
        state: CircuitState.CLOSED,
        failureCount: 0,
        successCount: 0,
      }
      this.circuitBreakers.set(agentId, breaker)
    }

    breaker.successCount++

    // 如果在半开状态，检查是否应该关闭
    if (breaker.state === CircuitState.HALF_OPEN && breaker.successCount >= 2) {
      breaker.state = CircuitState.CLOSED
      breaker.failureCount = 0
      breaker.successCount = 0
      this.emit('recovery:circuit-closed', agentId)
    }
  }

  /**
   * 检查熔断器状态
   */
  getCircuitState(agentId: string): CircuitState {
    let breaker = this.circuitBreakers.get(agentId)
    if (!breaker) {
      return CircuitState.CLOSED
    }

    // 检查是否应该从 OPEN 转换到 HALF_OPEN
    if (
      breaker.state === CircuitState.OPEN &&
      breaker.openedAt &&
      Date.now() - breaker.openedAt > this.circuitBreakerResetMs
    ) {
      breaker.state = CircuitState.HALF_OPEN
      breaker.failureCount = 0
      breaker.successCount = 0
      this.emit('recovery:circuit-half-open', agentId)
    }

    return breaker.state
  }

  /**
   * 检查智能体是否可用
   */
  isAgentAvailable(agentId: string): boolean {
    const state = this.getCircuitState(agentId)
    return state !== CircuitState.OPEN
  }

  /**
   * 安排重试
   */
  scheduleRetry(task: Task, delayMs?: number): void {
    const attempt = task.retries + 1
    if (attempt > this.maxRetries) {
      this.emit('recovery:max-retries-exceeded', task.id)
      return
    }

    const delay = delayMs ?? this.getRetryDelay(attempt)

    if (!this.retryQueues.has(task.id)) {
      this.retryQueues.set(task.id, [])
    }

    setTimeout(() => {
      this.emit('recovery:retry', task.id, attempt)
    }, delay)
  }

  /**
   * 安排任务重分配
   */
  scheduleReassignment(task: Task, fromAgent: string, toAgent: string, delayMs = 1_000): void {
    setTimeout(() => {
      this.emit('recovery:reassign', task.id, fromAgent, toAgent)
    }, delayMs)
  }

  /**
   * 获取熔断器统计
   */
  getCircuitStats() {
    const stats: Record<string, any> = {}
    for (const [agentId, breaker] of this.circuitBreakers) {
      stats[agentId] = {
        state: breaker.state,
        failureCount: breaker.failureCount,
        successCount: breaker.successCount,
        lastFailureTime: breaker.lastFailureTime,
      }
    }
    return stats
  }

  /**
   * 重置熔断器
   */
  resetCircuitBreaker(agentId: string): void {
    const breaker = this.circuitBreakers.get(agentId)
    if (breaker) {
      breaker.state = CircuitState.CLOSED
      breaker.failureCount = 0
      breaker.successCount = 0
      breaker.openedAt = undefined
      this.emit('recovery:circuit-closed', agentId)
    }
  }

  /**
   * 清空所有状态
   */
  clear(): void {
    this.circuitBreakers.clear()
    this.retryQueues.clear()
  }
}
