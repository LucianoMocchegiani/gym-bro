import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import {
  BillingPeriod,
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
  ServiceType,
  SessionStatus,
} from '@prisma/client';
import type { Prisma } from '@prisma/client';

const prisma = new PrismaClient();
const tenantSlug = 'pulso-fitness';
const tenantId = randomUUID();
const branchId = randomUUID();
const staffId = randomUUID();
const roleId = randomUUID();
const serviceIds = {
  libre: randomUUID(),
  funcional: randomUUID(),
  yoga: randomUUID(),
};
const packIds = {
  libre: randomUUID(),
  funcional: randomUUID(),
  yoga: randomUUID(),
  combo: randomUUID(),
};

const names = [
  'Valentina Ríos',
  'Mateo Silva',
  'Camila Torres',
  'Bruno Acosta',
  'Lucía Benítez',
  'Tomás Herrera',
  'Abril Medina',
  'Nicolás Vega',
  'Sofía Castro',
  'Joaquín Morales',
  'Martina López',
  'Franco Díaz',
  'Emilia Suárez',
  'Lautaro Romero',
  'Julieta Navarro',
  'Benjamín Ortiz',
  'Morena Acuña',
  'Thiago Molina',
  'Delfina Cabrera',
  'Santiago Ponce',
  'Alma Ferreyra',
  'Bautista Pereyra',
  'Renata Giménez',
  'Ignacio Luna',
  'Catalina Sosa',
  'Facundo Ibarra',
  'Olivia Méndez',
  'Simón Figueroa',
  'Francesca Arias',
  'León Villalba',
  'Mía Correa',
  'Salvador Campos',
  'Josefina Bravo',
  'Máximo Roldán',
  'Paula Vázquez',
  'Ramiro Leiva',
  'Elena Quiroga',
  'Felipe Godoy',
  'Clara Maldonado',
  'Gonzalo Paz',
  'Aitana Peralta',
  'Ezequiel Coronel',
  'Bianca Rojas',
  'Valentín Núñez',
  'Maite Escobar',
  'Lisandro Cáceres',
  'Zoe Miranda',
  'Patricio Vera',
  'Milagros Ojeda',
  'Juan Cruz Álvarez',
];

const adminPermissions = [
  'tenant.settings.read',
  'tenant.settings.write',
  'members.read',
  'members.write',
  'members.deactivate',
  'members.import',
  'staff.read',
  'staff.write',
  'roles.write',
  'catalog.write',
  'sessions.write',
  'reservations.write',
  'cashier.operate',
  'expenses.read',
  'expenses.write',
  'transaction_items.refund',
  'access.manual_pass',
  'access.verify',
  'routines.write',
  'reports.read',
  'audit.read',
  'mp.connect',
];

const moneyByMonth = [
  {
    packs: { libre: 12, funcional: 6, yoga: 6, combo: 6 },
    expected: 1_560_000,
  },
  {
    packs: { libre: 12, funcional: 8, yoga: 8, combo: 8 },
    expected: 1_880_000,
  },
  {
    packs: { libre: 14, funcional: 10, yoga: 10, combo: 8 },
    expected: 2_160_000,
  },
];
const prices = {
  libre: 50_000,
  funcional: 40_000,
  yoga: 50_000,
  combo: 70_000,
};
const credits = { funcional: 8, yoga: 8, combo: 8 };
const discountBps = { cash: 760, transfer: 760 };

function dateAt(day: number, monthOffset: number, hourUtc = 15): Date {
  return new Date(Date.UTC(2026, 8 + monthOffset, day, hourUtc));
}

function businessDate(day: number, monthOffset: number): Date {
  return new Date(Date.UTC(2026, 8 + monthOffset, day));
}

function monthDay(day: number, monthOffset: number): string {
  const date = dateAt(day, monthOffset);
  return date.toISOString().slice(0, 10);
}

