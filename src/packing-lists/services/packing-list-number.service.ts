import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { PackingListSequence } from '../models/packing-list-sequence.model';
import { PackingList } from '../models/packing-list.model';
import { Transaction } from 'sequelize';

export interface IPackingListNumberGenerator {
  previewNextNumber(
    companyId: number | null,
    contractNumber: string,
    manualSequence?: number | string,
  ): Promise<{
    packingListNumber: string;
    sequenceNumber: number;
    prefix: string;
    isManualFirstSequence: boolean;
  }>;

  consumeNextNumber(
    companyId: number | null,
    contractNumber: string,
    explicitSequence?: number | null,
    transaction?: Transaction,
  ): Promise<{ packingListNumber: string; sequenceNumber: number }>;

  setInitialSequence(
    companyId: number | null,
    sequence: number,
    prefix?: string,
  ): Promise<PackingListSequence>;
}

@Injectable()
export class PackingListNumberService implements IPackingListNumberGenerator {
  private readonly logger = new Logger(PackingListNumberService.name);
  private readonly DEFAULT_PREFIX = 'PL';
  private readonly DEFAULT_PADDING = 3;

  constructor(
    @InjectModel(PackingListSequence)
    private readonly sequenceModel: typeof PackingListSequence,
    @InjectModel(PackingList)
    private readonly packingListModel: typeof PackingList,
  ) {}

  private sanitizeContractNumber(contractNumber: string): string {
    if (!contractNumber) return 'SC000000';
    return contractNumber.trim().replace(/\s+/g, '');
  }

  private padSequence(
    sequence: number,
    paddingLength: number = this.DEFAULT_PADDING,
  ): string {
    const s = String(Math.max(1, sequence));
    return s.padStart(paddingLength, '0');
  }

  /**
   * Builds the formatted packing list string: Prefix - PaddedSequence - ContractNumber
   * e.g. PL-030-SC250001
   */
  public formatPackingListNumber(
    prefix: string,
    sequence: number,
    contractNumber: string,
    paddingLength: number = this.DEFAULT_PADDING,
  ): string {
    const cleanPrefix = (prefix || this.DEFAULT_PREFIX).toUpperCase().trim();
    const paddedSeq = this.padSequence(sequence, paddingLength);
    const cleanContract = this.sanitizeContractNumber(contractNumber);
    return `${cleanPrefix}-${paddedSeq}-${cleanContract}`;
  }

  async previewNextNumber(
    companyId: number | null,
    contractNumber: string,
    manualSequence?: number | string,
  ): Promise<{
    packingListNumber: string;
    sequenceNumber: number;
    prefix: string;
    isManualFirstSequence: boolean;
  }> {
    const prefix = this.DEFAULT_PREFIX;
    const cleanContract = this.sanitizeContractNumber(contractNumber);

    if (
      manualSequence !== undefined &&
      manualSequence !== null &&
      manualSequence !== ''
    ) {
      const parsed = parseInt(String(manualSequence), 10);
      if (!isNaN(parsed) && parsed > 0) {
        return {
          packingListNumber: this.formatPackingListNumber(
            prefix,
            parsed,
            cleanContract,
          ),
          sequenceNumber: parsed,
          prefix,
          isManualFirstSequence: true,
        };
      }
    }

    const whereClause: any = { prefix };
    if (companyId) {
      whereClause.companyId = companyId;
    }

    const seqRecord = await this.sequenceModel.findOne({ where: whereClause });
    let nextSeq = 1;
    let isManualFirstSequence = false;

    if (seqRecord && seqRecord.currentSequence > 0) {
      nextSeq = seqRecord.currentSequence + 1;
    } else {
      const maxPl = await this.packingListModel.findOne({
        where: companyId ? { companyId } : {},
        order: [['sequenceNumber', 'DESC']],
      });

      if (maxPl && maxPl.sequenceNumber > 0) {
        nextSeq = maxPl.sequenceNumber + 1;
      } else {
        nextSeq = 30;
        isManualFirstSequence = true;
      }
    }

    return {
      packingListNumber: this.formatPackingListNumber(
        prefix,
        nextSeq,
        cleanContract,
      ),
      sequenceNumber: nextSeq,
      prefix,
      isManualFirstSequence,
    };
  }

  async consumeNextNumber(
    companyId: number | null,
    contractNumber: string,
    explicitSequence?: number | null,
    transaction?: Transaction,
  ): Promise<{ packingListNumber: string; sequenceNumber: number }> {
    const prefix = this.DEFAULT_PREFIX;
    const cleanContract = this.sanitizeContractNumber(contractNumber);
    const txOpt = transaction ? { transaction } : {};
    const txLockOpt = transaction
      ? { transaction, lock: transaction.LOCK.UPDATE }
      : {};

    let chosenSeq: number;

    const whereClause: any = { prefix };
    if (companyId) {
      whereClause.companyId = companyId;
    } else {
      whereClause.companyId = null;
    }

    let seqRecord = await this.sequenceModel.findOne({
      where: whereClause,
      ...txLockOpt,
    });

    if (explicitSequence && explicitSequence > 0) {
      chosenSeq = explicitSequence;
      if (!seqRecord) {
        seqRecord = await this.sequenceModel.create(
          {
            companyId,
            prefix,
            currentSequence: chosenSeq,
            paddingLength: this.DEFAULT_PADDING,
          },
          txOpt,
        );
      } else if (chosenSeq >= seqRecord.currentSequence) {
        seqRecord.currentSequence = chosenSeq;
        await seqRecord.save(txOpt);
      }
    } else {
      if (!seqRecord) {
        const maxPl = await this.packingListModel.findOne({
          where: companyId ? { companyId } : {},
          order: [['sequenceNumber', 'DESC']],
          ...txOpt,
        });
        const startingSeq =
          maxPl && maxPl.sequenceNumber > 0 ? maxPl.sequenceNumber : 29;
        chosenSeq = startingSeq + 1;

        seqRecord = await this.sequenceModel.create(
          {
            companyId,
            prefix,
            currentSequence: chosenSeq,
            paddingLength: this.DEFAULT_PADDING,
          },
          txOpt,
        );
      } else {
        chosenSeq = seqRecord.currentSequence + 1;
        seqRecord.currentSequence = chosenSeq;
        await seqRecord.save(txOpt);
      }
    }

    const packingListNumber = this.formatPackingListNumber(
      prefix,
      chosenSeq,
      cleanContract,
      seqRecord.paddingLength || this.DEFAULT_PADDING,
    );

    return {
      packingListNumber,
      sequenceNumber: chosenSeq,
    };
  }

  async setInitialSequence(
    companyId: number | null,
    sequence: number,
    prefix: string = this.DEFAULT_PREFIX,
  ): Promise<PackingListSequence> {
    const whereClause: any = { prefix };
    if (companyId) {
      whereClause.companyId = companyId;
    } else {
      whereClause.companyId = null;
    }

    let record = await this.sequenceModel.findOne({ where: whereClause });
    if (!record) {
      record = await this.sequenceModel.create({
        companyId,
        prefix,
        currentSequence: Math.max(0, sequence - 1),
        paddingLength: this.DEFAULT_PADDING,
      });
    } else {
      record.currentSequence = Math.max(0, sequence - 1);
      await record.save();
    }
    return record;
  }
}
