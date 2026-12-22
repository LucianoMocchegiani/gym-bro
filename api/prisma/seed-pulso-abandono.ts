import assert from 'node:assert/strict';
import {
  AccessAttemptResult,
  AccessProvider,
  PrismaClient,
} from '@prisma/client';
import type { Prisma } from '@prisma/client';

const prisma = new PrismaClient();
const tenantSlug = 'pulso-fitness';
const seedKey = 'pulso-demo-abandono-dic26-';
const note = 'DEMO: evento sintético; no corresponde a una marcación real.';
const hours = [13, 15, 18, 20];
// Días desde el inicio del contrato en que fue el último ingreso: primer o
// segundo perfil, para que no todos dejen de venir el mismo día.
const lastDayOptions = [5, 12];
// Ningún ingreso puede caer en el último mes (hoy 20/12/2026), así que el
// último ingreso se topea en el 18/11/2026.
const maxLastDayOfMonth = 18;

type SeedMember = {
  id: string;
  contracts: Array<{ startsAt: Date }>;
};

function buildAttempts(tenantId: string, members: SeedMember[]) {
  assert.ok(
    members.length,
    'Se necesita al menos un socio sin ingresos y con contrato.',
  );

  return members.flatMap((member, index) => {
    const contract = member.contracts[0];
    assert.ok(contract, 'El socio debe tener contrato.');
    const startDay = contract.startsAt.getUTCDate();
    const lastOffset = Math.min(
      lastDayOptions[index % lastDayOptions.length],
      maxLastDayOfMonth - startDay,
    );
    assert.ok(lastOffset >= 1, 'El contrato empieza demasiado tarde.');
    const offsets = [
      ...new Set(
        [1, 2, 5, 8, 12]
          .map((d) => Math.min(d, lastOffset))
          .filter((d) => d >= 1),
      ),
    ].sort((a, b) => a - b);
    return offsets.map((offset, i) => {
      const createdAt = new Date(
        Date.UTC(2026, 10, startDay + offset, hours[i % hours.length]),
      );
      return {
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
      } satisfies Prisma.AccessAttemptCreateManyInput;
    });
  });
}

async function main() {
  if (process.argv.includes('--self-test')) {
    const attempts = buildAttempts('tenant-demo', [
      {
        id: 'a',
        contracts: [{ startsAt: new Date(Date.UTC(2026, 10, 2, 15)) }],
      },
      {
        id: 'b',
        contracts: [{ startsAt: new Date(Date.UTC(2026, 10, 9, 15)) }],
      },
    ]);
    assert.ok(attempts.every((a) => a.result === AccessAttemptResult.ALLOWED));
    assert.ok(attempts.every((a) => a.note === note && a.channel === 'zkteco'));
    assert.equal(
      new Set(attempts.map((a) => a.credentialRef)).size,
      attempts.length,
    );
    assert.ok(
      attempts.every((a) => a.createdAt < new Date(Date.UTC(2026, 10, 20))),
      'Ningún ingreso debe caer en el último mes.',
    );
    for (const member of ['a', 'b']) {
      const own = attempts.filter((a) => a.memberId === member);
      const contract = { a: 2, b: 9 }[member]!;
      assert.ok(
        own.every(
          (x) =>
            x.createdAt.getUTCMonth() === 10 &&
            x.createdAt.getUTCDate() >= contract &&
            x.createdAt.getUTCDate() <= 18,
        ),
        'Los ingresos deben caer dentro del contrato y antes del 20/11.',
      );
    }
    const lastA = Math.max(
      ...attempts
        .filter((a) => a.memberId === 'a')
        .map((a) => a.createdAt.getTime()),
    );
    const lastB = Math.max(
      ...attempts
        .filter((a) => a.memberId === 'b')
        .map((a) => a.createdAt.getTime()),
    );
    assert.notEqual(
      new Date(lastA).toISOString().slice(0, 10),
      new Date(lastB).toISOString().slice(0, 10),
      'Los socios no deben dejar de venir el mismo día.',
    );
    console.log(
      `OK: ${attempts.length} ingresos dentro del contrato y anteriores al 20/11/2026.`,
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

  const [candidates, existing] = await Promise.all([
    prisma.member.findMany({
      where: {
        tenantId: tenant.id,
        accessAttempts: { none: { result: AccessAttemptResult.ALLOWED } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        contracts: {
          orderBy: { startsAt: 'desc' },
          take: 1,
          select: { startsAt: true, endsAt: true },
        },
      },
    }),
    prisma.accessAttempt.count({
      where: { tenantId: tenant.id, credentialRef: { startsWith: seedKey } },
    }),
  ]);
  const members = candidates.filter((member) => member.contracts.length);
  const withoutContract = candidates.length - members.length;
  if (existing)
    throw new Error(
      'Ya existe historial creado por este seed; no se escribió nada.',
    );
  if (!members.length)
    throw new Error(
      'Todos los socios con contrato ya tienen ingresos; no se escribió nada.',
    );

  const attempts = buildAttempts(tenant.id, members);
  if (planOnly) {
    console.log(
      JSON.stringify(
        {
          tenant: tenantSlug,
          provider: tenant.settings.accessProvider,
          members: members.length,
          withoutContract,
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
