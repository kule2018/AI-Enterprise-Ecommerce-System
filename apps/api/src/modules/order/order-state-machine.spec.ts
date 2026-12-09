import { BadRequestException } from '@nestjs/common';
import { OrderStatus } from '../../common/constants/enums';
import { OrderStateMachine } from './order-state-machine';

describe('订单状态机（文档 6.2：状态变更只能由状态机驱动）', () => {
  it('允许的主链路流转', () => {
    expect(OrderStateMachine.canTransition(OrderStatus.PENDING_PAYMENT, OrderStatus.PAID)).toBe(true);
    expect(OrderStateMachine.canTransition(OrderStatus.PAID, OrderStatus.PENDING_FULFILLMENT)).toBe(true);
    expect(OrderStateMachine.canTransition(OrderStatus.PENDING_FULFILLMENT, OrderStatus.FULFILLED)).toBe(true);
    expect(OrderStateMachine.canTransition(OrderStatus.FULFILLED, OrderStatus.SHIPPED)).toBe(true);
    expect(OrderStateMachine.canTransition(OrderStatus.SHIPPED, OrderStatus.RECEIVED)).toBe(true);
    expect(OrderStateMachine.canTransition(OrderStatus.RECEIVED, OrderStatus.COMPLETED)).toBe(true);
  });

  it('拒绝跨状态跳跃', () => {
    expect(OrderStateMachine.canTransition(OrderStatus.PENDING_PAYMENT, OrderStatus.COMPLETED)).toBe(false);
    expect(OrderStateMachine.canTransition(OrderStatus.PAID, OrderStatus.SHIPPED)).toBe(false);
    expect(OrderStateMachine.canTransition(OrderStatus.CANCELLED, OrderStatus.PAID)).toBe(false);
  });

  it('assertTransition 对非法流转抛 400', () => {
    expect(() =>
      OrderStateMachine.assertTransition(OrderStatus.PENDING_PAYMENT, OrderStatus.COMPLETED),
    ).toThrow(BadRequestException);
    expect(() =>
      OrderStateMachine.assertTransition(OrderStatus.PAID, OrderStatus.PAID),
    ).toThrow(/已处于/);
  });

  it('终态识别正确', () => {
    expect(OrderStateMachine.isFinal(OrderStatus.CANCELLED)).toBe(true);
    expect(OrderStateMachine.isFinal(OrderStatus.CLOSED)).toBe(true);
    expect(OrderStateMachine.isFinal(OrderStatus.REFUNDED)).toBe(true);
    expect(OrderStateMachine.isFinal(OrderStatus.PAID)).toBe(false);
  });

  it('nextStates 返回允许的下一状态集合', () => {
    expect(OrderStateMachine.nextStates(OrderStatus.PENDING_PAYMENT)).toEqual([
      OrderStatus.PAID,
      OrderStatus.CANCELLED,
      OrderStatus.CLOSED,
    ]);
  });
});
