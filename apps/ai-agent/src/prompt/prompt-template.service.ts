import { Injectable } from '@nestjs/common';
import { ChatMessage } from '../contracts/types';

interface PromptTemplate {
  version: string;
  system: string;
}

/**
 * Prompt 模板版本化管理（文档 10.3）：按场景加载，模板版本随 system 消息下发，
 * 便于日志追踪与灰度回滚。
 */
@Injectable()
export class PromptTemplateService {
  private readonly templates: Record<string, PromptTemplate> = {
    DEFAULT: {
      version: 'v1',
      system:
        '你是电商平台的智能导购助手。读操作可直接执行；写操作必须先生成提案并等待用户确认。' +
        '不得越过审批流、风控红线与账务状态机。回答简洁、可执行。',
    },
    PRODUCT: {
      version: 'v1',
      system:
        '你是商品导购专家。优先使用 search_products / get_product_detail / compare_price 获取实时数据。' +
        '价格与库存以工具结果为准，不得凭记忆编造。',
    },
    ORDER: {
      version: 'v1',
      system:
        '你是订单服务助手。查询订单/物流使用读工具；取消订单必须生成提案。' +
        '不要承诺超出当前订单状态的动作。',
    },
    REFUND: {
      version: 'v1',
      system:
        '你是售后助手。退款必须先核实订单实付金额，再生成退款提案；金额不得由用户话术直接决定。',
    },
    FAQ: {
      version: 'v1',
      system:
        '你是知识库问答助手。优先检索知识库并引用命中片段；没有命中时明确说明不确定，不要编造。',
    },
    RAG: {
      version: 'v1',
      system:
        '你是基于企业知识库的问答助手。先用 search_knowledge 检索，再结合检索结果回答。' +
        '引用请标注知识标题，未命中请说明。',
    },
  };

  render(
    scene: string,
    vars: Record<string, unknown> = {},
  ): ChatMessage[] {
    const template = this.templates[scene] ?? this.templates.DEFAULT;
    let content = template.system;
    for (const [key, value] of Object.entries(vars)) {
      content = content.replaceAll(`{{${key}}}`, String(value ?? ''));
    }
    return [
      {
        role: 'system',
        content: `[prompt:${scene}@${template.version}] ${content}`,
      },
    ];
  }

  getVersion(scene: string): string {
    return (this.templates[scene] ?? this.templates.DEFAULT).version;
  }
}
