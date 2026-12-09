/**
 * AI 平面与交易网关之间的契约类型。
 * Agent 无数据库直连，所有读写均经 Gateway。
 */

export type ToolKind = 'READ' | 'WRITE_PROPOSAL';

export interface ToolDefinition {
  name: string;
  description: string;
  kind: ToolKind;
  /** JSON Schema 参数校验 */
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  /** 需要的权限（可选） */
  requiredScope?: string;
}

export interface ToolInvocation {
  name: string;
  arguments: Record<string, any>;
}

export interface ToolResult {
  ok: boolean;
  data?: any;
  error?: string;
  /** 写工具返回提案而非直接生效 */
  proposal?: {
    id: string;
    proposalNo: string;
    type: string;
    status: string;
    riskLevel: string;
    summary: string;
    oneTimeTicket: string;
    payload: any;
  };
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  toolCalls?: ToolInvocation[];
  proposalId?: string;
}

export interface AgentContext {
  tenantId: string;
  userId: string;
  sessionId: string;
  traceId?: string;
  scene?: string;
  /** 用户画像与偏好 */
  preferences?: Record<string, any>;
}

export interface AgentStep {
  node: string;
  thought: string;
  toolCalls: ToolInvocation[];
  toolResults: ToolResult[];
  createdAt: number;
}

export interface AgentRun {
  steps: AgentStep[];
  finalMessage: string;
  proposals: ToolResult['proposal'][];
  tokens: number;
  costMicro: number;
  latencyMs: number;
  model?: string;
  scene?: string;
}

/** SSE 事件类型 */
export type SseEventType =
  | 'start'
  | 'thought'
  | 'tool_call'
  | 'tool_result'
  | 'proposal'
  | 'token'
  | 'done'
  | 'error';

export interface SseEvent {
  type: SseEventType;
  data: any;
  timestamp: number;
}
