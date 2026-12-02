import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, fn, col } from 'sequelize';
import { Country } from './country.model';
import { Port } from '../port/port.model';
import { DestinationLocation } from './destination-location.model';
import { RailwayStation } from './railway-station.model';
import { ContractTransportLocation } from './contract-transport-location.model';

@Injectable()
export class CountryService {
  constructor(
    @InjectModel(Country)
    private readonly countryModel: typeof Country,
    @InjectModel(Port)
    private readonly portModel: typeof Port,
    @InjectModel(DestinationLocation)
    private readonly destinationLocationModel: typeof DestinationLocation,
    @InjectModel(RailwayStation)
    private readonly railwayStationModel: typeof RailwayStation,
    @InjectModel(ContractTransportLocation)
    private readonly contractTransportLocationModel: typeof ContractTransportLocation,
  ) {}

  async findAll(query: {
    search?: string;
    isActive?: string | boolean;
    limit?: number;
  }) {
    const where: any = {};

    if (query.isActive !== undefined) {
      where.isActive = String(query.isActive) === 'true';
    }

    if (query.search) {
      const q = `%${query.search.trim().toLowerCase()}%`;
      where[Op.or] = [
        { name: { [Op.iLike]: q } },
        { iso2Code: { [Op.iLike]: q } },
        { iso3Code: { [Op.iLike]: q } },
      ];
    }

    const limit = query.limit ? Number(query.limit) : 300;

    const countries = await this.countryModel.findAll({
      where,
      order: [['name', 'ASC']],
      limit,
    });

    // Safely get port counts per country
    const portCounts = (await this.portModel.findAll({
      attributes: ['countryId', [fn('COUNT', col('id')), 'count']],
      group: ['countryId'],
      raw: true,
    })) as any[];

    const countsMap = new Map<number, number>();
    for (const pc of portCounts) {
      if (pc.countryId) {
        countsMap.set(Number(pc.countryId), Number(pc.count || 0));
      }
    }

    return countries.map((c: any) => {
      const json = c.toJSON();
      return {
        ...json,
        country_name: json.name,
        country_code: json.iso2Code,
        portsCount: countsMap.get(c.id) || 0,
      };
    });
  }

  async getPortLocationOptions() {
    const [ports, customLocations] = await Promise.all([
      this.portModel.findAll({
        where: { isActive: true },
        attributes: ['id', 'countryId', 'cityName', 'portName', 'portType'],
        include: [
          {
            model: Country,
            as: 'country',
            attributes: ['id', 'name'],
            where: { isActive: true },
            required: true,
          },
        ],
        order: [
          [{ model: Country, as: 'country' }, 'name', 'ASC'],
          ['cityName', 'ASC'],
          ['portName', 'ASC'],
        ],
      }),
      this.destinationLocationModel.findAll({
        attributes: ['id', 'countryId', 'cityName', 'placeName'],
        include: [
          {
            model: Country,
            as: 'country',
            attributes: ['id', 'name'],
            where: { isActive: true },
            required: true,
          },
        ],
        order: [
          [{ model: Country, as: 'country' }, 'name', 'ASC'],
          ['cityName', 'ASC'],
          ['placeName', 'ASC'],
        ],
      }),
    ]);

    return {
      data: [
        ...ports.map((port) => ({
          id: port.id,
          countryId: port.countryId,
          countryName: port.country.name,
          cityName: port.cityName,
          portName: port.portName,
          portType: port.portType,
        })),
        ...customLocations.map((location) => ({
          id: `custom-${location.id}`,
          countryId: location.countryId,
          countryName: location.country.name,
          cityName: location.cityName,
          portName: location.placeName,
          portType: 'CUSTOM',
        })),
      ],
    };
  }

  async createDestinationLocation(data: {
    countryName: string;
    cityName: string;
    placeName?: string;
  }) {
    const countryName = (data.countryName || '').trim();
    const cityName = (data.cityName || '').trim();
    const placeName = (data.placeName || '').trim();

    if (!countryName) throw new BadRequestException('countryName is required');
    if (!cityName) throw new BadRequestException('cityName is required');
    if (cityName.length > 150)
      throw new BadRequestException('City name too long (max 150 chars)');
    if (placeName.length > 150)
      throw new BadRequestException('Place name too long (max 150 chars)');
    if (data.placeName !== undefined && !placeName)
      throw new BadRequestException('placeName cannot be empty');

    const country = await this.countryModel.findOne({
      where: { name: { [Op.iLike]: countryName } },
    });
    if (!country) {
      throw new BadRequestException(`Country "${countryName}" was not found`);
    }

    const existing = await this.destinationLocationModel.findOne({
      where: {
        countryId: country.id,
        cityName: { [Op.iLike]: cityName },
        ...(placeName ? { placeName: { [Op.iLike]: placeName } } : {}),
      },
    });
    if (existing) return existing;

    return this.destinationLocationModel.create({
      countryId: country.id,
      cityName,
      placeName: placeName || null,
    });
  }

  async getRailwayStations(countryName: string) {
    const name = (countryName || '').trim();
    if (!name) throw new BadRequestException('countryName is required');

    const country = await this.countryModel.findOne({
      where: { name: { [Op.iLike]: name }, isActive: true },
    });
    if (!country) {
      throw new BadRequestException(`Country "${name}" was not found`);
    }

    const stations = await this.railwayStationModel.findAll({
      where: { countryId: country.id },
      order: [['stationName', 'ASC']],
    });
    return { data: stations };
  }

