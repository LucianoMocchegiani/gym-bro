import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  AccessAttemptResult,
  AccessProvider,
  CashMovementConcept,
  CashMovementKind,
  ContractStatus,
  ContractType,
  MemberStatus,
  PaymentMethod,
  PaymentStatus,
  PrismaClient,
  ReceiptConcept,
} from '@prisma/client';
import type { Prisma } from '@prisma/client';

const prisma = new PrismaClient();
const tenantSlug = 'pulso-fitness';
const seedKey = 'pulso-demo-ajuste-dic26-';
const note = 'DEMO: evento sintético; no corresponde a una marcación real.';
// Un ingreso ALLOWED desde acá cuenta como "vino el último mes".
const cutoff = new Date('2026-11-21T03:00:00.000Z');
const accessDays = [5, 12, 19];
const hours = [9, 13, 18];

const isCurrentContract = (
  contract: {
    status: ContractStatus;
    contractType: ContractType;
    startsAt: Date;
    endsAt: Date | null;
  },
  now: Date,
) =>
  contract.status === ContractStatus.ACTIVE &&
  contract.contractType === ContractType.MEMBER &&
  contract.startsAt <= now &&
  (!contract.endsAt || contract.endsAt >= now);

type Row = {
  id: string;
  name: string;
  status: MemberStatus;
  hasCurrentContract: boolean;
  hasRecentAccess: boolean;
};

// Deja exactamente 6 socios sin contrato vigente (2 bajas + 4 activos que
// siguen viniendo) y 2 sin ingresos desde el corte (las bajas).
function plan(rows: Row[]) {
  const withoutContract = rows.filter((row) => !row.hasCurrentContract);
  const nonActive = withoutContract.filter(
    (row) => row.status !== MemberStatus.ACTIVE,
  );
  const suspended = nonActive.find(
    (row) => row.status === MemberStatus.SUSPENDED,
  );
  const inactive = nonActive.find(
    (row) => row.status === MemberStatus.INACTIVE,
  );
  assert.ok(
    suspended && inactive,
    'Hace falta un socio SUSPENDED y otro INACTIVE sin contrato vigente.',
  );
  const bajas = [suspended, inactive];
  for (const baja of bajas) {
    assert.ok(
      !baja.hasRecentAccess,
      `${baja.name} tiene ingresos recientes; no sirve como baja.`,
    );
  }
  const activeWithoutContract = withoutContract.filter(
    (row) => row.status === MemberStatus.ACTIVE,
  );
  assert.ok(
    activeWithoutContract.length >= 4,
    'Hacen falta 4 activos sin contrato vigente que sigan viniendo.',
  );
  const keepNoContract = activeWithoutContract.slice(0, 4);
  const kept = new Set([...bajas, ...keepNoContract].map((row) => row.id));
  const toRenew = withoutContract.filter((row) => !kept.has(row.id));
  const needAccess = rows.filter(
    (row) => !bajas.includes(row) && !row.hasRecentAccess,
  );
  assert.equal(bajas.length + keepNoContract.length, 6);
  assert.equal(
    rows.filter((row) => !row.hasRecentAccess && !needAccess.includes(row))
      .length,
    2,
  );
  return { bajas, keepNoContract, toRenew, needAccess };
}

function buildAttempts(tenantId: string, rows: Row[], now: Date) {
  const attempts = rows.flatMap((row, index) =>
    accessDays
      .map(
        (day) =>
          new Date(
            Date.UTC(2026, 11, day, hours[(index + day) % hours.length]),
          ),
      )
      .filter((createdAt) => createdAt <= now)
      .map((createdAt) => ({
        tenantId,
        memberId: row.id,
        credentialRef: `${seedKey}${index + 1}:${createdAt.toISOString()}`,
        result: AccessAttemptResult.ALLOWED,
        reasonCode: 'ok_acceso_libre',
        scanMode: 'member_at_device',
        channel: 'zkteco',
        manualPass: false,
        note,
        createdAt,
      })),
  );
  assert.ok(attempts.length, 'No quedaron ingresos de diciembre para crear.');
  return attempts;
}

