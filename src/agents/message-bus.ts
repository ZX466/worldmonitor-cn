/**
 * 多智能体系统 — 消息总线
 * 支持 P2P、Pub/Sub、RPC 通信模式
 */

import { EventEmitter } from 'node:events'
import type { Message, MessageType } from './types.js'

/* ------------------------------------------------------------------ */
/*  消息总线                                                           */
/* ------------------------------------------------------------------ */

export class MessageBus extends EventEmitter {
  private subscribers = new Map<string, Set<(msg: Message) => void>>()
  private rpcHandlers = new Map<string, (msg: Message) => Promise<unknown>>()
  private pendingRpcs = new Map<
    string,
    {
      resolve: (value: unknown) => void
      reject: (error: Error) => void
      timeout: NodeJS.Timeout
    }
  >()

  private messageIdCounter = 0

  /**
   * 发送点对点消息
   */
  send(from: string, to: string, type: MessageType, payload: unknown): Message {
    const msg: Message = {
      id: `msg_${Date.now()}_${++this.messageIdCounter}`,
      from,
      to,
      type,
      payload,
      timestamp: Date.now(),
    }

    this.emit('message:sent', msg)
    this.deliverMessage(msg)
    return msg
  }

  /**
   * 广播消息
   */
  broadcast(from: string, type: MessageType, payload: unknown): Message[] {
    const messages: Message[] = []
    const subscribers = this.subscribers.get(type) ?? new Set()

    for (const handler of subscribers) {
      const msg: Message = {
        id: `msg_${Date.now()}_${++this.messageIdCounter}`,
        from,
        to: 'broadcast',
        type,
        payload,
        timestamp: Date.now(),
      }

      this.emit('message:sent', msg)
      handler(msg)
      messages.push(msg)
    }

    return messages
  }

  /**
   * 订阅消息类型
   */
  subscribe(type: MessageType, handler: (msg: Message) => void): () => void {
    if (!this.subscribers.has(type)) {
      this.subscribers.set(type, new Set())
    }
    this.subscribers.get(type)!.add(handler)

    // 返回取消订阅函数
    return () => {
      this.subscribers.get(type)?.delete(handler)
    }
  }

  /**
   * 注册 RPC 处理器
   */
  registerRpc(type: MessageType, handler: (msg: Message) => Promise<unknown>): void {
    this.rpcHandlers.set(type, handler)
  }

  /**
   * 发送 RPC 请求
   */
  async rpc(
    from: string,
    to: string,
    type: MessageType,
    payload: unknown,
    timeoutMs = 30_000,
  ): Promise<unknown> {
    const msg: Message = {
      id: `rpc_${Date.now()}_${++this.messageIdCounter}`,
      from,
      to,
      type,
      payload,
      timestamp: Date.now(),
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRpcs.delete(msg.id)
        reject(new Error(`RPC timeout: ${type}`))
      }, timeoutMs)

      this.pendingRpcs.set(msg.id, { resolve, reject, timeout })
      this.emit('message:sent', msg)
      this.deliverMessage(msg)
    })
  }

  /**
   * 回复 RPC 请求
   */
  replyRpc(requestId: string, result: unknown): void {
    const pending = this.pendingRpcs.get(requestId)
    if (!pending) return

    clearTimeout(pending.timeout)
    this.pendingRpcs.delete(requestId)
    pending.resolve(result)
  }

  /**
   * RPC 错误回复
   */
  rejectRpc(requestId: string, error: Error): void {
    const pending = this.pendingRpcs.get(requestId)
    if (!pending) return

    clearTimeout(pending.timeout)
    this.pendingRpcs.delete(requestId)
    pending.reject(error)
  }

  /**
   * 内部: 投递消息
   */
  private deliverMessage(msg: Message): void {
    try {
      // 检查是否有 RPC 处理器
      const handler = this.rpcHandlers.get(msg.type)
      if (handler) {
        handler(msg)
          .then((result) => this.replyRpc(msg.id, result))
          .catch((error) => this.rejectRpc(msg.id, error))
        return
      }

      // 投递给订阅者
      const subscribers = this.subscribers.get(msg.type)
      if (subscribers) {
        for (const sub of subscribers) {
          try {
            sub(msg)
          } catch (err) {
            this.emit('message:error', err instanceof Error ? err : new Error(String(err)), msg)
          }
        }
      }

      this.emit('message:received', msg)
    } catch (err) {
      this.emit('message:error', err instanceof Error ? err : new Error(String(err)), msg)
    }
  }

  /**
   * 清空所有订阅
   */
  clear(): void {
    this.subscribers.clear()
    this.rpcHandlers.clear()
    this.pendingRpcs.forEach(({ timeout }) => clearTimeout(timeout))
    this.pendingRpcs.clear()
  }
}
