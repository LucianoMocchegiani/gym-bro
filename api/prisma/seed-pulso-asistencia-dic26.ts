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
const seedKey = 'pulso-demo-asistencia-dic26-';
// Los socios que recibieron estos accesos son los que "dejaron de venir".
const abandonoKey = 'pulso-demo-abandono-dic26-';
const note = 'DEMO: evento sintético; no corresponde a una marcación real.';
const hours = [8, 12, 17, 20];

type SeedContract = { startsAt: Date; endsAt: Date | null };
type SeedMember = { id: string; contracts: SeedContract[] };

// Recorre diciembre hasta hoy; cada socio viene cada 2, 3 o 4 días según su
// índice, y solo en los días que su contrato cubre.
function buildAttempts(tenantId: string, members: SeedMember[], today: Date) {
  const lastDay = today.getUTCMonth() === 11 ? today.getUTCDate() : 31;
  const attempts = members.flatMap((member, index) => {
    const step = 2 + (index % 3);
    return Array.from({ length: lastDay }, (_, i) => i + 1).flatMap((day) => {
      if (day % step !== index % step) return [];
      const createdAt = new Date(
        Date.UTC(2026, 11, day, hours[(index + day) % hours.length]),
      );
      if (createdAt > today) return [];
      const covered = member.contracts.some(
        (c) => c.startsAt <= createdAt && (!c.endsAt || createdAt < c.endsAt),
      );
      if (!covered) return [];
      return [
        {
          tenantId,
          memberId: member.id,
          credentialRef: `${seedKey}${index + 1}:${createdAt.toISOString()}`,
          result: AccessAttemptResult.ALLOWED,
          reasonCode: 'ok_acceso_libre',
          scanMode: 'member_at_device',
          channel: 'zkteco',
          manualPass: false,
          note,
          createdAt,
        } satisfies Prisma.AccessAttemptCreateManyInput,
      ];
    });
  });
  assert.ok(
    attempts.length,
    'No hay socios con contrato vigente para generar ingresos.',
  );
  return attempts;
}

async function main() {
  const today = new Date();
  if (process.argv.includes('--self-test')) {
    const attempts = buildAttempts(
      'tenant-demo',
      [
        {
          id: 'todo-diciembre',
          contracts: [
            { startsAt: new Date(Date.UTC(2026, 10, 1)), endsAt: null },
          ],
        },
        {
          id: 'empieza-el-20',
          contracts: [
            {
              startsAt: new Date(Date.UTC(2026, 11, 19)),
              endsAt: new Date(Date.UTC(2027, 0, 20)),
            },
          ],
        },
        {
          id: 'sin-contrato',
          contracts: [
            {
              startsAt: new Date(Date.UTC(2026, 9, 1)),
              endsAt: new Date(Date.UTC(2026, 10, 1)),
            },
          ],
        },
      ],
      new Date(Date.UTC(2026, 11, 21, 23)),
    );
    assert.ok(attempts.every((a) => a.memberId !== 'sin-contrato'));
    const tarde = attempts.filter((a) => a.memberId === 'empieza-el-20');
    assert.ok(tarde.length > 0, 'Debe haber ingresos dentro del contrato.');
    assert.ok(
      tarde.every((a) => a.createdAt >= new Date(Date.UTC(2026, 11, 19))),
      'Los ingresos deben caer dentro del contrato.',
    );
    assert.ok(attempts.every((a) => a.result === AccessAttemptResult.ALLOWED));
    assert.ok(attempts.every((a) => a.note === note && a.channel === 'zkteco'));
    assert.equal(
      new Set(attempts.map((a) => a.credentialRef)).size,
      attempts.length,
    );
    assert.ok(
      attempts.every(
        (a) => a.createdAt <= new Date(Date.UTC(2026, 11, 21, 23)),
      ),
    );
    console.log(
      `OK: ${attempts.length} ingresos de diciembre dentro del contrato.`,
    );
    return;
  }

  const expectedDatabase = process.env.PULSO_SEED_EXPECT_DATABASE;
  if (!expectedDatabase)
    throw new Error('Definí PULSO_SEED_EXPECT_DATABASE=gymbro.');
  const planOnly = process.argv.includes('--plan');
  if (
    !planOnly &&
    process.env.PULSO_SEED_CONFIRM !== 'ADD_PULSO_ASISTENCIA_DIC26'
  ) {
    throw new Error(
      'Definí PULSO_SEED_CONFIRM=ADD_PULSO_ASISTENCIA_DIC26 para escribir.',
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
        NOT: {
          accessAttempts: {
            some: { credentialRef: { startsWith: abandonoKey } },
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        contracts: { select: { startsAt: true, endsAt: true } },
      },
    }),
    prisma.accessAttempt.count({
      where: { tenantId: tenant.id, credentialRef: { startsWith: seedKey } },
    }),
  ]);
  if (existing)
    throw new Error(
      'Ya existe historial creado por este seed; no se escribió nada.',
    );

  const attempts = buildAttempts(tenant.id, members, today);
  if (planOnly) {
    console.log(
      JSON.stringify(
        {
          tenant: tenantSlug,
          provider: tenant.settings.accessProvider,
          members: new Set(attempts.map((a) => a.memberId)).size,
          attempts: attempts.length,
          from: new Date(
            Math.min(...attempts.map((a) => a.createdAt.getTime())),
          ).toISOString(),
          to: new Date(
            Math.max(...attempts.map((a) => a.createdAt.getTime())),
          ).toISOString(),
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
    JSON.stringify({ tenant: tenantSlug, created: attempts.length }, null, 2),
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
