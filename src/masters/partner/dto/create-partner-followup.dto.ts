import {
  IsString,
  IsOptional,
  IsInt,
  IsDateString,
  IsNumber,
  Min,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePartnerFollowUpDto {
  @IsOptional()
  @IsInt()
  partnerId?: number;

  @IsDateString()
  followupDate: string;

  @IsString()
  communicationType: string; // Call, Email, WhatsApp, Meeting, Negotiation

  @IsOptional()
  @IsString()
  buyerRemark?: string;

  @IsOptional()
  @IsString()
  ourResponse?: string;

  @IsOptional()
  @IsDateString()
  nextFollowupDate?: string;

  @IsOptional()
  @IsString()
  priority?: string; // High, Medium, Low

  @IsOptional()
  @IsString()
  status?: string; // Pending, Waiting Response, Confirmed, Closed, Deal Finalized

  @IsOptional()
  @IsString()
  closureReason?: string;

  @IsOptional()
  @IsString()
  closureRemark?: string;

  @IsOptional()
  @IsString()
  enquiryId?: string;

  @IsOptional()
  @IsString()
  entityType?: string;

  @IsOptional()
  @IsInt()
  entityId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  freightAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  freightCurrency?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  containerCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  truckCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  wagonCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  vesselCount?: number;
}
