/**
 * 多智能体并行处理系统 — 核心类型定义
 * Multi-Agent Parallel Processing System — Core Type Definitions
 */

/* ------------------------------------------------------------------ */
/*  任务 (Task)                                                        */
/* ------------------------------------------------------------------ */

export enum TaskType {
  DATA_FETCH = 'data_fetch',
  DATA_PROCESS = 'data_process',
  ML_INFERENCE = 'ml_inference',
  REPORT_GENERATE = 'report_generate',
  GEO_COMPUTE = 'geo_compute',
  CUSTOM = 'custom',
}

export enum TaskStatus {
  PENDING = 'pending',
  ASSIGNED = 'assigned',
  RUNNING = 'running',
  COMPLETED = 'completed',
  FAILED = 'failed',
  RETRYING = 'retrying',
  CANCELLED = 'cancelled',
}

export enum TaskPriority {
  LOWEST = 0,
  LOW = 2,
  NORMAL = 5,
  HIGH = 7,
  CRITICAL = 10,
}

export interface TaskMetadata {
  /** 超时时间 (ms) */
  timeout: number
  /** 标签 */
  tags: string[]
  /** 依赖任务 ID 列表 */
  dependencies: string[]
}

export interface Task<TPayload = Record<string, unknown>> {
  id: string
  type: TaskType
  priority: TaskPriority
  payload: TPayload
  status: TaskStatus
  agentId?: string
  retries: number
  maxRetries: number
  createdAt: number
  startedAt?: number
  completedAt?: number
  result?: unknown
  error?: string
  metadata: TaskMetadata
}

export interface TaskSubmitOptions<TPayload = Record<string, unknown>> {
  type: TaskType
  payload: TPayload
  priority?: TaskPriority
  maxRetries?: number
  timeout?: number
  tags?: string[]
  dependencies?: string[]
}

/* ------------------------------------------------------------------ */
/*  智能体 (Agent)                                                     */
/* ------------------------------------------------------------------ */

export enum AgentType {
  DATA_FETCHER = 'data_fetcher',
  DATA_PROCESSOR = 'data_processor',
  ML_INFERENCE = 'ml_inference',
  REPORT_GENERATOR = 'report_generator',
  GEO_COMPUTE = 'geo_compute',
  GENERAL = 'general',
}

export enum AgentStatus {
  IDLE = 'idle',
  BUSY = 'busy',
  ERROR = 'error',
  TERMINATED = 'terminated',
  STARTING = 'starting',
}

export interface AgentResourceLimit {
  /** 最大内存 (MB) */
  maxMemoryMB: number
  /** 最大 CPU 百分比 */
  maxCPUPercent: number
  /** 单任务最大执行时长 (ms) */
  maxTaskDurationMs: number
}

export interface AgentMetricsSnapshot {
  tasksCompleted: number
  tasksFailed: number
  avgDurationMs: number
  currentMemoryMB: number
  currentCPUPercent: number
  uptime: number
  lastHeartbeat: number
}

export interface AgentInfo {
  id: string
  type: AgentType
  status: AgentStatus
  capabilities: string[]
  resourceLimit: AgentResourceLimit
  metrics: AgentMetricsSnapshot
  currentTaskId?: string
}

/* ------------------------------------------------------------------ */
/*  消息 (Message)                                                     */
/* ------------------------------------------------------------------ */

export enum MessageType {
  TASK_ASSIGN = 'task_assign',
  TASK_COMPLETE = 'task_complete',
  TASK_FAILED = 'task_failed',
  TASK_PROGRESS = 'task_progress',
  TASK_CANCEL = 'task_cancel',
  STATE_UPDATE = 'state_update',
  HEARTBEAT = 'heartbeat',
  HEARTBEAT_ACK = 'heartbeat_ack',
  RESOURCE_REPORT = 'resource_report',
  SHUTDOWN = 'shutdown',
  CUSTOM = 'custom',
}

export interface Message<TPayload = unknown> {
  id: string
  from: string
  to: string
  type: MessageType
  payload: TPayload
  timestamp: number
}

/** Worker→主线程: 任务完成 */
export interface TaskCompletePayload {
  taskId: string
  result: unknown
  durationMs: number
}

