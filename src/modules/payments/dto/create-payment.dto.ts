import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Min } from 'class-validator';

export class CreatePaymentDto {
  @ApiProperty()
  @IsString()
  merchantId!: string;

  @ApiProperty()
  @IsString()
  idempotencyKey!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  amount!: number;

  @ApiProperty()
  @IsString()
  currency!: string;
}
