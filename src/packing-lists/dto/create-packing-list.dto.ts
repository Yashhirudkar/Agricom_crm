import {
  IsString,
  IsNumber,
  IsOptional,
  IsArray,
  IsBoolean,
  IsDateString,
  ValidateNested,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';

const toNumber = ({ value }: { value: unknown }) =>
  value === '' || value === null || value === undefined ? 0 : Number(value);

export class PackingListGoodsItemDto {
  @IsOptional()
  id?: string | number;

  @IsOptional()
  @IsNumber()
  @Transform(({ value }) =>
    value === '' || value === null || value === undefined
      ? undefined
      : Number(value),
  )
  shipmentId?: number;

  @IsOptional()
  @IsString()
  shipmentReference?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  shipmentReferences?: string[];

  @IsString()
  @IsOptional()
  marksAndNos: string;

  @IsString()
  @IsOptional()
  containerNo: string;

  @IsString()
  @IsOptional()
  noAndKindOfPackages: string;

  @IsString()
  @IsOptional()
  descriptionOfGoods: string;

  @IsNumber()
  @IsOptional()
  @Transform(toNumber)
  quantity: number;

  @IsString()
  @IsOptional()
  quantityUnit?: string;

  @IsNumber()
  @IsOptional()
  @Transform(toNumber)
  netWeight?: number;

  @IsNumber()
  @IsOptional()
  @Transform(toNumber)
  grossWeight?: number;

  @IsNumber()
  @IsOptional()
  @Transform(toNumber)
  tareWeight?: number;

  @IsString()
  @IsOptional()
  sealNo?: string;
}

export class CreatePackingListDto {
  @IsOptional()
  @IsNumber()
  companyId?: number;

  @IsOptional()
  @IsNumber()
  salesContractId?: number;

  @IsOptional()
  @IsNumber()
  shipmentId?: number;

  @IsOptional()
  @IsNumber()
  stuffingGroupId?: number;

  @IsOptional()
  @IsArray()
  shipmentIds?: number[];

  @IsOptional()
  @IsArray()
  stuffingIds?: number[];

  @IsOptional()
  @IsArray()
  executionGroupIds?: number[];

  @IsOptional()
  @IsNumber()
  purchaseContractId?: number;

  @IsOptional()
  @IsString()
  packingListNumber?: string;

  @IsOptional()
  @IsNumber()
  sequenceNumber?: number;

  @IsOptional()
  @IsDateString()
  packingListDate?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  exporterRef?: string;

  @IsOptional()
  @IsString()
  sellerOrderNo?: string;

  @IsOptional()
  @IsDateString()
  sellerOrderDate?: string;

  @IsOptional()
  @IsString()
  otherRef?: string;

  @IsOptional()
  @IsString()
  buyerOrderNo?: string;

  @IsOptional()
  @IsDateString()
  buyerOrderDate?: string;

  @IsOptional()
  sellerDetails?: any;

  @IsOptional()
  consigneeDetails?: any;

  @IsOptional()
  notifyPartyDetails?: any;

  @IsOptional()
  buyerOtherThanConsignee?: any;

  @IsOptional()
  @IsString()
  countryOfOrigin?: string;

  @IsOptional()
  @IsString()
  countryOfFinalDestination?: string;

  @IsOptional()
  @IsString()
  termsOfDeliveryPayment?: string;

  @IsOptional()
  @IsString()
  carriageBy?: string;

  @IsOptional()
  @IsString()
  placeOfReceiptByPreCarrier?: string;

  @IsOptional()
  @IsString()
  placeOfLoading?: string;

  @IsOptional()
  @IsString()
  placeOfUnloading?: string;

  @IsOptional()
  @IsString()
  finalDestination?: string;

  @IsOptional()
  @IsArray()
  truckNumbers?: string[];

  @IsOptional()
  @IsArray()
  containerNumbers?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PackingListGoodsItemDto)
  goodsItems?: PackingListGoodsItemDto[];

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsNumber()
  @Transform(toNumber)
  totalQuantity?: number;

  @IsOptional()
  @IsNumber()
  @Transform(toNumber)
  totalNetWeight?: number;

  @IsOptional()
  @IsNumber()
  @Transform(toNumber)
  totalGrossWeight?: number;

  @IsOptional()
  @IsString()
  totalPackages?: string;

  @IsOptional()
  @IsString()
  declaration?: string;

  @IsOptional()
  @IsString()
  signatureUrl?: string;

  @IsOptional()
  @IsString()
  stampUrl?: string;

  @IsOptional()
  @IsString()
  signatoryName?: string;

  @IsOptional()
  @IsString()
  signatoryDesignation?: string;

  @IsOptional()
  @IsString()
  remarks?: string;

  @IsOptional()
  metadata?: any;

  @IsOptional()
  @IsBoolean()
  overwrite?: boolean;

  @IsOptional()
  @IsNumber()
  id?: number;
}
