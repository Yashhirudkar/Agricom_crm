export interface EnquiryDestinationRoute {
  sequence?: number | null;
  destination?: string | null;
  destinationCountry?: string | null;
  destinationCity?: string | null;
  destinationPlace?: string | null;
  destinationZipCode?: string | null;
}

export interface EnquiryDestinationSource {
  destinationCountry?: string | null;
  destinationState?: string | null;
  destinationCity?: string | null;
  destinationPlace?: string | null;
  destinationPort?: string | null;
  podPort?: string | null;
  destinationZipCode?: string | null;
  transportDetails?: EnquiryDestinationRoute[] | null;
}

export type EnquiryDestinationField =
  | 'destinationCountry'
  | 'destinationState'
  | 'destinationCity'
  | 'destinationPlace'
  | 'destinationPort'
  | 'podPort'
  | 'destinationZipCode';

export interface EnquiryDestinationSnapshot {
  destination: string;
  country: string;
}

function clean(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function resolveEnquiryDestination(
  enquiry: EnquiryDestinationSource,
  explicitlyUpdatedFields: ReadonlySet<EnquiryDestinationField> = new Set(),
  preferUpdatedRoute = false,
): EnquiryDestinationSnapshot {
  const defaultRoute = Array.isArray(enquiry.transportDetails)
    ? [...enquiry.transportDetails].sort(
        (a, b) => Number(a.sequence ?? 1) - Number(b.sequence ?? 1),
      )[0]
    : null;
  const legacyDestination = clean(defaultRoute?.destination);
  const [legacyLocation, legacyZipCode] = legacyDestination.split(/\s+-\s+/);
  const legacyParts = (legacyLocation || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const parsedLegacy = {
    place:
      legacyParts.length >= 3 || legacyParts.length === 1
        ? legacyParts[0]
        : '',
    city:
      legacyParts.length >= 3
        ? legacyParts[1]
        : legacyParts.length === 2
          ? legacyParts[0]
          : '',
    country:
      legacyParts.length >= 2
        ? legacyParts.slice(2).join(', ') || legacyParts[1]
        : '',
    zipCode: clean(legacyZipCode),
  };
  const explicitlyBlank = (field: EnquiryDestinationField) =>
    explicitlyUpdatedFields.has(field) && !clean(enquiry[field]);
  const updatedRouteIsAuthoritative = preferUpdatedRoute && defaultRoute !== null;

  const country =
    explicitlyBlank('destinationCountry')
      ? ''
      : updatedRouteIsAuthoritative
        ? defaultRoute.destinationCountry !== undefined
          ? clean(defaultRoute.destinationCountry)
          : parsedLegacy.country
        : clean(enquiry.destinationCountry) ||
          clean(defaultRoute?.destinationCountry) ||
          parsedLegacy.country;
  const city =
    explicitlyBlank('destinationCity')
      ? ''
      : updatedRouteIsAuthoritative
        ? defaultRoute.destinationCity !== undefined
          ? clean(defaultRoute.destinationCity)
          : parsedLegacy.city
        : clean(enquiry.destinationCity) ||
          clean(defaultRoute?.destinationCity) ||
          parsedLegacy.city;
  const place =
    !clean(enquiry.destinationPlace) &&
    !clean(enquiry.destinationPort) &&
    !clean(enquiry.podPort) &&
    (explicitlyBlank('destinationPlace') ||
      explicitlyBlank('destinationPort') ||
      explicitlyBlank('podPort'))
      ? ''
      : updatedRouteIsAuthoritative &&
          defaultRoute.destinationPlace !== undefined
        ? clean(defaultRoute.destinationPlace)
        : updatedRouteIsAuthoritative
          ? defaultRoute.destinationPlace !== undefined
            ? clean(defaultRoute.destinationPlace)
            : parsedLegacy.place
          : clean(enquiry.destinationPlace) ||
            clean(enquiry.destinationPort) ||
            clean(enquiry.podPort) ||
            clean(defaultRoute?.destinationPlace) ||
            parsedLegacy.place;
  const zipCode =
    explicitlyBlank('destinationZipCode')
      ? ''
        : updatedRouteIsAuthoritative
          ? defaultRoute.destinationZipCode !== undefined
            ? clean(defaultRoute.destinationZipCode)
            : parsedLegacy.zipCode
          : clean(enquiry.destinationZipCode) ||
            clean(defaultRoute?.destinationZipCode) ||
            parsedLegacy.zipCode;
  const state = clean(enquiry.destinationState);
  const destinationParts = [country, state, city, place, zipCode].filter(Boolean);
  const destination =
    destinationParts.join(', ') ||
    (explicitlyUpdatedFields.size > 0 || updatedRouteIsAuthoritative
      ? ''
      : legacyDestination);

  return {
    destination,
    country,
  };
}
