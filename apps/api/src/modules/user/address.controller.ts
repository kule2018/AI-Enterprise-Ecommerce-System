import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Address } from '../../database/entities/user.address.entity';
import { CurrentUser } from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';

export class CreateAddressDto {
  receiverName: string;
  receiverPhone: string;
  province: string;
  city: string;
  district: string;
  detailAddress: string;
  tag?: string;
  isDefault?: boolean;
}

export class UpdateAddressDto extends CreateAddressDto {}

@Controller('addresses')
export class AddressController {
  constructor(
    @InjectRepository(Address) private readonly addressRepo: Repository<Address>,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.addressRepo.find({
      where: { userId: user.userId },
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });
  }

  @Post()
  async create(
    @Body() dto: CreateAddressDto,
    @CurrentUser() user: AuthUser,
  ) {
    if (dto.isDefault) {
      await this.addressRepo.update({ userId: user.userId }, { isDefault: false });
    }
    return this.addressRepo.save(
      this.addressRepo.create({
        ...dto,
        tenantId: user.tenantId,
        userId: user.userId,
        tag: dto.tag ?? null,
        isDefault: dto.isDefault ?? false,
      }),
    );
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAddressDto,
    @CurrentUser() user: AuthUser,
  ) {
    const address = await this.addressRepo.findOne({
      where: { id, userId: user.userId },
    });
    if (!address) throw new Error('地址不存在');
    if (dto.isDefault) {
      await this.addressRepo.update({ userId: user.userId }, { isDefault: false });
    }
    Object.assign(address, dto);
    return this.addressRepo.save(address);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    await this.addressRepo.delete({ id, userId: user.userId });
    return { success: true };
  }
}
