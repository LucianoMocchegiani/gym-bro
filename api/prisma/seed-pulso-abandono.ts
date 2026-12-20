import assert from 'node:assert/strict';
import {
  AccessAttemptResult,
  AccessProvider,
  MemberStatus,
  PrismaClient,
} from '@prisma/client';
import type { Prisma } from '@prisma/client';

const prisma = new PrismaClient();
const tenantSlug = 'pulso-fitness';
const seedKey = 'pulso-demo-abandono-dic26-';
const note = 'DEMO: evento sintético; no corresponde a una marcación real.';
const hours = [10, 14, 18, 20];
// Ingresos previos a cada último ingreso, en días (0 = el último).
const offsets = [0, 4, 9, 15];
// Último ingreso de cada socio sin historial; todos anteriores al 20/11/2026
// para que entren en "no viene desde el mes pasado" (hoy 20/12/2026).
const lastVisits = [
  { month: 10, day: 18 },
  { month: 10, day: 11 },
  { month: 10, day: 4 },
  { month: 9, day: 28 },
  { month: 9, day: 21 },
  { month: 10, day: 15 },
  { month: 10, day: 8 },
  { month: 9, day: 14 },
  { month: 10, day: 1 },
  { month: 9, day: 7 },
  { month: 10, day: 13 },
  { month: 9, day: 30 },
  { month: 10, day: 17 },
  { month: 10, day: 6 },
  { month: 9, day: 16 },
  { month: 10, day: 12 },
  { month: 10, day: 2 },
  { month: 9, day: 24 },
  { month: 10, day: 9 },
  { month: 9, day: 18 },
];

function buildAttempts(tenantId: string, memberIds: string[]) {
  assert.ok(
    memberIds.length,
    'Se necesita al menos un socio activo sin ingresos.',
  );

  return memberIds.flatMap((memberId, index) => {
    const last = lastVisits[index % lastVisits.length];
    return offsets.map((offset, i) => {
      const createdAt = new Date(
        Date.UTC(2026, last.month, last.day - offset, hours[i]),
      );
      return {
        tenantId,
        memberId,
        credentialRef: `${seedKey}${index + 1}:${createdAt.toISOString()}`,
        result: AccessAttemptResult.ALLOWED,
        reasonCode: 'ok_acceso_libre',
        scanMode: 'member_at_device',
        channel: 'zkteco',
        manualPass: false,
        note,
        createdAt,
      } satisfies Prisma.AccessAttemptCreateManyInput;
    });
  });
}

async function main() {
  if (process.argv.includes('--self-test')) {
    const attempts = buildAttempts('tenant-demo', ['a', 'b', 'c']);
    assert.equal(attempts.length, 3 * offsets.length);
    assert.equal(
      new Set(attempts.map((a) => a.credentialRef)).size,
      attempts.length,
    );
    assert.ok(
      attempts.every(
        (a) =>
          a.result === AccessAttemptResult.ALLOWED &&
          a.note === note &&
          a.channel === 'zkteco' &&
          a.memberId !== null,
      ),
    );
    const latest = Math.max(...attempts.map((a) => a.createdAt.getTime()));
    assert.equal(new Date(latest).toISOString().slice(0, 10), '2026-11-18');
    assert.ok(
      attempts.every((a) => a.createdAt < new Date(Date.UTC(2026, 10, 20))),
      'Ningún ingreso debe caer en el último mes.',
    );
    assert.equal(new Set(attempts.map((a) => a.createdAt.getTime())).size, 12);
    console.log(
      `OK: ${offsets.length} ingresos por socio, todos anteriores al 20/11/2026.`,
    );
    return;
  }

  const expectedDatabase = process.env.PULSO_SEED_EXPECT_DATABASE;
  if (!expectedDatabase)
    throw new Error('Definí PULSO_SEED_EXPECT_DATABASE=gymbro.');
  const planOnly = process.argv.includes('--plan');
  if (
    !planOnly &&
    process.env.PULSO_SEED_CONFIRM !== 'ADD_PULSO_ABANDONO_DIC26'
  ) {
    throw new Error(
      'Definí PULSO_SEED_CONFIRM=ADD_PULSO_ABANDONO_DIC26 para escribir.',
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

  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
    include: { settings: { select: { accessProvider: true } } },
  });
  if (!tenant)
    throw new Error(
      `No existe ${tenantSlug}; esta carga solo agrega historial al tenant existente.`,
    );
  if (tenant.settings?.accessProvider !== AccessProvider.ZKTECO) {
    throw new Error(
      'Pulso Fitness no está configurado para ZKTeco; el seed no cambia esa configuración.',
    );
  }

  const [members, existing] = await Promise.all([
    prisma.member.findMany({
      where: {
        tenantId: tenant.id,
        status: MemberStatus.ACTIVE,
        accessAttempts: { none: { result: AccessAttemptResult.ALLOWED } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    }),
    prisma.accessAttempt.count({
      where: { tenantId: tenant.id, credentialRef: { startsWith: seedKey } },
    }),
  ]);
  if (existing)
    throw new Error(
      'Ya existe historial creado por este seed; no se escribió nada.',
    );
  if (!members.length)
    throw new Error(
      'Todos los socios activos ya tienen ingresos; no se escribió nada.',
    );

  const attempts = buildAttempts(
    tenant.id,
    members.map((member) => member.id),
  );
  if (planOnly) {
    console.log(
      JSON.stringify(
        {
          tenant: tenantSlug,
          provider: tenant.settings.accessProvider,
          members: members.length,
          attempts: attempts.length,
          from: '2026-09-07',
          to: '2026-11-18',
          synthetic: true,
        },
        null,
        2,
      ),
    );
    return;
  }

  await prisma.$transaction(async (tx) => {
    const prior = await tx.accessAttempt.count({
      where: { tenantId: tenant.id, credentialRef: { startsWith: seedKey } },
    });
    if (prior)
      throw new Error(
        'Ya existe historial creado por este seed; no se escribió nada.',
      );
    await tx.accessAttempt.createMany({ data: attempts });
  });
  console.log(
    JSON.stringify(
      {
        tenant: tenantSlug,
        members: members.length,
        created: attempts.length,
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