function buildPlan() {
  const members = names.map((name, index) => {
    const emailName = name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.|\.$/g, '');
    const monthOffset = index < 30 ? 0 : index < 42 ? 1 : 2;
    const day =
      monthOffset === 0
        ? 3 + Math.floor(index / 2)
        : monthOffset === 1
          ? index - 28
          : index - 40;
    return {
      id: randomUUID(),
      identityId: randomUUID(),
      // Keep the visible Gmail-like contact separate from login identity to avoid linking real Google accounts.
      identityEmail: `pulso-socio-${String(index + 1).padStart(2, '0')}@example.invalid`,
      name,
      email: `${emailName}@gmail.com`,
      status:
        index < 42
          ? MemberStatus.ACTIVE
          : index < 47
            ? MemberStatus.SUSPENDED
            : MemberStatus.INACTIVE,
      createdAt: dateAt(day, monthOffset),
      monthOffset,
      day,
    };
  });
  assert.equal(new Set(members.map((member) => member.email)).size, 50);

  const packFor = (key: keyof typeof packIds) => ({
    id: packIds[key],
    key,
    price: prices[key],
  });
  const events: Array<{
    memberIndex: number;
    pack: ReturnType<typeof packFor>;
    month: number;
    day: number;
    paymentMethod: PaymentMethod;
    discountBps: number;
    amount: number;
  }> = [];
  moneyByMonth.forEach(({ packs }, month) => {
    const packKeys = (Object.keys(packs) as Array<keyof typeof packs>).flatMap(
      (key) => Array.from({ length: packs[key] }, () => key),
    );
    const memberIndexes =
      month === 0
        ? Array.from({ length: 30 }, (_, i) => i)
        : month === 1
          ? [
              ...Array.from({ length: 24 }, (_, i) => i),
              ...Array.from({ length: 12 }, (_, i) => i + 30),
            ]
          : [
              ...Array.from({ length: 34 }, (_, i) => i),
              ...Array.from({ length: 8 }, (_, i) => i + 42),
            ];
    assert.equal(packKeys.length, memberIndexes.length);
    memberIndexes.forEach((memberIndex, index) => {
      const member = members[memberIndex];
      const day =
        member.monthOffset === month
          ? member.day
          : month === 1
            ? 2 + (index % 24)
            : 2 + (index % 25);
      events.push({
        memberIndex,
        pack: packFor(packKeys[index]),
        month,
        day,
        paymentMethod: PaymentMethod.CASH,
        discountBps: 0,
        amount: 0,
      });
    });
  });
  events.sort(
    (a, b) =>
      a.month - b.month || a.day - b.day || a.memberIndex - b.memberIndex,
  );
  for (let month = 0; month < 3; month++) {
    const monthEvents = events.filter((event) => event.month === month);
    const size = monthEvents.length / 3;
    monthEvents.forEach((event, index) => {
      event.paymentMethod =
        index < size
          ? PaymentMethod.CASH
          : index < size * 2
            ? PaymentMethod.TRANSFER
            : PaymentMethod.MP;
      event.discountBps =
        event.paymentMethod === PaymentMethod.CASH
          ? discountBps.cash
          : event.paymentMethod === PaymentMethod.TRANSFER
            ? discountBps.transfer
            : 0;
      event.amount = event.discountBps
        ? Math.max(
            1,
            Math.round(
              (event.pack.price * (10_000 - event.discountBps)) / 10_000,
            ),
          )
        : event.pack.price;
      assert.equal(
        event.discountBps,
        event.paymentMethod === PaymentMethod.CASH
          ? discountBps.cash
          : event.paymentMethod === PaymentMethod.TRANSFER
            ? discountBps.transfer
            : 0,
      );
    });
    const gross = monthEvents.reduce((sum, event) => sum + event.pack.price, 0);
    assert.equal(gross, moneyByMonth[month].expected);
  }
  assert.equal(events.length, 108);

  const refunds = [0, 1, 2].map((month) => {
    const event = events.find(
      (row) => row.month === month && row.paymentMethod === PaymentMethod.CASH,
    )!;
    return { event, date: dateAt(Math.min(event.day + 5, 28), month) };
  });

  const sessions = Array.from({ length: 42 }, (_, index) => {
    const month = Math.floor(index / 14);
    const day = 15 + (index % 14);
    return {
      id: randomUUID(),
      month,
      day,
      serviceKey: index % 2 === 0 ? ('funcional' as const) : ('yoga' as const),
      startsAt: dateAt(day, month, 21),
      endsAt: dateAt(day, month, 22),
      capacity: 12,
      bookedCount: 0,
    };
  });
  const counts = { CASH: 0, TRANSFER: 0, MP: 0 };
  for (const event of events) {
    if (event.paymentMethod === PaymentMethod.CASH) counts.CASH++;
    else if (event.paymentMethod === PaymentMethod.TRANSFER) counts.TRANSFER++;
    else counts.MP++;
  }
  assert.deepEqual(counts, { CASH: 36, TRANSFER: 36, MP: 36 });
  assert.deepEqual(
    members.reduce(
      (result, member) => {
        result[member.status]++;
        return result;
      },
      { ACTIVE: 0, SUSPENDED: 0, INACTIVE: 0 },
    ),
    { ACTIVE: 42, SUSPENDED: 5, INACTIVE: 3 },
  );
  return { members, events, refunds, sessions };
}

