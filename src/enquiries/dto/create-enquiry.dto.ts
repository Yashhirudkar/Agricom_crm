import {
  IsInt,
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  IsDate,
  IsEnum,
  Min,
  MaxLength,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { TransportDetailDto } from './transport-detail.dto';
import {
  EnquiryPurity,
  EnquiryShipmentType,
  EnquiryShipmentMode,
} from '../enquiry.constants';

export class CreateEnquiryDto {
  @IsInt()
  partnerRoleId: number;

  @IsInt()
  partnerId: number;

  @IsInt()
  productId: number;

  @IsOptional()
  @IsInt()
  brokerRoleId?: number;

  @IsOptional()
  @IsInt()
  brokerId?: number;

  @Type(() => Date)
  @IsDate()
  enquiryDate: Date;

  @IsOptional()
  @IsString()
  originCountryId?: string;

  @IsOptional()
  @IsEnum(EnquiryShipmentMode)
  shipmentMode?: EnquiryShipmentMode;

  @IsOptional()
  @IsString()
  originPort?: string;

  @IsOptional()
  @IsString()
  destinationPort?: string;

  @IsOptional()
  @IsString()
  originState?: string;

  @IsOptional()
  @IsString()
  originCity?: string;

  @IsOptional()
  @IsString()
  destinationCountry?: string;

  @IsOptional()
  @IsString()
  destinationState?: string;

  @IsOptional()
  @IsString()
  destinationCity?: string;

  @IsOptional()
  @IsString()
  destinationPlace?: string;

  @IsOptional()
  @IsString()
  originZipCode?: string;

  @IsOptional()
  @IsString()
  destinationZipCode?: string;

  @IsOptional()
  @IsString()
  originStationCode?: string;

  @IsOptional()
  @IsString()
  destinationStationCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  bidCurrency?: string;

  @IsOptional()
  @IsEnum(EnquiryPurity)
  purity?: EnquiryPurity;

  @IsOptional()
  @IsInt()
  packingTypeId?: number;

  @IsOptional()
  @IsString()
  podPort?: string;

  @IsOptional()
  @IsEnum(EnquiryShipmentType)
  shipmentType?: EnquiryShipmentType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  quantity?: number;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  shipmentDate?: Date;

  @IsOptional()
  @IsNumber()
  @Min(0)
  buyingInterest?: number;

  @IsOptional()
  @IsInt({ message: 'Offer must be an integer' })
  @Min(0, { message: 'Offer must be greater than or equal to 0' })
  @Type(() => Number)
  offerAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  partnerAnnualTurnover?: number;

  @IsOptional()
  @IsBoolean()
  notifyGroup?: boolean;

  @IsOptional()
  @IsBoolean()
  potentialEnquiry?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  bidType?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  closureReason?: string;

  @IsOptional()
  @IsString()
  closureRemark?: string;

  @IsOptional()
  @IsInt()
  closedBy?: number;

  @IsOptional()
  closedAt?: any;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TransportDetailDto)
  transportDetails?: TransportDetailDto[];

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
