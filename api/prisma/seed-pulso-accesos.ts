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
const prefix = 'zkteco:pulso-demo:';
const note = 'DEMO: evento ficticio; no proviene de un dispositivo real.';
const hours = [7, 12, 17, 20];

type SeedMember = { id: string; status: MemberStatus };

function buildAttempts(tenantId: string, members: SeedMember[]) {
  const active = members.filter(({ status }) => status === MemberStatus.ACTIVE);
  const inactive = members.filter(
    ({ status }) => status !== MemberStatus.ACTIVE,
  );
  assert.ok(active.length, 'Se necesita al menos un socio activo.');
  assert.ok(inactive.length, 'Se necesita al menos un socio no activo.');

  return Array.from({ length: 68 }, (_, index) => {
    const day = Math.floor(index / 4) + 1;
    const occurredAt = new Date(
      Date.UTC(2026, 11, day, hours[index % hours.length] + 3),
    );
    const unknown = index % 17 === 3;
    const inactiveMember = !unknown && index % 8 === 1;
    const denied = unknown || inactiveMember;
    const member = unknown
      ? null
      : inactiveMember
        ? inactive[Math.floor(index / 8) % inactive.length]
        : active[index % active.length];

    return {
      tenantId,
      memberId: member?.id ?? null,
      credentialRef: `${prefix}demo-${String(index + 1).padStart(3, '0')}:${occurredAt.toISOString()}`,
      result: denied ? AccessAttemptResult.DENIED : AccessAttemptResult.ALLOWED,
      reasonCode: unknown
        ? 'sin_vinculo'
        : denied
          ? 'afiliado_inactivo'
          : 'ok_acceso_libre',
      scanMode: 'member_at_device',
      channel: 'zkteco',
      manualPass: false,
      note,
      createdAt: occurredAt,
    } satisfies Prisma.AccessAttemptCreateManyInput;
  });
}

async function main() {
  if (process.argv.includes('--self-test')) {
    const attempts = buildAttempts('tenant-demo', [
      { id: 'active', status: MemberStatus.ACTIVE },
      { id: 'inactive', status: MemberStatus.INACTIVE },
    ]);
    assert.equal(attempts.length, 68);
    assert.equal(
      attempts.filter((a) => a.result === AccessAttemptResult.ALLOWED).length,
      56,
    );
    assert.equal(
      attempts.filter((a) => a.result === AccessAttemptResult.DENIED).length,
      12,
    );
    assert.equal(
      attempts.filter((a) => a.reasonCode === 'sin_vinculo').length,
      4,
    );
    assert.ok(attempts.every((a) => a.note === note && a.channel === 'zkteco'));
    assert.equal(
      new Set(attempts.map((a) => a.credentialRef)).size,
      attempts.length,
    );
    assert.equal(
      new Set(attempts.map((a) => a.createdAt.getUTCDate())).size,
      17,
    );
    assert.ok(
      new Set(
        attempts
          .filter((a) => a.result === AccessAttemptResult.DENIED)
          .map((a) => a.createdAt.getUTCDate()),
      ).size > 3,
      'Los rechazos deben repartirse en varios días.',
    );
    console.log(
      'OK: 68 accesos del 1 al 17/12/2026; 56 permitidos y 12 denegados.',
    );
    return;
  }

  const expectedDatabase = process.env.PULSO_SEED_EXPECT_DATABASE;
  if (!expectedDatabase)
    throw new Error('Definí PULSO_SEED_EXPECT_DATABASE=gymbro.');
  const planOnly = process.argv.includes('--plan');
  if (
    !planOnly &&
    process.env.PULSO_SEED_CONFIRM !== 'ADD_PULSO_ACCESS_HISTORY_2026'
  ) {
    throw new Error(
      'Definí PULSO_SEED_CONFIRM=ADD_PULSO_ACCESS_HISTORY_2026 para escribir.',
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
      where: { tenantId: tenant.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, status: true },
    }),
    prisma.accessAttempt.count({
      where: { tenantId: tenant.id, credentialRef: { startsWith: prefix } },
    }),
  ]);
  if (existing)
    throw new Error(
      'Ya existe historial creado por este seed; no se escribió nada.',
    );

  const attempts = buildAttempts(tenant.id, members);
  if (planOnly) {
    console.log(
      JSON.stringify(
        {
          tenant: tenantSlug,
          provider: tenant.settings.accessProvider,
          from: '2026-12-01',
          to: '2026-12-17',
          attempts: attempts.length,
          allowed: 56,
          denied: 12,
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
      where: { tenantId: tenant.id, credentialRef: { startsWith: prefix } },
    });
    if (prior)
      throw new Error(
        'Ya existe historial creado por este seed; no se escribió nada.',
      );
    await tx.accessAttempt.createMany({ data: attempts });
  });
  console.log(
    JSON.stringify(
      { tenant: tenantSlug, created: attempts.length, allowed: 56, denied: 12 },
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
