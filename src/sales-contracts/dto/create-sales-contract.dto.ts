import {
  IsString,
  IsNotEmpty,
  IsInt,
  IsOptional,
  IsDateString,
  IsNumber,
  Min,
  ValidateNested,
  IsArray,
  IsBoolean,
  Matches,
  IsObject,
  IsIn,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { TransportDetailDto } from '../../enquiries/dto/transport-detail.dto';

export class CreateSalesContractItemDto {
  @IsOptional()
  @IsInt()
  id?: number;

  @IsNotEmpty()
  @IsInt()
  productId: number;

  @IsOptional()
  @IsString()
  origin?: string;

  @IsString()
  @IsNotEmpty()
  quality?: string;

  @IsOptional()
  @IsString()
  marking?: string;

  @IsNotEmpty()
  @IsNumber()
  @Min(0.001)
  quantity: number;

  @IsOptional()
  @IsNumber()
  @Min(0.001)
  qtyPerCount?: number;

  @IsOptional()
  @IsNumber()
  unitCount?: number;

  @IsOptional()
  @IsString()
  containerType?: string;

  @IsOptional()
  @IsNumber()
  tolerancePercentage?: number;

  @IsOptional()
  @IsString()
  quantityDescription?: string;

  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  unitPrice: number;

  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  amount: number;

  @IsNotEmpty()
  @IsInt()
  bagTypeId: number;

  @IsNotEmpty()
  @IsInt()
  packingTypeId: number;

  @IsOptional()
  @IsInt()
  bagSpecificationId?: number;

  @IsOptional()
  @IsString()
  remarks?: string;
}

export class CreateSalesContractShipmentDto {
  @IsOptional()
  @IsInt()
  id?: number;

  @IsNotEmpty()
  @IsDateString()
  shipmentDate: string;

  @IsNotEmpty()
  @IsNumber()
  @Min(0.001)
  quantity: number;

  @IsOptional()
  @IsInt()
  noOfContainers?: number;

  @IsOptional()
  @IsNumber()
  ratePerMt?: number;

  @IsOptional()
  @IsNumber()
  purchaseRate?: number;

  @IsOptional()
  @IsNumber()
  forex?: number;

  @IsOptional()
  @IsNumber()
  freight?: number;

  @IsOptional()
  @IsString()
  freightCurrency?: string;

  @IsOptional()
  @IsString()
  freightDescription?: string;

  @IsOptional()
  @IsString()
  freightAllocationStatus?: string;

  @IsOptional()
  @IsString()
  remarks?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  shipmentNo?: number;

  @IsOptional()
  @IsString()
  status?: string;
}

export class CreateSalesContractDocumentDto {
  @IsOptional()
  @IsInt()
  id?: number;

  @IsNotEmpty()
  @IsInt()
  tradeDocumentId: number;

  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  @IsOptional()
  @IsString()
  remarks?: string;
}

export class CreateSalesContractDto {
  @IsOptional()
  @IsString()
  enquiryId?: string;

  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{4}-\d{4}$/, {
    message: 'financialYear must be in YYYY-YYYY format',
  })
  financialYear: string;

  @IsOptional()
  @IsString()
  contractNumber?: string;

  @IsNotEmpty()
  @IsDateString()
  contractDate: string;

  @IsOptional()
  @IsString()
  contractType?: string;

  @IsNotEmpty()
  @IsInt()
  buyerId: number;

  @IsOptional()
  @IsInt()
  sellerId?: number;

  @IsOptional()
  @IsInt()
  brokerId?: number;

  @IsOptional()
  @IsBoolean()
  brokerSignatureRequired?: boolean;

  @IsOptional()
  @IsString()
  currencyCode?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalQuantity?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalAmount?: number;

  @IsOptional()
  @IsInt()
  shipmentTypeId?: number;

  @IsOptional()
  @IsInt()
  paymentTermId?: number;

  @IsOptional()
  @IsString()
  originCountry?: string;

  @IsOptional()
  @IsString()
  destinationCountry?: string;

  @IsOptional()
  @IsIn(['enquiry', 'select'])
  destinationSelectionMode?: string;

  @IsOptional()
  @IsString()
  enquiryDestination?: string;

  @IsOptional()
  @IsString()
  portOfLoading?: string;

  @IsOptional()
  @IsString()
  portOfDischarge?: string;

  // Multi-Modal Transport Routing & Logistics Configuration
  @IsOptional()
  @IsString()
  transportMode?: string;

  @IsOptional()
  @IsString()
  containerType?: string;

  @IsOptional()
  @IsNumber()
  tolerancePercentage?: number;

  @IsOptional()
  @IsString()
  originTransportMode?: string;

  @IsOptional()
  @IsString()
  destinationTransportMode?: string;

  @IsOptional()
  @IsString()
  originLocationName?: string;

  @IsOptional()
  @IsString()
  originStationCode?: string;

  @IsOptional()
  @IsString()
  destinationLocationName?: string;

  @IsOptional()
  @IsString()
  remarks?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  terms?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  otherConditions?: string[];

  @IsOptional()
  disputeResolution?: any;

  @IsOptional()
  forceMajeure?: any;

  // Contract Acceptance
  @IsOptional()
  @IsString()
  sellerCompanyName?: string;

  @IsOptional()
  @IsString()
  sellerAuthorizedSignatory?: string;

  @IsOptional()
  @IsString()
  sellerSignature?: string;

  @IsOptional()
  @IsString()
  sellerCompanySeal?: string;

  @IsOptional()
  @IsString()
  buyerCompanyName?: string;

  @IsOptional()
  @IsString()
  buyerAuthorizedSignatory?: string;

  @IsOptional()
  @IsString()
  buyerSignature?: string;

  @IsOptional()
  @IsString()
  buyerCompanySeal?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsObject()
  printOverrides?: any;

  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null || value === undefined
      ? null
      : Number(value),
  )
  @IsInt()
  domesticBankId?: number | null;

  @IsOptional()
  @IsObject()
  bankDetails?: Record<string, unknown>;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSalesContractItemDto)
  items: CreateSalesContractItemDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSalesContractShipmentDto)
  shipments: CreateSalesContractShipmentDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSalesContractDocumentDto)
  documents: CreateSalesContractDocumentDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TransportDetailDto)
  transportDetails?: TransportDetailDto[];
}
