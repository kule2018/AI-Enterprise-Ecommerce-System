import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { CartService } from './cart.service';

export class AddCartItemDto {
  skuId: string;
  quantity: number;
  selected?: boolean;
}

export class UpdateCartItemDto {
  quantity: number;
}

export class SelectCartItemDto {
  selected: boolean;
}

export class MergeCartDto {
  items: Array<{
    skuId: string;
    spuId?: string;
    quantity: number;
    selected: boolean;
    addedAt: number;
    productName: string;
    skuName: string;
    image: string | null;
    price: number;
    stock: number;
    available: boolean;
  }>;
}

@Controller('cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  async getCart(@CurrentUser() user: AuthUser) {
    return this.cartService.getCart(user.userId);
  }

  @Post('items')
  async add(@Body() dto: AddCartItemDto, @CurrentUser() user: AuthUser) {
    return this.cartService.addItem(
      user.userId,
      dto.skuId,
      dto.quantity,
      dto.selected ?? true,
    );
  }

  @Put('items/:skuId')
  async update(
    @Param('skuId') skuId: string,
    @Body() dto: UpdateCartItemDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.cartService.updateQuantity(user.userId, skuId, dto.quantity);
  }

  @Put('items/:skuId/selected')
  async select(
    @Param('skuId') skuId: string,
    @Body() dto: SelectCartItemDto,
    @CurrentUser() user: AuthUser,
  ) {
    await this.cartService.setSelected(user.userId, skuId, dto.selected);
    return { success: true };
  }

  @Put('selected')
  async selectAll(
    @Body() dto: SelectCartItemDto,
    @CurrentUser() user: AuthUser,
  ) {
    await this.cartService.setAllSelected(user.userId, dto.selected);
    return { success: true };
  }

  @Delete('items/:skuId')
  async remove(
    @Param('skuId') skuId: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.cartService.removeItem(user.userId, skuId);
    return { success: true };
  }

  @Delete()
  async clear(@CurrentUser() user: AuthUser) {
    await this.cartService.clear(user.userId);
    return { success: true };
  }

  @Post('validate')
  async validate(@CurrentUser() user: AuthUser) {
    return this.cartService.validateForCheckout(user.userId);
  }

  @Post('merge')
  async merge(@Body() dto: MergeCartDto, @CurrentUser() user: AuthUser) {
    return this.cartService.mergeCarts(user.userId, dto.items);
  }
}
