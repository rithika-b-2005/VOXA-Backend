import {
  IsNumber,
  IsOptional,
  IsString,
  IsBoolean,
  IsDateString,
  IsIn,
  Min,
} from 'class-validator';

export class CreateBudgetDto {
  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsString()
  @IsIn(['WEEKLY', 'MONTHLY', 'YEARLY'])
  period?: string = 'MONTHLY';

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsBoolean()
  alertAt50?: boolean = true;

  @IsOptional()
  @IsBoolean()
  alertAt80?: boolean = true;

  @IsOptional()
  @IsBoolean()
  alertAt100?: boolean = true;
}
