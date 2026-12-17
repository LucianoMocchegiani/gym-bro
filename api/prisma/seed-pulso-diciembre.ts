import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  CashMovementConcept,
  CashMovementKind,
  ContractStatus,
  ContractType,
  ExpenseMethod,
  ExpenseNature,
  MemberStatus,
  PaymentMethod,
  PaymentStatus,
  PrismaClient,
  ReceiptConcept,
  ReservationCoverage,
  ReservationStatus,
  SessionStatus,
} from '@prisma/client';
import type { Prisma } from '@prisma/client';

const prisma = new PrismaClient();
const tenantSlug = 'pulso-fitness';
const days = (count: number, span: number) =>
  Array.from(
    { length: count },
    (_, index) => 1 + Math.floor((index * (span - 1)) / (count - 1)),
  );
const newNames = [
  'Agustina Márquez',
  'Pedro Soria',
  'Malena Duarte',
  'Ramiro Benítez',
  'Josefina Luna',
  'Dante Cabrera',
  'Pilar Roldán',
  'Emiliano Vázquez',
  'Mora Funes',
  'Valentino Acuña',
  'Lola Peralta',
  'Bautista Correa',
  'Renata Paredes',
  'Franco Domínguez',
  'Clara Ibáñez',
  'Tobías Ríos',
  'Maia Quiroga',
  'Julián Ferreyra',
  'Alina Giménez',
  'Ciro Molina',
];
const packNames = {
  libre: 'Pase Libre',
  funcional: 'Funcional 8',
  yoga: 'Yoga 8',
  combo: 'Combo Activo',
} as const;
const packCounts = { libre: 16, funcional: 11, yoga: 11, combo: 10 } as const;
const packPrices = {
  libre: 50_000,
  funcional: 40_000,
  yoga: 50_000,
  combo: 70_000,
} as const;
const discountBps = 760;
const dateAt = (day: number, hour = 15) =>
  new Date(Date.UTC(2026, 11, day, hour));
const businessDate = (day: number) => new Date(Date.UTC(2026, 11, day));

type PackKey = keyof typeof packNames;
type Event = {
  memberId: string;
  newMemberIndex: number | null;
  pack: PackKey;
  day: number;
  method: PaymentMethod;
  amount: number;
  discountBps: number;
  id: string;
  itemId: string;
  contractId: string;
  refunded: boolean;
};

function buildEvents(existingMemberIds: string[]) {
  assert.equal(newNames.length, 20);
  assert.equal(existingMemberIds.length, 28);
  const newDays = days(newNames.length, 17);
  const oldDays = days(existingMemberIds.length, 17);
  const packSequence: PackKey[] = [
    ...Array.from({ length: 7 }, () => 'libre' as const),
    ...Array.from({ length: 5 }, () => 'funcional' as const),
    ...Array.from({ length: 5 }, () => 'yoga' as const),
    ...Array.from({ length: 3 }, () => 'combo' as const),
    ...Array.from({ length: 9 }, () => 'libre' as const),
    ...Array.from({ length: 6 }, () => 'funcional' as const),
    ...Array.from({ length: 6 }, () => 'yoga' as const),
    ...Array.from({ length: 7 }, () => 'combo' as const),
  ];
  const raw = [
    ...newNames.map((_, index) => ({
      memberId: `new-${index}`,
      newMemberIndex: index,
      day: newDays[index],
    })),
    ...existingMemberIds.map((memberId, index) => ({
      memberId,
      newMemberIndex: null,
      day: oldDays[index],
    })),
  ].sort((a, b) => a.day - b.day || a.memberId.localeCompare(b.memberId));
  assert.equal(raw.length, 48);
  const events = raw.map((row, index): Event => {
    const pack = packSequence[index];
    const method = [
      PaymentMethod.CASH,
      PaymentMethod.TRANSFER,
      PaymentMethod.MP,
    ][index % 3];
    const discount = method === PaymentMethod.MP ? 0 : discountBps;
    return {
      ...row,
      pack,
      method,
      discountBps: discount,
      amount: Math.round((packPrices[pack] * (10_000 - discount)) / 10_000),
      id: randomUUID(),
      itemId: randomUUID(),
      contractId: randomUUID(),
      refunded: false,
    };
  });
  const cashLibre = events.find(
    (event) => event.method === PaymentMethod.CASH && event.pack === 'libre',
  );
  assert.ok(
    cashLibre,
    'Debe haber un cobro CASH de Pase Libre para la devolución ficticia.',
  );
  cashLibre.refunded = true;
  assert.deepEqual(
    events.reduce(
      (counts, event) => ({ ...counts, [event.pack]: counts[event.pack] + 1 }),
      { libre: 0, funcional: 0, yoga: 0, combo: 0 },
    ),
    packCounts,
  );
  const methodCounts = { CASH: 0, TRANSFER: 0, MP: 0 };
  for (const event of events) {
    if (event.method === PaymentMethod.CASH) methodCounts.CASH++;
    else if (event.method === PaymentMethod.TRANSFER) methodCounts.TRANSFER++;
    else if (event.method === PaymentMethod.MP) methodCounts.MP++;
  }
  assert.deepEqual(methodCounts, { CASH: 16, TRANSFER: 16, MP: 16 });
  return events;
}

