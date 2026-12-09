import { BadRequestException } from '@nestjs/common';
import {
  ORDER_TRANSITIONS,
  OrderStatus,
} from '../../common/constants/enums';

/**
 * 订单状态机（文档 6.2 / 6.4）。
 * 落地约束 #2：订单/库存/支付状态变更只能由状态机驱动，禁止绕过。
 */
export class OrderStateMachine {
  static canTransition(from: OrderStatus, to: OrderStatus): boolean {
    const allowed = ORDER_TRANSITIONS[from] ?? [];
    return allowed.includes(to);
  }

  static assertTransition(from: OrderStatus, to: OrderStatus): void {
    if (from === to) {
      throw new BadRequestException(`订单已处于 ${to} 状态`);
    }
    if (!this.canTransition(from, to)) {
      throw new BadRequestException(
        `非法的订单状态流转: ${from} -> ${to}，允许的目标状态: ${(ORDER_TRANSITIONS[from] ?? []).join(', ') || '无'}`,
      );
    }
  }

  static nextStates(from: OrderStatus): OrderStatus[] {
    return ORDER_TRANSITIONS[from] ?? [];
  }

  /** 是否为终态 */
  static isFinal(status: OrderStatus): boolean {
    return (ORDER_TRANSITIONS[status] ?? []).length === 0;
  }
}
