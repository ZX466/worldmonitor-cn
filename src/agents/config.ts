/**
 * 多智能体系统 — 配置管理
 * 合并默认值 ← 环境变量 ← 运行时覆盖
 */

import type { MultiAgentConfig } from './types.js'
import { TaskPriority } from './types.js'

/* ------------------------------------------------------------------ */
/*  辅助: 安全的数字解析                                               */
/* ------------------------------------------------------------------ */

function envInt(key: string, fallback: number): number {
  const v = typeof process !== 'undefined' ? process.env[key] : undefined
  if (v === undefined || v === '') return fallback
  const n = Number.parseInt(v, 10)
  return Number.isFinite(n) ? n : fallback
}

function envBool(key: string, fallback: boolean): boolean {
  const v = typeof process !== 'undefined' ? process.env[key] : undefined
  if (v === undefined || v === '') return fallback
  return v === 'true' || v === '1'
}

function envStr<T extends string>(key: string, fallback: T): T {
  const v = typeof process !== 'undefined' ? process.env[key] : undefined
  return (v || fallback) as T
}

/* ------------------------------------------------------------------ */
/*  默认配置                                                           */
/* ------------------------------------------------------------------ */

const os = typeof process !== 'undefined' ? await import('node:os').catch(() => null) : null

const cpuCount = os?.cpus().length ?? 4

export const DEFAULT_CONFIG: MultiAgentConfig = {
  concurrency: {
    minAgents: envInt('AGENT_MIN_WORKERS', 2),
    maxAgents: envInt('AGENT_MAX_WORKERS', Math.max(cpuCount, 4)),
    defaultAgents: envInt('AGENT_DEFAULT_WORKERS', Math.min(cpuCount, 4)),
    autoScale: envBool('AGENT_AUTO_SCALE', true),
    scaleUpThreshold: envInt('AGENT_SCALE_UP_THRESHOLD', 80),
    scaleDownThreshold: envInt('AGENT_SCALE_DOWN_THRESHOLD', 20),
  },

  queue: {
    defaultPriority: TaskPriority.NORMAL,
    maxRetries: envInt('QUEUE_MAX_RETRIES', 3),
    retryDelayMs: envInt('QUEUE_RETRY_DELAY', 5_000),
    lockDurationMs: envInt('QUEUE_LOCK_DURATION', 30_000),
    lockRenewMs: envInt('QUEUE_LOCK_RENEW', 15_000),
    concurrencyPerWorker: envInt('QUEUE_CONCURRENCY_PER_WORKER', 1),
  },

  agents: {
    heartbeatIntervalMs: envInt('AGENT_HEARTBEAT_INTERVAL', 5_000),
    heartbeatTimeoutMs: envInt('AGENT_HEARTBEAT_TIMEOUT', 15_000),
    maxTaskDurationMs: envInt('AGENT_MAX_TASK_DURATION', 300_000), // 5 min
    resourceLimits: {
      maxMemoryMB: envInt('AGENT_MAX_MEMORY', 512),
      maxCPUPercent: envInt('AGENT_MAX_CPU', 90),
      maxTaskDurationMs: envInt('AGENT_MAX_TASK_DURATION', 300_000),
    },
  },

  scheduling: {
    strategy: envStr('AGENT_SCHEDULE_STRATEGY', 'least-loaded'),
    loadBalancing: {
      enabled: envBool('AGENT_LB_ENABLED', true),
      threshold: envInt('AGENT_LB_THRESHOLD', 80),
      rebalanceIntervalMs: envInt('AGENT_LB_REBALANCE_INTERVAL', 30_000),
    },
    resourceWeights: {
      cpu: 0.4,
      memory: 0.3,
      taskCount: 0.3,
    },
  },

  recovery: {
    maxRetries: envInt('RECOVERY_MAX_RETRIES', 3),
    retryDelayMs: envInt('RECOVERY_RETRY_DELAY', 5_000),
    backoffMultiplier: 2,
    circuitBreaker: {
      enabled: envBool('RECOVERY_CIRCUIT_BREAKER', true),
      failureThreshold: envInt('RECOVERY_CB_THRESHOLD', 5),
      resetTimeoutMs: envInt('RECOVERY_CB_RESET_TIMEOUT', 60_000),
    },
    taskReassignment: {
      enabled: envBool('RECOVERY_REASSIGNMENT', true),
      timeoutMs: envInt('RECOVERY_REASSIGNMENT_TIMEOUT', 10_000),
    },
  },

  monitoring: {
    enabled: envBool('MONITORING_ENABLED', true),
    metricsIntervalMs: envInt('MONITORING_METRICS_INTERVAL', 10_000),
    logLevel: envStr('MONITORING_LOG_LEVEL', 'info'),
  },
}

/* ------------------------------------------------------------------ */
/*  配置构建器                                                         */
/* ------------------------------------------------------------------ */

/**
 * 深度合并两个对象 — 用户覆盖只需提供差异部分
 */
function deepMerge<T extends object>(base: T, overrides: Partial<T>): T {
  const result = { ...base }
  for (const key of Object.keys(overrides) as (keyof T)[]) {
    const val = overrides[key]
    const baseVal = base[key]
    if (
      val !== null &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      baseVal !== null &&
      typeof baseVal === 'object' &&
      !Array.isArray(baseVal)
    ) {
      result[key] = deepMerge(baseVal as object, val as object) as T[keyof T]
    } else if (val !== undefined) {
      result[key] = val as T[keyof T]
    }
  }
  return result as T
}

/**
 * 创建最终配置: DEFAULT ← 用户覆盖
 */
export function createConfig(overrides: Partial<MultiAgentConfig> = {}): MultiAgentConfig {
  return deepMerge<MultiAgentConfig>(DEFAULT_CONFIG, overrides)
}
