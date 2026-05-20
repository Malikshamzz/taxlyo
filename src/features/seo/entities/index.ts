import { businessTypeEntities } from './business-types';
import { deductionEntities } from './deductions';
import { stateEntities } from './states';
import { taxTermEntities } from './tax-terms';

export const seoEntities = [
  ...stateEntities,
  ...taxTermEntities,
  ...businessTypeEntities,
  ...deductionEntities,
];

export function getSeoEntity(entityId: string) {
  return seoEntities.find((entity) => entity.id === entityId);
}

export function getSeoEntities(entityIds: string[]) {
  return entityIds
    .map(getSeoEntity)
    .filter((entity): entity is NonNullable<ReturnType<typeof getSeoEntity>> => Boolean(entity));
}