async function main() {
  const plan = buildPlan();
  const planOnly = process.argv.includes('--plan');
  const expectedDatabase = process.env.PULSO_SEED_EXPECT_DATABASE;
  const adminEmail =
    process.env.PULSO_ADMIN_EMAIL?.trim().toLowerCase() ||
    'plan-only@example.invalid';
  const adminPassword =
    process.env.PULSO_ADMIN_PASSWORD || 'plan-only-not-a-real-password';
  if (!planOnly) {
    if (
      !expectedDatabase ||
      process.env.PULSO_SEED_CONFIRM !== 'CREATE_PULSO_FITNESS'
    ) {
      throw new Error(
        'Definí PULSO_SEED_EXPECT_DATABASE y PULSO_SEED_CONFIRM=CREATE_PULSO_FITNESS.',
      );
    }
    if (
      !process.env.PULSO_ADMIN_EMAIL?.trim() ||
      !process.env.PULSO_ADMIN_PASSWORD
    ) {
      throw new Error('Definí PULSO_ADMIN_EMAIL y PULSO_ADMIN_PASSWORD.');
    }
    if (adminPassword.length < 12)
      throw new Error(
        'PULSO_ADMIN_PASSWORD debe tener al menos 12 caracteres.',
      );
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail))
      throw new Error('PULSO_ADMIN_EMAIL no parece válido.');

    const database = await prisma.$queryRaw<
      Array<{ name: string }>
    >`SELECT current_database() AS name`;
    if (database[0]?.name !== expectedDatabase) {
      throw new Error(
        `La conexión apunta a la base "${database[0]?.name}", no a la confirmada "${expectedDatabase}".`,
      );
    }
    if (await prisma.tenant.findUnique({ where: { slug: tenantSlug } })) {
      throw new Error(
        `Ya existe el tenant ${tenantSlug}; no se modificó nada.`,
      );
    }
    const collisions = await prisma.identity.findMany({
      where: {
        email: {
          in: [
            ...plan.members.map((member) => member.identityEmail),
            adminEmail,
          ],
        },
      },
      select: { email: true },
    });
    if (collisions.length) {
      throw new Error(
        `Ya existen estas identidades; no se modificó nada: ${collisions.map((row) => row.email).join(', ')}`,
      );
    }
  }
  const permissions = planOnly
    ? adminPermissions.map((code) => ({ id: randomUUID(), code }))
    : await prisma.permission.findMany({
        where: { code: { in: adminPermissions } },
        select: { id: true, code: true },
      });
  const byCode = new Map(
    permissions.map((permission) => [permission.code, permission.id]),
  );
  const missingPermissions = adminPermissions.filter(
    (code) => !byCode.has(code),
  );
  if (!planOnly && missingPermissions.length)
    throw new Error(
      `Faltan permisos existentes en la DB: ${missingPermissions.join(', ')}`,
    );

  const passwordHash = planOnly ? null : await bcrypt.hash(adminPassword, 12);
  const adminIdentityId = randomUUID();
  const permissionsData = adminPermissions.map((code) => ({
    roleId,
    permissionId: byCode.get(code)!,
  }));
  const memberRows = plan.members.map(
    ({ id, identityId, name, email, status, createdAt }) => ({
      id,
      tenantId,
      identityId,
      name,
      email,
      status,
      branchId,
      createdAt,
      updatedAt: createdAt,
    }),
  );
  const identityRows: Prisma.IdentityCreateManyInput[] = plan.members.map(
    ({ identityId, identityEmail, name, createdAt }) => ({
      id: identityId,
      name,
      email: identityEmail,
      passwordHash: null,
      createdAt,
      updatedAt: createdAt,
    }),
  );
  const adminCreatedAt = new Date();
  identityRows.push({
    id: adminIdentityId,
    name: 'Administración Pulso Fitness',
    email: adminEmail,
    passwordHash,
    passwordTemporary: true,
    createdAt: adminCreatedAt,
    updatedAt: adminCreatedAt,
  });
  const memberByIndex = plan.members;
  const eventRows = plan.events.map((event) => {
    const id = randomUUID();
    const itemId = randomUUID();
    const createdAt = dateAt(event.day, event.month);
    const refund = plan.refunds.find(
      (row) =>
        row.event.month === event.month &&
        row.event.memberIndex === event.memberIndex,
    );
    return { ...event, id, itemId, createdAt, refundAt: refund?.date };
  });
  const refundByEvent = new Map(
    eventRows.filter((row) => row.refundAt).map((row) => [row, row.refundAt!]),
  );
  const contractRows = eventRows.map((event) => {
    const startsAt = event.createdAt;
    const endsAt = new Date(
      Date.UTC(
        startsAt.getUTCFullYear(),
        startsAt.getUTCMonth() + 1,
        startsAt.getUTCDate(),
        15,
      ),
    );
    const refunded = refundByEvent.has(event);
    return {
      id: randomUUID(),
      tenantId,
      memberId: memberByIndex[event.memberIndex].id,
      packId: event.pack.id,
      transactionItemId: event.itemId,
      contractType: ContractType.MEMBER,
      status: refunded
        ? ContractStatus.REFUNDED
        : endsAt <= new Date()
          ? ContractStatus.EXPIRED
          : ContractStatus.ACTIVE,
      startsAt,
      endsAt,
      hasAccessLibre: event.pack.key === 'libre' || event.pack.key === 'combo',
      createdAt: startsAt,
      updatedAt: startsAt,
    };
  });
  const contractByItem = new Map(
    eventRows.map((event, index) => [event.itemId, contractRows[index]]),
  );
  const creditRows: Array<{
    id: string;
    tenantId: string;
    memberId: string;
    serviceKey: 'funcional' | 'yoga';
    contractId: string;
    serviceId: string;
    initialAmount: number;
    remaining: number;
    startsAt: Date;
    endsAt: Date;
    refunded: boolean;
  }> = [];
  eventRows.forEach((event) => {
    const key = event.pack.key;
    const serviceKey =
      key === 'funcional' || key === 'combo'
        ? 'funcional'
        : key === 'yoga'
          ? 'yoga'
          : null;
    if (!serviceKey) return;
    creditRows.push({
      id: randomUUID(),
      tenantId,
      memberId: memberByIndex[event.memberIndex].id,
      serviceKey,
      contractId: contractByItem.get(event.itemId)!.id,
      serviceId: serviceIds[serviceKey],
      initialAmount: credits[serviceKey],
      remaining: refundByEvent.has(event) ? 0 : credits[serviceKey],
      startsAt: event.createdAt,
      endsAt: contractByItem.get(event.itemId)!.endsAt!,
      refunded: refundByEvent.has(event),
    });
  });
  const sessionReservations: Prisma.ReservationCreateManyInput[] = [];
  let balanceCursor = 0;
  for (const session of plan.sessions) {
    let booked = 0;
    const wanted = sessionReservations.length < 108 ? 3 : 2;
    const used = new Set<string>();
    const createdAt = new Date(session.startsAt.getTime() - 60 * 60 * 1000);
    while (booked < wanted) {
      let found = false;
      for (let attempt = 0; attempt < creditRows.length; attempt++) {
        const balance = creditRows[balanceCursor++ % creditRows.length];
        if (
          balance.serviceKey !== session.serviceKey ||
          balance.remaining < 1 ||
          balance.refunded ||
          balance.startsAt > createdAt ||
          balance.endsAt <= session.startsAt ||
          used.has(balance.memberId)
        )
          continue;
        balance.remaining--;
        used.add(balance.memberId);
        sessionReservations.push({
          id: randomUUID(),
          tenantId,
          memberId: balance.memberId,
          sessionId: session.id,
          contractId: balance.contractId,
          creditBalanceId: balance.id,
          status: ReservationStatus.CONFIRMED,
          coverage: ReservationCoverage.CREDIT,
          checkedInAt: new Date(session.startsAt.getTime() + 5 * 60 * 1000),
          createdAt,
          updatedAt: createdAt,
        });
        booked++;
        found = true;
        break;
      }
      if (!found)
        throw new Error(
          `No alcanzan los créditos para reservar la sesión ${session.id}.`,
        );
    }
    session.bookedCount = booked;
  }
  assert.equal(sessionReservations.length, 120);

  const refundRows = eventRows.filter((event) => refundByEvent.has(event));
  const transactions = eventRows.map((event) => ({
    id: event.id,
    tenantId,
    memberId: memberByIndex[event.memberIndex].id,
    amount: event.amount,
    status: refundByEvent.has(event)
      ? PaymentStatus.REFUNDED
      : PaymentStatus.APPROVED,
    idempotencyKey: `pulso-demo-${monthDay(event.day, event.month)}-${event.itemId}`,
    refundedAmount: refundByEvent.has(event) ? event.amount : 0,
    recordedByStaffId: staffId,
    createdAt: event.createdAt,
    updatedAt: event.createdAt,
  }));
  const items = eventRows.map((event, index) => ({
    id: event.itemId,
    tenantId,
    memberId: memberByIndex[event.memberIndex].id,
    packId: event.pack.id,
    transactionId: event.id,
    amount: event.amount,
    listAmount: event.discountBps ? event.pack.price : null,
    discountBps: event.discountBps,
    status: refundByEvent.has(event)
      ? PaymentStatus.REFUNDED
      : PaymentStatus.APPROVED,
    method: event.paymentMethod,
    idempotencyKey: `pulso-demo-item-${event.itemId}`,
    refundedAt: event.refundAt ?? null,
    refundReason: event.refundAt ? 'Devolución ficticia de datos demo' : null,
    createdAt: event.createdAt,
    updatedAt: event.createdAt,
  }));
  const receipts = eventRows.map((event, index) => ({
    id: randomUUID(),
    tenantId,
    transactionId: event.id,
    memberId: memberByIndex[event.memberIndex].id,
    number: index + 1,
    amount: event.amount,
    method: event.paymentMethod,
    concept: ReceiptConcept.PACK_CONTRACT,
    description: `Demo: ${event.pack.key}`,
    createdAt: event.createdAt,
  }));
  const refundReceipts = refundRows.map((event, index) => ({
    id: randomUUID(),
    tenantId,
    transactionId: event.id,
    memberId: memberByIndex[event.memberIndex].id,
    number: eventRows.length + index + 1,
    amount: event.amount,
    method: event.paymentMethod,
    concept: ReceiptConcept.REFUND,
    description: 'Devolución ficticia de datos demo',
    createdAt: event.refundAt!,
  }));
  const refundReceiptByItem = new Map(
    refundRows.map((event, index) => [event.itemId, refundReceipts[index]]),
  );
  const cashMovements: Prisma.CashMovementCreateManyInput[] = eventRows.map(
    (event) => ({
      id: randomUUID(),
      tenantId,
      businessDate: businessDate(event.day, event.month),
      transactionItemId: event.itemId,
      memberId: memberByIndex[event.memberIndex].id,
      recordedByStaffId: staffId,
      amount: event.amount,
      kind: CashMovementKind.INCOME,
      concept: CashMovementConcept.PACK_CONTRACT,
      createdAt: event.createdAt,
    }),
  );
  for (const event of refundRows)
    cashMovements.push({
      id: randomUUID(),
      tenantId,
      businessDate: businessDate(event.refundAt!.getUTCDate(), event.month),
      transactionItemId: event.itemId,
      memberId: memberByIndex[event.memberIndex].id,
      recordedByStaffId: staffId,
      amount: event.amount,
      kind: CashMovementKind.OUTCOME,
      concept: CashMovementConcept.REFUND,
      createdAt: event.refundAt!,
      receiptId: refundReceiptByItem.get(event.itemId)!.id,
    });

  const expenseLabelNames = [
    'Alquiler',
    'Servicios',
    'Limpieza',
    'Mantenimiento',
    'Internet',
  ];
  const expenseLabels = expenseLabelNames.map((name) => ({
    id: randomUUID(),
    tenantId,
    name,
  }));
  const expenses = Array.from({ length: 18 }, (_, index) => {
    const month = Math.floor(index / 6);
    const item = index % 6;
    const amount = [500_000, 95_000, 50_000, 60_000, 35_000, 45_000][item];
    const createdAt = dateAt([3, 7, 12, 16, 21, 26][item], month);
    return {
      id: randomUUID(),
      tenantId,
      businessDate: businessDate([3, 7, 12, 16, 21, 26][item], month),
      amount,
      nature:
        item === 0 || item === 1 || item === 4
          ? ExpenseNature.FIXED
          : ExpenseNature.VARIABLE,
      method: [
        ExpenseMethod.TRANSFER,
        ExpenseMethod.TRANSFER,
        ExpenseMethod.CASH,
        ExpenseMethod.CASH,
        ExpenseMethod.TRANSFER,
        ExpenseMethod.MP,
      ][item],
      labelId: expenseLabels[[0, 1, 2, 3, 4, 2][item]].id,
      note: 'Movimiento ficticio para el gimnasio demo',
      createdAt,
      updatedAt: createdAt,
    };
  });

  const sessionRows = plan.sessions.map((session) => ({
    id: session.id,
    tenantId,
    serviceId: serviceIds[session.serviceKey],
    branchId,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    capacity: session.capacity,
    bookedCount: session.bookedCount,
    status: SessionStatus.PUBLISHED,
    createdAt: session.startsAt,
    updatedAt: session.startsAt,
  }));

  if (planOnly) {
    console.log(
      JSON.stringify(
        {
          tenant: tenantSlug,
          members: memberRows.length,
          payments: transactions.length,
          amountsByMonth: moneyByMonth.map((month, index) => {
            const monthEvents = plan.events.filter(
              (event) => event.month === index,
            );
            const paid = monthEvents.reduce(
              (sum, event) => sum + event.amount,
              0,
            );
            return {
              listPrice: month.expected,
              chargedBeforeRefunds: paid,
              discounts: month.expected - paid,
            };
          }),
          paymentMethods: { CASH: 36, TRANSFER: 36, MP: 36 },
          refunds: refundRows.length,
          sessions: sessionRows.length,
          reservations: sessionReservations.length,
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
      await tx.tenant.create({
        data: { id: tenantId, name: 'Pulso Fitness', slug: tenantSlug },
      });
      await tx.branch.create({
        data: {
          id: branchId,
          tenantId,
          name: 'Sede principal',
          active: true,
          isDefault: true,
        },
      });
      await tx.tenantSettings.create({
        data: {
          tenantId,
          reservationCancellationHours: 6,
          cashDiscountBps: discountBps.cash,
          transferDiscountBps: discountBps.transfer,
        },
      });
      await tx.identity.createMany({ data: identityRows });
      await tx.staffUser.create({
        data: {
          id: staffId,
          tenantId,
          identityId: adminIdentityId,
          email: adminEmail,
          name: 'Administración Pulso Fitness',
          active: true,
        },
      });
      await tx.tenant.update({
        where: { id: tenantId },
        data: { ownerIdentityId: adminIdentityId },
      });
      await tx.role.create({
        data: {
          id: roleId,
          tenantId,
          name: 'Admin',
          slug: 'admin',
          isSystem: true,
        },
      });
      await tx.rolePermission.createMany({ data: permissionsData });
      await tx.staffUserRole.create({ data: { staffUserId: staffId, roleId } });
      await tx.member.createMany({ data: memberRows });
      await tx.service.createMany({
        data: [
          {
            id: serviceIds.libre,
            tenantId,
            type: ServiceType.ACCESO_LIBRE,
            name: 'Musculación',
            active: true,
          },
          {
            id: serviceIds.funcional,
            tenantId,
            type: ServiceType.POR_SESIONES,
            name: 'Funcional',
            dropInPrice: 5_000,
            active: true,
          },
          {
            id: serviceIds.yoga,
            tenantId,
            type: ServiceType.POR_SESIONES,
            name: 'Yoga',
            dropInPrice: 5_000,
            active: true,
          },
        ],
      });
      await tx.pack.createMany({
        data: [
          {
            id: packIds.libre,
            tenantId,
            name: 'Pase Libre',
            description: 'Acceso mensual a musculación',
            price: prices.libre,
            billingPeriod: BillingPeriod.MONTHLY,
            active: true,
          },
          {
            id: packIds.funcional,
            tenantId,
            name: 'Funcional 8',
            description: '8 clases de Funcional',
            price: prices.funcional,
            billingPeriod: BillingPeriod.MONTHLY,
            active: true,
          },
          {
            id: packIds.yoga,
            tenantId,
            name: 'Yoga 8',
            description: '8 clases de Yoga',
            price: prices.yoga,
            billingPeriod: BillingPeriod.MONTHLY,
            active: true,
          },
          {
            id: packIds.combo,
            tenantId,
            name: 'Combo Activo',
            description: 'Musculación y 8 clases de Funcional',
            price: prices.combo,
            billingPeriod: BillingPeriod.MONTHLY,
            active: true,
          },
        ],
      });
      await tx.packComponent.createMany({
        data: [
          {
            id: randomUUID(),
            packId: packIds.libre,
            serviceId: serviceIds.libre,
          },
          {
            id: randomUUID(),
            packId: packIds.funcional,
            serviceId: serviceIds.funcional,
            creditAmount: credits.funcional,
          },
          {
            id: randomUUID(),
            packId: packIds.yoga,
            serviceId: serviceIds.yoga,
            creditAmount: credits.yoga,
          },
          {
            id: randomUUID(),
            packId: packIds.combo,
            serviceId: serviceIds.libre,
          },
          {
            id: randomUUID(),
            packId: packIds.combo,
            serviceId: serviceIds.funcional,
            creditAmount: credits.combo,
          },
        ],
      });
      await tx.transaction.createMany({ data: transactions });
      await tx.transactionItem.createMany({ data: items });
      await tx.contract.createMany({ data: contractRows });
      await tx.contractCreditBalance.createMany({
        data: creditRows.map(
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
      await tx.receiptSequence.create({
        data: {
          tenantId,
          nextNumber: eventRows.length + refundRows.length + 1,
        },
      });
      await tx.receipt.createMany({ data: [...receipts, ...refundReceipts] });
      await tx.cashMovement.createMany({ data: cashMovements });
      await tx.session.createMany({ data: sessionRows });
      await tx.reservation.createMany({ data: sessionReservations });
      await tx.expenseLabel.createMany({ data: expenseLabels });
      await tx.expense.createMany({ data: expenses });
    },
    { maxWait: 10_000, timeout: 120_000 },
  );

  console.log(
    JSON.stringify(
      {
        tenant: tenantSlug,
        members: memberRows.length,
        payments: transactions.length,
        refunds: refundRows.length,
        sessions: sessionRows.length,
        reservations: sessionReservations.length,
        expenses: expenses.length,
        adminEmail,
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
