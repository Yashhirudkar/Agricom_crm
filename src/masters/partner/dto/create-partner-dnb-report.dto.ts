import {
  IsString,
  IsIn,
  IsNumber,
  Min,
  Max,
  IsInt,
  IsDateString,
  IsOptional,
  MaxLength,
  IsObject,
} from 'class-validator';
import { Transform } from 'class-transformer';

const toNullableOptionalTrimmedString = ({ value }: { value: unknown }) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  return value;
};

const toNullableOptionalNumber = ({ value }: { value: unknown }) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  return Number(value);
};

const toNullableOptionalJsonObject = ({ value }: { value: unknown }) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed
        : value;
    } catch {
      return value;
    }
  }
  return value;
};

export class CreatePartnerDnbReportDto {
  @IsOptional()
  @Transform(toNullableOptionalTrimmedString)
  @IsDateString()
  reportDate?: string | null;

  @IsOptional()
  @Transform(toNullableOptionalTrimmedString)
  @IsString()
  @IsIn(['LOW', 'MODERATE', 'HIGH'])
  riskFactor?: string | null;

  @IsOptional()
  @Transform(toNullableOptionalNumber)
  @IsNumber()
  @Min(0)
  creditLimit?: number | null;

  @IsOptional()
  @Transform(toNullableOptionalTrimmedString)
  @IsString()
  @MaxLength(50)
  failureScore?: string | null;

  @IsOptional()
  @Transform(toNullableOptionalNumber)
  @IsInt()
  @Min(0)
  @Max(100)
  paydex?: number | null;

  @IsOptional()
  @Transform(toNullableOptionalTrimmedString)
  @IsString()
  @MaxLength(50)
  dnbRating?: string | null;

  @IsOptional()
  @Transform(toNullableOptionalTrimmedString)
  @IsString()
  @IsIn(['MANUAL', 'DNB_API', 'IMPORT'])
  source?: string | null;

  @IsOptional()
  @Transform(toNullableOptionalNumber)
  @IsNumber()
  @Min(0)
  annualTurnover?: number | null;

  @IsOptional()
  @Transform(toNullableOptionalJsonObject)
  @IsObject()
  extractedData?: Record<string, any> | null;
}

export class UpdatePartnerDnbReportDto extends CreatePartnerDnbReportDto {}
