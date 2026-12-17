import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  AccessAttemptResult,
  AccessProvider,
  BillingPeriod,
  CashMovementConcept,
  CashMovementKind,
  ContractStatus,
  ContractType,
  DebitMandateStatus,
  MemberStatus,
  PaymentMethod,
  PaymentStatus,
  PrismaClient,
  ReceiptConcept,
} from '@prisma/client';
import type { Prisma } from '@prisma/client';

const prisma = new PrismaClient();
const tenantSlug = 'pulso-fitness';
const seedKey = 'pulso-demo-vencimientos-dic26-';
const people = [
  {
    name: 'Camila Roldán',
    email: 'pulso-vencimientos-01@example.invalid',
    paidOn: 20,
    dueOn: 20,
  },
  {
    name: 'Tomás Ibarra',
    email: 'pulso-vencimientos-02@example.invalid',
    paidOn: 23,
    dueOn: 23,
  },
] as const;
const dateAt = (month: number, day: number, hour = 15) =>
  new Date(Date.UTC(2026, month, day, hour));
const businessDate = (month: number, day: number) =>
  new Date(Date.UTC(2026, month, day));

function buildAccessRows(memberIds: string[]) {
  assert.equal(memberIds.length, people.length);
  return memberIds.flatMap((memberId, index) =>
    [
      [10, 25],
      [10, 28],
      [11, 2],
      [11, 9],
      [11, 15],
    ].map(([month, day]) => ({
      id: randomUUID(),
      memberId,
      result: AccessAttemptResult.ALLOWED,
      reasonCode: 'ok_acceso_libre',
      scanMode: 'member_at_device',
      channel: 'zkteco',
      credentialRef: `${seedKey}access-${index + 1}-${month}-${day}`,
      note: 'DEMO: evento sintético; no corresponde a una marcación real.',
      createdAt: dateAt(month, day),
    })),
  );
}