/** Worker→主线程: 任务失败 */
export interface TaskFailedPayload {
  taskId: string
  error: string
  stack?: string
  retryable: boolean
}

/** Worker→主线程: 进度报告 */
export interface TaskProgressPayload {
  taskId: string
  progress: number // 0-100
  message?: string
}

/** Worker→主线程: 资源报告 */
export interface ResourceReportPayload {
  memoryMB: number
  cpuPercent: number
  heapUsedMB: number
}

/* ------------------------------------------------------------------ */
/*  调度 (Scheduling)                                                  */
/* ------------------------------------------------------------------ */

export type SchedulingStrategy =
  | 'round-robin'
  | 'least-loaded'
  | 'capability-match'
  | 'priority-based'

export interface SchedulingPolicy {
  strategy: SchedulingStrategy
  loadBalancing: {
    enabled: boolean
    /** 负载阈值 (%) — 超过此值触发重新平衡 */
    threshold: number
    /** 重新平衡间隔 (ms) */
    rebalanceIntervalMs: number
  }
  resourceWeights: {
    cpu: number
    memory: number
    taskCount: number
  }
}

/* ------------------------------------------------------------------ */
/*  故障恢复 (Recovery)                                                */
/* ------------------------------------------------------------------ */

export interface RecoveryPolicy {
  maxRetries: number
  /** 初始重试延迟 (ms) */
  retryDelayMs: number
  /** 指数退避倍数 */
  backoffMultiplier: number
  circuitBreaker: {
    enabled: boolean
    /** 连续失败次数阈值 */
    failureThreshold: number
    /** 熔断器重置超时 (ms) */
    resetTimeoutMs: number
  }
  taskReassignment: {
    enabled: boolean
    /** 等待原智能体恢复的超时 (ms) */
    timeoutMs: number
  }
}

/* ------------------------------------------------------------------ */
/*  配置 (Configuration)                                               */
/* ------------------------------------------------------------------ */

export interface MultiAgentConfig {
  concurrency: {
    minAgents: number
    maxAgents: number
    defaultAgents: number
    autoScale: boolean
    scaleUpThreshold: number
    scaleDownThreshold: number
  }

  queue: {
    defaultPriority: TaskPriority
    maxRetries: number
    retryDelayMs: number
    /** 任务锁定时间 (ms) */
    lockDurationMs: number
    /** 锁续期时间 (ms) */
    lockRenewMs: number
    /** 最大并发任务数 / Worker */
    concurrencyPerWorker: number
  }

  agents: {
    heartbeatIntervalMs: number
    heartbeatTimeoutMs: number
    maxTaskDurationMs: number
    resourceLimits: AgentResourceLimit
  }

  scheduling: SchedulingPolicy

  recovery: RecoveryPolicy

  monitoring: {
    enabled: boolean
    /** 指标采集间隔 (ms) */
    metricsIntervalMs: number
    logLevel: 'debug' | 'info' | 'warn' | 'error'
  }
}

/* ------------------------------------------------------------------ */
/*  事件 (Events) — 用于监控层                                         */
/* ------------------------------------------------------------------ */

export interface AgentSystemEvents {
  'task:submitted': (task: Task) => void
  'task:assigned': (task: Task, agentId: string) => void
  'task:started': (task: Task) => void
  'task:progress': (taskId: string, progress: number) => void
  'task:completed': (task: Task) => void
  'task:failed': (task: Task, error: string) => void
  'task:retrying': (task: Task, attempt: number) => void
  'task:cancelled': (task: Task) => void

  'agent:started': (agent: AgentInfo) => void
  'agent:idle': (agentId: string) => void
  'agent:busy': (agentId: string, taskId: string) => void
  'agent:error': (agentId: string, error: string) => void
  'agent:terminated': (agentId: string, reason: string) => void
  'agent:heartbeat': (agentId: string) => void
  'agent:heartbeat-timeout': (agentId: string) => void

  'pool:scaled-up': (newCount: number) => void
  'pool:scaled-down': (newCount: number) => void

  'circuit:open': (agentId: string) => void
  'circuit:half-open': (agentId: string) => void
  'circuit:closed': (agentId: string) => void
}
