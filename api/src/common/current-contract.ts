import { ContractStatus, ContractType, Prisma } from '@prisma/client';

/**
 * Contrato vigente en `now`: la definición que usan la puerta, el filtro de
 * afiliados y el conteo de reportes.
 */
export function currentContractWhere(now: Date): Prisma.ContractWhereInput {
  return {
    status: ContractStatus.ACTIVE,
    contractType: ContractType.MEMBER,
    startsAt: { lte: now },
    OR: [{ endsAt: null }, { endsAt: { gte: now } }],
  };
}
