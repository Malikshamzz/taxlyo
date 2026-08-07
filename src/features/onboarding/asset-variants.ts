export type OnboardingAssetType =
  | 'primary_home'
  | 'second_home'
  | 'rental_property'
  | 'vehicle'
  | 'equipment'
  | 'land'
  | 'other';

export type AssetFieldVariant = 'vehicle' | 'property' | 'equipment' | 'general';

const PROPERTY_ASSET_TYPES: readonly OnboardingAssetType[] = [
  'primary_home',
  'second_home',
  'rental_property',
  'land',
];

const VEHICLE_ONLY_FIELDS = [
  'vehicleYear',
  'vehicleMake',
  'vehicleModel',
  'totalMilesDriven',
  'businessMilesDriven',
] as const;

const PROPERTY_ONLY_FIELDS = [
  'addressLine1',
  'addressLine2',
  'city',
  'stateCode',
  'zipCode',
] as const;

const EQUIPMENT_ONLY_FIELDS = [
  'depreciationMethod',
  'usefulLifeYears',
  'accumulatedDepreciationCents',
] as const;

export function getAssetFieldVariant(assetType: string | null | undefined): AssetFieldVariant {
  if (assetType === 'vehicle') return 'vehicle';
  if (assetType === 'equipment') return 'equipment';
  if (PROPERTY_ASSET_TYPES.includes(assetType as OnboardingAssetType)) return 'property';
  return 'general';
}

/**
 * Fields whose prior values would describe the wrong kind of asset after a
 * category change. Clearing them prevents vehicle mileage/depreciation data
 * from being accidentally used for a property, and vice versa.
 */
export function getFieldsToClearForAssetType(assetType: string): readonly string[] {
  const variant = getAssetFieldVariant(assetType);
  const clear = new Set<string>();

  if (variant !== 'vehicle') VEHICLE_ONLY_FIELDS.forEach((field) => clear.add(field));
  if (variant !== 'property') PROPERTY_ONLY_FIELDS.forEach((field) => clear.add(field));
  if (variant !== 'equipment') EQUIPMENT_ONLY_FIELDS.forEach((field) => clear.add(field));

  return [...clear];
}