async function main() {
  if (process.argv.includes('--self-test')) {
    buildEvents(Array.from({ length: 28 }, (_, index) => `member-${index}`));
    console.log(
      'OK: 20 altas, 48 pagos, 16 por medio y distribución de packs validada.',
    );
    return;
  }
  const planOnly = process.argv.includes('--plan');
  const expectedDatabase = process.env.PULSO_SEED_EXPECT_DATABASE;
  if (!expectedDatabase)
    throw new Error('Definí PULSO_SEED_EXPECT_DATABASE=gymbro.');
  if (!planOnly && process.env.PULSO_SEED_CONFIRM !== 'ADD_PULSO_DECEMBER_2026')
    throw new Error(
      'Definí PULSO_SEED_CONFIRM=ADD_PULSO_DECEMBER_2026 para escribir.',
    );

  const database = await prisma.$queryRaw<
    Array<{ name: string }>
  >`SELECT current_database() AS name`;
  if (database[0]?.name !== expectedDatabase)
    throw new Error(
      `La conexión apunta a "${database[0]?.name}", no a la base confirmada "${expectedDatabase}".`,
    );
  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
  });
  if (!tenant)
    throw new Error(
      `No existe ${tenantSlug}; esta carga solo agrega datos al tenant ya creado.`,
    );
  const [
    branch,
    staff,
    packs,
    services,
    labels,
    existingMembers,
    existingNames,
    contactCollisions,
    sequence,
    priorAppend,
    existingDecemberTransactions,
  ] = await Promise.all([
    prisma.branch.findFirst({
      where: { tenantId: tenant.id, isDefault: true },
    }),
    prisma.staffUser.findFirst({
      where: { tenantId: tenant.id, active: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.pack.findMany({ where: { tenantId: tenant.id, active: true } }),
    prisma.service.findMany({ where: { tenantId: tenant.id, active: true } }),
    prisma.expenseLabel.findMany({
      where: {
        tenantId: tenant.id,
        name: { in: ['Alquiler', 'Servicios', 'Limpieza', 'Mantenimiento'] },
      },
    }),
    prisma.member.findMany({
      where: { tenantId: tenant.id, status: MemberStatus.ACTIVE },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 28,
      select: { id: true },
    }),
    prisma.identity.findMany({
      where: {
        email: {
          in: newNames.map(
            (_, i) =>
              `pulso-dic26-${String(i + 1).padStart(2, '0')}@example.invalid`,
          ),
        },
      },
      select: { email: true },
    }),
    prisma.member.findMany({
      where: {
        tenantId: tenant.id,
        email: {
          in: newNames.map(
            (_, i) =>
              `pulso-dic26-${String(i + 1).padStart(2, '0')}@example.invalid`,
          ),
        },
      },
      select: { id: true },
    }),
    prisma.receiptSequence.findUnique({ where: { tenantId: tenant.id } }),
    prisma.transaction.findFirst({
      where: {
        tenantId: tenant.id,
        idempotencyKey: { startsWith: 'pulso-demo-dic26-' },
      },
      select: { id: true },
    }),
    prisma.transaction.count({
      where: {
        tenantId: tenant.id,
        createdAt: {
          gte: new Date(Date.UTC(2026, 11, 1, 3)),
          lt: new Date(Date.UTC(2026, 11, 18, 3)),
        },
      },
    }),
  ]);
  if (!branch || !staff || !sequence)
    throw new Error(
      'Faltan sede principal, staff activo o secuencia de comprobantes; no se escribió nada.',
    );
  if (existingMembers.length !== 28)
    throw new Error(
      `Se necesitan 28 socios activos para las renovaciones; hay ${existingMembers.length}.`,
    );
  if (
    existingNames.length ||
    contactCollisions.length ||
    priorAppend ||
    existingDecemberTransactions
  )
    throw new Error(
      'Ya hay identidades, socios o movimientos de diciembre en Pulso; no se escribió nada.',
    );
  const packByKey = Object.fromEntries(
    Object.entries(packNames).map(([key, name]) => [
      key,
      packs.find((pack) => pack.name === name),
    ]),
  ) as Record<PackKey, (typeof packs)[number] | undefined>;
  const serviceByName = Object.fromEntries(
    ['Funcional', 'Yoga'].map((name) => [
      name,
      services.find((service) => service.name === name),
    ]),
  ) as Record<'Funcional' | 'Yoga', (typeof services)[number] | undefined>;
  const labelByName = Object.fromEntries(
    ['Alquiler', 'Servicios', 'Limpieza', 'Mantenimiento'].map((name) => [
      name,
      labels.find((label) => label.name === name),
    ]),
  ) as Record<
    'Alquiler' | 'Servicios' | 'Limpieza' | 'Mantenimiento',
    (typeof labels)[number] | undefined
  >;
  if (
    Object.values(packByKey).some((pack) => !pack) ||
    Object.values(serviceByName).some((service) => !service) ||
    Object.values(labelByName).some((label) => !label)
  )
    throw new Error(
      'No coinciden los packs, servicios o etiquetas esperados del seed Pulso; no se escribió nada.',
    );

  const newMembers = newNames.map((name, index) => ({
    id: randomUUID(),
    identityId: randomUUID(),
    name,
    email: `pulso-dic26-${String(index + 1).padStart(2, '0')}@example.invalid`,
    createdAt: dateAt(days(newNames.length, 17)[index]),
  }));
  const memberIdByTemp = new Map(
    newMembers.map((member, index) => [`new-${index}`, member.id]),
  );
  const events = buildEvents(existingMembers.map((member) => member.id)).map(
    (event) => ({
      ...event,
      memberId: memberIdByTemp.get(event.memberId) ?? event.memberId,
      createdAt: dateAt(event.day),
    }),
  );
  const methods = { CASH: 16, TRANSFER: 16, MP: 16 };
  const classDays = [10, 11, 12, 13, 14, 15, 16, 17];
  const sessions = classDays.map((day, index) => ({
    id: randomUUID(),
    day,
    serviceKey: index % 2 === 0 ? ('Funcional' as const) : ('Yoga' as const),
    startsAt: dateAt(day, 21),
    endsAt: dateAt(day, 22),
    capacity: 12,
  }));
  const balances = events
    .filter(
      (event) =>
        !event.refunded && ['funcional', 'yoga', 'combo'].includes(event.pack),
    )
    .map((event) => {
      const key = event.pack === 'yoga' ? 'Yoga' : 'Funcional';
      return {
        id: randomUUID(),
        memberId: event.memberId,
        contractId: event.contractId,
        serviceId: serviceByName[key]!.id,
        serviceKey: key,
        initialAmount: 8,
        remaining: 8,
        startsAt: event.createdAt,
        endsAt: new Date(Date.UTC(2027, 0, event.day, 15)),
        refunded: false,
      };
    });
  const reservations: Prisma.ReservationCreateManyInput[] = [];
  let cursor = 0;
  for (const session of sessions) {
    const used = new Set<string>();
    for (let count = 0; count < 3; count++) {
      const balance = Array.from(
        { length: balances.length },
        (_, offset) => balances[(cursor + offset) % balances.length],
      ).find(
        (row) =>
          row.serviceKey === session.serviceKey &&
          row.remaining > 0 &&
          row.startsAt <= dateAt(session.day) &&
          row.endsAt > session.startsAt &&
          !used.has(row.memberId),
      );
      if (!balance)
        throw new Error(
          `No alcanzan créditos nuevos para la clase del ${session.day}/12/2026.`,
        );
      cursor = (balances.indexOf(balance) + 1) % balances.length;
      balance.remaining--;
      used.add(balance.memberId);
      reservations.push({
        id: randomUUID(),
        tenantId: tenant.id,
        memberId: balance.memberId,
        sessionId: session.id,
        contractId: balance.contractId,
        creditBalanceId: balance.id,
        status: ReservationStatus.CONFIRMED,
        coverage: ReservationCoverage.CREDIT,
        checkedInAt: new Date(session.startsAt.getTime() + 5 * 60_000),
        createdAt: new Date(session.startsAt.getTime() - 60 * 60_000),
        updatedAt: new Date(session.startsAt.getTime() - 60 * 60_000),
      });
    }
  }
  assert.equal(reservations.length, 24);
  const contractRows = events.map((event) => {
    const endsAt = new Date(Date.UTC(2027, 0, event.day, 15));
    return {
      id: event.contractId,
      tenantId: tenant.id,
      memberId: event.memberId,
      packId: packByKey[event.pack]!.id,
      transactionItemId: event.itemId,
      contractType: ContractType.MEMBER,
      status: event.refunded ? ContractStatus.REFUNDED : ContractStatus.ACTIVE,
      startsAt: event.createdAt,
      endsAt,
      hasAccessLibre: event.pack === 'libre' || event.pack === 'combo',
      createdAt: event.createdAt,
      updatedAt: event.createdAt,
    };
  });
  const balanceRows = balances;
  const sessionRows = sessions.map((session) => ({
    id: session.id,
    tenantId: tenant.id,
    serviceId: serviceByName[session.serviceKey]!.id,
    branchId: branch.id,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    capacity: session.capacity,
    bookedCount: 3,
    status: SessionStatus.PUBLISHED,
    createdAt: session.startsAt,
    updatedAt: session.startsAt,
  }));
  const transactionRows = events.map((event) => ({
    id: event.id,
    tenantId: tenant.id,
    memberId: event.memberId,
    amount: event.amount,
    status: event.refunded ? PaymentStatus.REFUNDED : PaymentStatus.APPROVED,
    idempotencyKey: `pulso-demo-dic26-payment-${String(events.indexOf(event) + 1).padStart(2, '0')}`,
    refundedAmount: event.refunded ? event.amount : 0,
    recordedByStaffId: staff.id,
    createdAt: event.createdAt,
    updatedAt: event.createdAt,
  }));
  const itemRows = events.map((event) => ({
    id: event.itemId,
    tenantId: tenant.id,
    memberId: event.memberId,
    packId: packByKey[event.pack]!.id,
    transactionId: event.id,
    amount: event.amount,
    listAmount: event.discountBps ? packPrices[event.pack] : null,
    discountBps: event.discountBps,
    status: event.refunded ? PaymentStatus.REFUNDED : PaymentStatus.APPROVED,
    method: event.method,
    idempotencyKey: `pulso-demo-dic26-item-${String(events.indexOf(event) + 1).padStart(2, '0')}`,
    refundedAt: event.refunded ? dateAt(Math.min(event.day + 2, 17)) : null,
    refundReason: event.refunded ? 'Devolución ficticia de datos demo' : null,
    createdAt: event.createdAt,
    updatedAt: event.createdAt,
  }));
  const refundEvent = events.find((event) => event.refunded)!;
  const refundAt = dateAt(Math.min(refundEvent.day + 2, 17));
  const receipts = events.map((event, index) => ({
    id: randomUUID(),
    tenantId: tenant.id,
    transactionId: event.id,
    memberId: event.memberId,
    number: sequence.nextNumber + index,
    amount: event.amount,
    method: event.method,
    concept: ReceiptConcept.PACK_CONTRACT,
    description: `Demo diciembre: ${packNames[event.pack]}`,
    createdAt: event.createdAt,
  }));
  const refundReceipt = {
    id: randomUUID(),
    tenantId: tenant.id,
    transactionId: refundEvent.id,
    memberId: refundEvent.memberId,
    number: sequence.nextNumber + events.length,
    amount: refundEvent.amount,
    method: refundEvent.method,
    concept: ReceiptConcept.REFUND,
    description: 'Devolución ficticia de datos demo',
    createdAt: refundAt,
  };
  const refundReceiptByItem = refundReceipt.id;
  const cashMovements: Prisma.CashMovementCreateManyInput[] = events.map(
    (event) => ({
      id: randomUUID(),
      tenantId: tenant.id,
      businessDate: businessDate(event.day),
      transactionItemId: event.itemId,
      memberId: event.memberId,
      recordedByStaffId: staff.id,
      amount: event.amount,
      kind: CashMovementKind.INCOME,
      concept: CashMovementConcept.PACK_CONTRACT,
      createdAt: event.createdAt,
    }),
  );
  cashMovements.push({
    id: randomUUID(),
    tenantId: tenant.id,
    businessDate: businessDate(refundAt.getUTCDate()),
    transactionItemId: refundEvent.itemId,
    memberId: refundEvent.memberId,
    recordedByStaffId: staff.id,
    amount: refundEvent.amount,
    kind: CashMovementKind.OUTCOME,
    concept: CashMovementConcept.REFUND,
    createdAt: refundAt,
    receiptId: refundReceiptByItem,
  });
  const expenseData = [
    ['Alquiler', 500_000, ExpenseNature.FIXED, ExpenseMethod.TRANSFER, 3],
    ['Servicios', 95_000, ExpenseNature.FIXED, ExpenseMethod.TRANSFER, 7],
    ['Limpieza', 50_000, ExpenseNature.VARIABLE, ExpenseMethod.CASH, 12],
    ['Mantenimiento', 60_000, ExpenseNature.VARIABLE, ExpenseMethod.CASH, 16],
  ] as const;
  const expenses = expenseData.map(([label, amount, nature, method, day]) => ({
    id: randomUUID(),
    tenantId: tenant.id,
    businessDate: businessDate(day),
    amount,
    nature,
    method,
    labelId: labelByName[label]!.id,
    note: 'Movimiento ficticio para el gimnasio demo',
    recordedByStaffId: staff.id,
    createdAt: dateAt(day),
    updatedAt: dateAt(day),
  }));

  if (planOnly) {
    console.log(
      JSON.stringify(
        {
          tenant: tenantSlug,
          period: '2026-12-01..2026-12-17',
          newMembers: newMembers.length,
          payments: events.length,
          packCounts,
          paymentMethods: methods,
          listAmount: events.reduce(
            (sum, event) => sum + packPrices[event.pack],
            0,
          ),
          chargedBeforeRefund: events.reduce(
            (sum, event) => sum + event.amount,
            0,
          ),
          refunds: 1,
          sessions: sessionRows.length,
          reservations: reservations.length,
          expenses: expenses.length,
        },
        null,
        2,
      ),
    );
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      const receiptRange = await tx.$queryRaw<Array<{ first_number: number }>>`
      INSERT INTO receipt_sequences (tenant_id, next_number)
      VALUES (${tenant.id}::uuid, ${events.length + 2})
      ON CONFLICT (tenant_id)
      DO UPDATE SET next_number = receipt_sequences.next_number + ${events.length + 1}
      RETURNING (next_number - ${events.length + 1}) AS first_number
    `;
      const firstReceiptNumber = Number(receiptRange[0]?.first_number);
      if (!Number.isInteger(firstReceiptNumber) || firstReceiptNumber < 1)
        throw new Error('No se pudo reservar el rango de comprobantes.');
      receipts.forEach((receipt, index) => {
        receipt.number = firstReceiptNumber + index;
      });
      refundReceipt.number = firstReceiptNumber + events.length;

      await tx.identity.createMany({
        data: newMembers.map((member) => ({
          id: member.identityId,
          name: member.name,
          email: member.email,
          passwordHash: null,
          createdAt: member.createdAt,
          updatedAt: member.createdAt,
        })),
      });
      await tx.member.createMany({
        data: newMembers.map((member) => ({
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
      await tx.contractCreditBalance.createMany({
        data: balanceRows.map(
          ({
            id,
            contractId,
            serviceId,
            initialAmount,
            remaining,
            endsAt,
          }) => ({
            id,
            contractId,
            serviceId,
            initialAmount,
            remaining,
            expiresAt: endsAt,
          }),
        ),
      });
      await tx.receipt.createMany({ data: [...receipts, refundReceipt] });
      await tx.cashMovement.createMany({ data: cashMovements });
      await tx.session.createMany({ data: sessionRows });
      await tx.reservation.createMany({ data: reservations });
      await tx.expense.createMany({ data: expenses });
    },
    { maxWait: 10_000, timeout: 120_000 },
  );

  console.log(
    JSON.stringify(
      {
        tenant: tenantSlug,
        newMembers: newMembers.length,
        payments: events.length,
        refunds: 1,
        sessions: sessionRows.length,
        reservations: reservations.length,
        expenses: expenses.length,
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