async function main() {
  if (process.argv.includes('--self-test')) {
    const rows = buildAccessRows(['member-1', 'member-2']);
    assert.equal(rows.length, 10);
    assert.equal(new Set(rows.map((row) => row.credentialRef)).size, 10);
    assert(rows.every((row) => row.note.startsWith('DEMO:')));
    assert.deepEqual(
      people.map(({ paidOn, dueOn }) => [paidOn, dueOn]),
      [
        [20, 20],
        [23, 23],
      ],
    );
    console.log('OK: 2 socios, vencimientos 20 y 23/12, 10 accesos DEMO.');
    return;
  }

  const expectedDatabase = process.env.PULSO_SEED_EXPECT_DATABASE;
  const planOnly = process.argv.includes('--plan');
  if (!expectedDatabase)
    throw new Error('Definí PULSO_SEED_EXPECT_DATABASE=gymbro.');
  if (
    !planOnly &&
    process.env.PULSO_SEED_CONFIRM !== 'ADD_PULSO_VENCIMIENTOS_DIC26'
  ) {
    throw new Error(
      'Definí PULSO_SEED_CONFIRM=ADD_PULSO_VENCIMIENTOS_DIC26 para escribir.',
    );
  }

  const database = await prisma.$queryRaw<
    Array<{ name: string }>
  >`SELECT current_database() AS name`;
  if (database[0]?.name !== expectedDatabase) {
    throw new Error(
      `La conexión apunta a "${database[0]?.name}", no a "${expectedDatabase}".`,
    );
  }
  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
  });
  if (!tenant) throw new Error(`No existe ${tenantSlug}; no se escribió nada.`);

  const [
    branch,
    staff,
    pack,
    settings,
    sequence,
    existingIdentities,
    existingMembers,
    existingTransactions,
    existingAccesses,
  ] = await Promise.all([
    prisma.branch.findFirst({
      where: { tenantId: tenant.id, isDefault: true },
    }),
    prisma.staffUser.findFirst({
      where: { tenantId: tenant.id, active: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.pack.findFirst({
      where: { tenantId: tenant.id, name: 'Pase Libre', active: true },
    }),
    prisma.tenantSettings.findUnique({ where: { tenantId: tenant.id } }),
    prisma.receiptSequence.findUnique({ where: { tenantId: tenant.id } }),
    prisma.identity.findMany({
      where: { email: { in: people.map((person) => person.email) } },
      select: { email: true },
    }),
    prisma.member.findMany({
      where: {
        tenantId: tenant.id,
        email: { in: people.map((person) => person.email) },
      },
      select: { id: true },
    }),
    prisma.transaction.findFirst({
      where: { tenantId: tenant.id, idempotencyKey: { startsWith: seedKey } },
      select: { id: true },
    }),
    prisma.accessAttempt.findFirst({
      where: { tenantId: tenant.id, credentialRef: { startsWith: seedKey } },
      select: { id: true },
    }),
  ]);
  if (!branch || !staff || !sequence || !settings) {
    throw new Error(
      'Faltan sede principal, staff activo, ajustes o secuencia de comprobantes; no se escribió nada.',
    );
  }
  if (!pack || pack.billingPeriod !== BillingPeriod.MONTHLY) {
    throw new Error(
      'No existe un pack mensual activo "Pase Libre"; no se escribió nada.',
    );
  }
  if (settings.accessProvider !== AccessProvider.ZKTECO) {
    throw new Error(
      'Pulso no tiene ZKTeco configurado; no se crearán registros de ese canal.',
    );
  }
  if (
    existingIdentities.length ||
    existingMembers.length ||
    existingTransactions ||
    existingAccesses
  ) {
    throw new Error(
      'Ya existen identidades, socios o registros de esta carga; no se escribió nada.',
    );
  }

  const memberRows = people.map((person) => ({
    id: randomUUID(),
    identityId: randomUUID(),
    ...person,
    createdAt: dateAt(10, person.paidOn),
  }));
  const paidEvents = memberRows.map((member) => {
    const itemId = randomUUID();
    const transactionId = randomUUID();
    const startsAt = dateAt(10, member.paidOn);
    const endsAt = dateAt(11, member.dueOn);
    const discountBps = settings.cashDiscountBps;
    const listAmount = pack.price;
    const amount = Math.round((listAmount * (10_000 - discountBps)) / 10_000);
    return {
      member,
      itemId,
      transactionId,
      startsAt,
      endsAt,
      listAmount,
      discountBps,
      amount,
    };
  });
  const accessRows = buildAccessRows(memberRows.map((member) => member.id)).map(
    (row) => ({
      ...row,
      tenantId: tenant.id,
    }),
  );
  const receiptRows = paidEvents.map((event, index) => ({
    id: randomUUID(),
    tenantId: tenant.id,
    transactionId: event.transactionId,
    memberId: event.member.id,
    number: sequence.nextNumber + index,
    amount: event.amount,
    method: PaymentMethod.CASH,
    concept: ReceiptConcept.PACK_CONTRACT,
    description: 'Demo noviembre: Pase Libre',
    createdAt: event.startsAt,
  }));
  const transactionRows = paidEvents.map((event, index) => ({
    id: event.transactionId,
    tenantId: tenant.id,
    memberId: event.member.id,
    amount: event.amount,
    status: PaymentStatus.APPROVED,
    idempotencyKey: `${seedKey}payment-${index + 1}`,
    recordedByStaffId: staff.id,
    createdAt: event.startsAt,
    updatedAt: event.startsAt,
  }));
  const itemRows = paidEvents.map((event, index) => ({
    id: event.itemId,
    tenantId: tenant.id,
    memberId: event.member.id,
    packId: pack.id,
    transactionId: event.transactionId,
    amount: event.amount,
    listAmount: event.listAmount,
    discountBps: event.discountBps,
    status: PaymentStatus.APPROVED,
    method: PaymentMethod.CASH,
    idempotencyKey: `${seedKey}item-${index + 1}`,
    createdAt: event.startsAt,
    updatedAt: event.startsAt,
  }));
  const contractRows = paidEvents.map((event) => ({
    id: randomUUID(),
    tenantId: tenant.id,
    memberId: event.member.id,
    packId: pack.id,
    transactionItemId: event.itemId,
    contractType: ContractType.MEMBER,
    status: ContractStatus.ACTIVE,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    hasAccessLibre: true,
    createdAt: event.startsAt,
    updatedAt: event.startsAt,
  }));
  const cashMovementRows: Prisma.CashMovementCreateManyInput[] = paidEvents.map(
    (event) => ({
      id: randomUUID(),
      tenantId: tenant.id,
      businessDate: businessDate(10, event.member.paidOn),
      transactionItemId: event.itemId,
      memberId: event.member.id,
      recordedByStaffId: staff.id,
      amount: event.amount,
      kind: CashMovementKind.INCOME,
      concept: CashMovementConcept.PACK_CONTRACT,
      createdAt: event.startsAt,
    }),
  );
  const mandateRows = paidEvents.map((event) => ({
    id: randomUUID(),
    tenantId: tenant.id,
    memberId: event.member.id,
    packId: pack.id,
    enrolledTransactionItemId: event.itemId,
    status: DebitMandateStatus.FAILED,
    attemptCount: 1,
    lastError:
      'DEMO: fallo sintético; no hubo intento de cobro en Mercado Pago.',
    nextChargeOn: businessDate(11, event.member.dueOn),
    enrolledByStaffId: staff.id,
    createdAt: event.startsAt,
    updatedAt: event.startsAt,
  }));

  if (planOnly) {
    console.log(
      JSON.stringify(
        {
          tenant: tenantSlug,
          period: '2026-11-20..2026-12-17',
          newMembers: memberRows.length,
          novemberPayments: paidEvents.length,
          accessAttempts: accessRows.length,
          zktecoRequired: true,
          monthlyPack: pack.name,
          dueDates: paidEvents.map(
            ({ member }) => `2026-12-${String(member.dueOn).padStart(2, '0')}`,
          ),
          failedMandates: mandateRows.length,
          fakeMercadoPagoCharges: 0,
          chargedTotal: paidEvents.reduce(
            (sum, event) => sum + event.amount,
            0,
          ),
        },
        null,
        2,
      ),
    );
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      const reserved = await tx.$queryRaw<Array<{ first_number: number }>>`
      INSERT INTO receipt_sequences (tenant_id, next_number)
      VALUES (${tenant.id}::uuid, ${paidEvents.length + 1})
      ON CONFLICT (tenant_id)
      DO UPDATE SET next_number = receipt_sequences.next_number + ${paidEvents.length}
      RETURNING (next_number - ${paidEvents.length}) AS first_number
    `;
      const firstNumber = Number(reserved[0]?.first_number);
      if (!Number.isInteger(firstNumber) || firstNumber < 1)
        throw new Error('No se pudo reservar el rango de comprobantes.');
      receiptRows.forEach((receipt, index) => {
        receipt.number = firstNumber + index;
      });

      await tx.identity.createMany({
        data: memberRows.map(({ identityId, name, email, createdAt }) => ({
          id: identityId,
          name,
          email,
          createdAt,
          updatedAt: createdAt,
        })),
      });
      await tx.member.createMany({
        data: memberRows.map((member) => ({
          id: member.id,
          tenantId: tenant.id,
          identityId: member.identityId,
          name: member.name,
          email: member.email,
          status: MemberStatus.ACTIVE,
          branchId: branch.id,
          createdAt: member.createdAt,
          updatedAt: member.createdAt,
        })),
      });
      await tx.transaction.createMany({ data: transactionRows });
      await tx.transactionItem.createMany({ data: itemRows });
      await tx.contract.createMany({ data: contractRows });
      await tx.receipt.createMany({ data: receiptRows });
      await tx.cashMovement.createMany({ data: cashMovementRows });
      await tx.debitMandate.createMany({ data: mandateRows });
      await tx.accessAttempt.createMany({ data: accessRows });
    },
    { maxWait: 10_000, timeout: 120_000 },
  );

  console.log(
    JSON.stringify(
      {
        tenant: tenantSlug,
        newMembers: memberRows.length,
        novemberPayments: paidEvents.length,
        accessAttempts: accessRows.length,
        failedMandates: mandateRows.length,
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