  async createRailwayStation(data: {
    countryName: string;
    stationName: string;
    stationCode: string;
  }) {
    const countryName = (data.countryName || '').trim();
    const stationName = (data.stationName || '').trim();
    const stationCode = (data.stationCode || '').trim().toUpperCase();

    if (!countryName) throw new BadRequestException('countryName is required');
    if (!stationName) throw new BadRequestException('stationName is required');
    if (!stationCode) throw new BadRequestException('stationCode is required');
    if (stationName.length > 150)
      throw new BadRequestException('Station name too long (max 150 chars)');
    if (stationCode.length > 30)
      throw new BadRequestException('Station code too long (max 30 chars)');

    const country = await this.countryModel.findOne({
      where: { name: { [Op.iLike]: countryName }, isActive: true },
    });
    if (!country) {
      throw new BadRequestException(`Country "${countryName}" was not found`);
    }

    const existing = await this.railwayStationModel.findOne({
      where: {
        countryId: country.id,
        stationCode: { [Op.iLike]: stationCode },
      },
    });
    if (existing) {
      if (existing.stationName.toLowerCase() !== stationName.toLowerCase()) {
        throw new BadRequestException(
          `Station code "${stationCode}" is already used by ${existing.stationName}`,
        );
      }
      return existing;
    }

    return this.railwayStationModel.create({
      countryId: country.id,
      stationName,
      stationCode,
    });
  }

  async getContractTransportLocations(
    countryName: string,
    transportMode: string,
  ) {
    const name = (countryName || '').trim();
    const mode = (transportMode || '').trim().toLowerCase();
    if (!name) throw new BadRequestException('countryName is required');
    if (!['sea', 'road', 'bulk', 'rail', 'air'].includes(mode)) {
      throw new BadRequestException('Unsupported transport mode');
    }

    const country = await this.countryModel.findOne({
      where: { name: { [Op.iLike]: name }, isActive: true },
    });
    if (!country) {
      throw new BadRequestException(`Country "${name}" was not found`);
    }

    const locations = await this.contractTransportLocationModel.findAll({
      where: { countryId: country.id, transportMode: mode },
      order: [['locationName', 'ASC']],
    });
    return { data: locations };
  }

  async createContractTransportLocation(data: {
    countryName: string;
    transportMode: string;
    locationName: string;
  }) {
    const countryName = (data.countryName || '').trim();
    const transportMode = (data.transportMode || '').trim().toLowerCase();
    const locationName = (data.locationName || '').trim();

    if (!countryName) throw new BadRequestException('countryName is required');
    if (!['sea', 'road', 'bulk', 'rail', 'air'].includes(transportMode)) {
      throw new BadRequestException('Unsupported transport mode');
    }
    if (!locationName) throw new BadRequestException('locationName is required');
    if (locationName.length > 255) {
      throw new BadRequestException('Location name too long (max 255 chars)');
    }

    const country = await this.countryModel.findOne({
      where: { name: { [Op.iLike]: countryName }, isActive: true },
    });
    if (!country) {
      throw new BadRequestException(`Country "${countryName}" was not found`);
    }

    const existing = await this.contractTransportLocationModel.findOne({
      where: {
        countryId: country.id,
        transportMode,
        locationName: { [Op.iLike]: locationName },
      },
    });
    if (existing) return existing;

    return this.contractTransportLocationModel.create({
      countryId: country.id,
      transportMode,
      locationName,
    });
  }

  async findOne(id: number) {
    const country = await this.countryModel.findByPk(id, {
      include: [
        {
          model: Port,
          as: 'ports',
        },
      ],
    });

    if (!country) {
      throw new NotFoundException(`Country with ID ${id} not found`);
    }

    const json = country.toJSON();
    return {
      ...json,
      country_name: json.name,
      country_code: json.iso2Code,
    };
  }

  async create(data: {
    name: string;
    iso2Code?: string;
    iso3Code?: string;
    phoneCode?: string;
  }) {
    const existing = await this.countryModel.findOne({
      where: {
        [Op.or]: [
          { name: { [Op.iLike]: data.name.trim() } },
          ...(data.iso2Code
            ? [{ iso2Code: { [Op.iLike]: data.iso2Code.trim() } }]
            : []),
        ],
      },
    });

    if (existing) {
      return existing;
    }

    const iso2 = (data.iso2Code || data.name.slice(0, 2)).toUpperCase();
    const iso3 = (data.iso3Code || data.name.slice(0, 3)).toUpperCase();

    return await this.countryModel.create({
      name: data.name.trim(),
      iso2Code: iso2,
      iso3Code: iso3,
      phoneCode: data.phoneCode || null,
      isActive: true,
    });
  }

  async remove(id: number) {
    const country = await this.countryModel.findByPk(id);
    if (!country) {
      throw new NotFoundException(`Country with ID ${id} not found`);
    }

    // Validation: Cannot delete Country having Ports
    const portsCount = await this.portModel.count({ where: { countryId: id } });
    if (portsCount > 0) {
      throw new BadRequestException(
        `Cannot delete Country "${country.name}" because it has ${portsCount} associated port(s). Remove the ports first.`,
      );
    }

    await country.destroy();
    return {
      success: true,
      message: `Country "${country.name}" deleted successfully`,
    };
  }
}