async function main() {
  const row = (
    id: string,
    status: MemberStatus,
    hasCurrentContract: boolean,
    hasRecentAccess: boolean,
  ): Row => ({ id, name: id, status, hasCurrentContract, hasRecentAccess });

  if (process.argv.includes('--self-test')) {
    const rows = [
      row('suspendido', MemberStatus.SUSPENDED, false, false),
      row('suspendido-2', MemberStatus.SUSPENDED, false, false),
      row('inactivo', MemberStatus.INACTIVE, false, false),
      ...['a1', 'a2', 'a3', 'a4', 'a5'].map((id) =>
        row(id, MemberStatus.ACTIVE, false, false),
      ),
      row('al-dia', MemberStatus.ACTIVE, true, true),
      row('al-dia-sin-venir', MemberStatus.ACTIVE, true, false),
    ];
    const planned = plan(rows);
    assert.deepEqual(
      planned.bajas.map((r) => r.id),
      ['suspendido', 'inactivo'],
    );
    assert.equal(planned.keepNoContract.length, 4);
    assert.deepEqual(planned.toRenew.map((r) => r.id).sort(), [
      'a5',
      'suspendido-2',
    ]);
    assert.ok(!planned.needAccess.some((r) => r.id === 'inactivo'));
    assert.ok(planned.needAccess.some((r) => r.id === 'al-dia-sin-venir'));
    const attempts = buildAttempts(
      'tenant-demo',
      planned.needAccess,
      new Date(Date.UTC(2026, 11, 21, 23)),
    );
    assert.equal(
      new Set(attempts.map((a) => a.credentialRef)).size,
      attempts.length,
    );
    console.log(
      `OK: 6 sin contrato vigente, 2 sin ingresos desde el corte, ${attempts.length} ingresos.`,
    );
    return;
  }

  const expectedDatabase = process.env.PULSO_SEED_EXPECT_DATABASE;
  if (!expectedDatabase)
    throw new Error('Definí PULSO_SEED_EXPECT_DATABASE=gymbro.');
  const planOnly = process.argv.includes('--plan');
  if (
    !planOnly &&
    process.env.PULSO_SEED_CONFIRM !== 'ADD_PULSO_AJUSTE_DIC26'
  ) {
    throw new Error(
      'Definí PULSO_SEED_CONFIRM=ADD_PULSO_AJUSTE_DIC26 para escribir.',
    );
  }

  const database = await prisma.$queryRaw<
    Array<{ name: string }>
  >`SELECT current_database() AS name`;
  if (database[0]?.name !== expectedDatabase) {
    throw new Error(
      `La conexión apunta a "${database[0]?.name}", no a la base confirmada "${expectedDatabase}".`,
    );
  }

  const now = new Date();
  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
    include: { settings: true },
  });
  if (!tenant) throw new Error(`No existe ${tenantSlug}; no se escribió nada.`);
  if (tenant.settings?.accessProvider !== AccessProvider.ZKTECO)
    throw new Error(
      'Pulso Fitness no está configurado para ZKTeco; no se escribió nada.',
    );
  const settings = tenant.settings;

  const [branch, staff, packs, members, existing] = await Promise.all([
    prisma.branch.findFirst({
      where: { tenantId: tenant.id, isDefault: true },
    }),
    prisma.staffUser.findFirst({
      where: { tenantId: tenant.id, active: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.pack.findMany({
      where: { tenantId: tenant.id },
      select: {
        id: true,
        name: true,
        price: true,
        components: { select: { serviceId: true, creditAmount: true } },
      },
    }),
    prisma.member.findMany({
      where: { tenantId: tenant.id },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        status: true,
        contracts: {
          orderBy: { startsAt: 'desc' },
          select: {
            packId: true,
            status: true,
            contractType: true,
            startsAt: true,
            endsAt: true,
          },
        },
        accessAttempts: {
          where: {
            result: AccessAttemptResult.ALLOWED,
            createdAt: { gte: cutoff },
          },
          select: { id: true },
          take: 1,
        },
      },
    }),
    prisma.transaction.count({
      where: { tenantId: tenant.id, idempotencyKey: { startsWith: seedKey } },
    }),
  ]);
  if (!branch || !staff)
    throw new Error(
      'Faltan sede principal o staff activo; no se escribió nada.',
    );
  if (existing)
    throw new Error(
      'Ya existe historial creado por este seed; no se escribió nada.',
    );

  const packById = new Map(packs.map((pack) => [pack.id, pack]));
  const rows: Row[] = members.map((member) => ({
    id: member.id,
    name: member.name,
    status: member.status,
    hasCurrentContract: member.contracts.some((c) => isCurrentContract(c, now)),
    hasRecentAccess: member.accessAttempts.length > 0,
  }));
  const planned = plan(rows);
  const packIdOf = new Map(
    members.map((member) => [member.id, member.contracts[0]?.packId ?? null]),
  );

  const todayDay = now.getUTCMonth() === 11 ? now.getUTCDate() : 31;
  const renewals = planned.toRenew.map((target, index) => {
    const packId = packIdOf.get(target.id);
    const pack = packId ? packById.get(packId) : undefined;
    assert.ok(pack, `Sin pack anterior para ${target.name}.`);
    const day = 1 + (index % Math.max(1, todayDay));
    const method = [
      PaymentMethod.CASH,
      PaymentMethod.TRANSFER,
      PaymentMethod.MP,
    ][index % 3];
    const discountBps =
      method === PaymentMethod.CASH
        ? settings.cashDiscountBps
        : method === PaymentMethod.TRANSFER
          ? settings.transferDiscountBps
          : 0;
    const amount = Math.round((pack.price * (10_000 - discountBps)) / 10_000);
    return {
      memberId: target.id,
      pack,
      day,
      method,
      discountBps,
      amount,
      startsAt: new Date(Date.UTC(2026, 11, day, 3)),
      endsAt: new Date(Date.UTC(2027, 0, day, 3)),
      transactionId: randomUUID(),
      itemId: randomUUID(),
      contractId: randomUUID(),
      receiptId: randomUUID(),
    };
  });
  const attempts = buildAttempts(tenant.id, planned.needAccess, now);
  const reactivated = planned.toRenew.filter(
    (target) => target.status !== MemberStatus.ACTIVE,
  );
  const after = {
    withoutContract: planned.bajas.length + planned.keepNoContract.length,
    withoutRecentAccess: planned.bajas.length,
  };

  if (planOnly) {
    console.log(
      JSON.stringify(
        {
          tenant: tenantSlug,
          members: rows.length,
          before: {
            withoutContract: rows.filter((r) => !r.hasCurrentContract).length,
            withoutRecentAccess: rows.filter((r) => !r.hasRecentAccess).length,
          },
          bajas: planned.bajas.map((r) => r.name),
          keepNoContract: planned.keepNoContract.map((r) => r.name),
          renewals: renewals.length,
          reactivated: reactivated.map((r) => r.name),
          accessAttempts: attempts.length,
          accessFor: planned.needAccess.map((r) => r.name),
          after,
          synthetic: true,
        },
        null,
        2,
      ),
    );
    return;
  }

  const transactionRows: Prisma.TransactionCreateManyInput[] = renewals.map(
    (renewal, index) => ({
      id: renewal.transactionId,
      tenantId: tenant.id,
      memberId: renewal.memberId,
      amount: renewal.amount,
      status: PaymentStatus.APPROVED,
      idempotencyKey: `${seedKey}payment-${index + 1}`,
      recordedByStaffId: staff.id,
      createdAt: renewal.startsAt,
      updatedAt: renewal.startsAt,
    }),
  );
  const itemRows: Prisma.TransactionItemCreateManyInput[] = renewals.map(
    (renewal, index) => ({
      id: renewal.itemId,
      tenantId: tenant.id,
      memberId: renewal.memberId,
      packId: renewal.pack.id,
      transactionId: renewal.transactionId,
      amount: renewal.amount,
      listAmount: renewal.discountBps ? renewal.pack.price : null,
      discountBps: renewal.discountBps,
      status: PaymentStatus.APPROVED,
      method: renewal.method,
      idempotencyKey: `${seedKey}item-${index + 1}`,
      createdAt: renewal.startsAt,
      updatedAt: renewal.startsAt,
    }),
  );
  const contractRows: Prisma.ContractCreateManyInput[] = renewals.map(
    (renewal) => ({
      id: renewal.contractId,
      tenantId: tenant.id,
      memberId: renewal.memberId,
      packId: renewal.pack.id,
      transactionItemId: renewal.itemId,
      contractType: ContractType.MEMBER,
      status: ContractStatus.ACTIVE,
      startsAt: renewal.startsAt,
      endsAt: renewal.endsAt,
      hasAccessLibre: renewal.pack.components.some(
        (component) => component.creditAmount === null,
      ),
      createdAt: renewal.startsAt,
      updatedAt: renewal.startsAt,
    }),
  );
  const balanceRows: Prisma.ContractCreditBalanceCreateManyInput[] =
    renewals.flatMap((renewal) =>
      renewal.pack.components
        .filter((component) => component.creditAmount !== null)
        .map((component) => ({
          contractId: renewal.contractId,
          serviceId: component.serviceId,
          initialAmount: component.creditAmount!,
          remaining: component.creditAmount!,
          expiresAt: renewal.endsAt,
        })),
    );
  const receipts: Prisma.ReceiptCreateManyInput[] = renewals.map((renewal) => ({
    id: renewal.receiptId,
    tenantId: tenant.id,
    transactionId: renewal.transactionId,
    memberId: renewal.memberId,
    number: 0,
    amount: renewal.amount,
    method: renewal.method,
    concept: ReceiptConcept.PACK_CONTRACT,
    description: `Demo diciembre: ${renewal.pack.name}`,
    createdAt: renewal.startsAt,
  }));
  const cashMovements: Prisma.CashMovementCreateManyInput[] = renewals.map(
    (renewal) => ({
      id: randomUUID(),
      tenantId: tenant.id,
      businessDate: new Date(Date.UTC(2026, 11, renewal.day)),
      transactionItemId: renewal.itemId,
      memberId: renewal.memberId,
      recordedByStaffId: staff.id,
      amount: renewal.amount,
      kind: CashMovementKind.INCOME,
      concept: CashMovementConcept.PACK_CONTRACT,
      createdAt: renewal.startsAt,
    }),
  );

  await prisma.$transaction(
    async (tx) => {
      const prior = await tx.transaction.count({
        where: {
          tenantId: tenant.id,
          idempotencyKey: { startsWith: seedKey },
        },
      });
      if (prior)
        throw new Error(
          'Ya existe historial creado por este seed; no se escribió nada.',
        );
      const reserved = await tx.$queryRaw<Array<{ first_number: number }>>`
        INSERT INTO receipt_sequences (tenant_id, next_number)
        VALUES (${tenant.id}::uuid, ${receipts.length + 1})
        ON CONFLICT (tenant_id)
        DO UPDATE SET next_number = receipt_sequences.next_number + ${receipts.length}
        RETURNING (next_number - ${receipts.length}) AS first_number
      `;
      const firstNumber = Number(reserved[0]?.first_number);
      if (!Number.isInteger(firstNumber) || firstNumber < 1)
        throw new Error('No se pudo reservar el rango de comprobantes.');
      receipts.forEach((receipt, index) => {
        receipt.number = firstNumber + index;
      });

      await tx.transaction.createMany({ data: transactionRows });
      await tx.transactionItem.createMany({ data: itemRows });
      await tx.contract.createMany({ data: contractRows });
      await tx.contractCreditBalance.createMany({ data: balanceRows });
      await tx.receipt.createMany({ data: receipts });
      await tx.cashMovement.createMany({ data: cashMovements });
      await tx.member.updateMany({
        where: { id: { in: reactivated.map((target) => target.id) } },
        data: { status: MemberStatus.ACTIVE },
      });
      await tx.accessAttempt.createMany({ data: attempts });
    },
    { maxWait: 10_000, timeout: 120_000 },
  );

  console.log(
    JSON.stringify(
      {
        tenant: tenantSlug,
        renewals: renewals.length,
        reactivated: reactivated.length,
        accessAttempts: attempts.length,
        after,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
