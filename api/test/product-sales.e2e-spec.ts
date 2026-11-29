import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import {
  refundProductSale,
  reserveProductSale,
} from '../src/products/product-sales';

type RefundRow = {
  stock_quantity: number;
  refunded_at: Date | null;
  restocked: boolean;
  movement_count: number;
};

const describeWithDatabase = process.env.DATABASE_URL
  ? describe
  : describe.skip;

describeWithDatabase('product sales PostgreSQL integration', () => {
  const prisma = new PrismaClient();

  afterAll(async () => prisma.$disconnect());

  it('reserves checkout stock, resolves repeat/late payments, and refunds idempotently', async () => {
    const migration = await readFile(
      join(
        __dirname,
        '../prisma/migrations/20261201120000_fix_product_sale_payment_status_type/migration.sql',
      ),
      'utf8',
    );
    const [functionSql, triggerSql] = migration.split('$$ LANGUAGE plpgsql;');
    if (!functionSql || !triggerSql) {
      throw new Error(
        'Could not parse product sales payment trigger migration',
      );
    }

    const schema = `product_sales_${randomUUID().replaceAll('-', '')}`;
    const tenantId = randomUUID();
    const approvedTransactionId = randomUUID();
    const rejectedTransactionId = randomUUID();
    const approvedItemId = randomUUID();
    const rejectedItemId = randomUUID();
    const approvedProductId = randomUUID();
    const rejectedProductId = randomUUID();

    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`CREATE SCHEMA ${schema}`);
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO ${schema}, public`);
      await tx.$executeRawUnsafe(
        "CREATE TYPE \"PaymentStatus\" AS ENUM ('PENDING', 'APPROVED', 'REJECTED')",
      );
      await tx.$executeRawUnsafe(
        "CREATE TYPE product_sale_status AS ENUM ('RESERVED', 'SOLD', 'RELEASED')",
      );
      await tx.$executeRawUnsafe(
        'CREATE TABLE transactions (id uuid PRIMARY KEY, recorded_by_staff_id uuid)',
      );
      await tx.$executeRawUnsafe(
        'CREATE TABLE transaction_items (id uuid PRIMARY KEY, tenant_id uuid, transaction_id uuid, status "PaymentStatus")',
      );
      await tx.$executeRawUnsafe(
        'CREATE TABLE products (id uuid PRIMARY KEY, tenant_id uuid, name text, active boolean, stock_quantity integer, updated_at timestamptz)',
      );
      await tx.$executeRawUnsafe(
        'CREATE TABLE product_sale_items (id uuid PRIMARY KEY, tenant_id uuid, transaction_item_id uuid, product_id uuid, quantity integer, status product_sale_status, refunded_at timestamptz, restocked boolean)',
      );
      await tx.$executeRawUnsafe(
        'CREATE TABLE product_stock_movements (id uuid PRIMARY KEY, tenant_id uuid, product_id uuid, type text, quantity integer, quantity_delta integer, quantity_after integer, reason text, created_by_staff_id uuid)',
      );
      await tx.$executeRawUnsafe(`${functionSql}$$ LANGUAGE plpgsql;`);
      await tx.$executeRawUnsafe(triggerSql);

      await tx.$executeRaw`
        INSERT INTO transactions (id, recorded_by_staff_id)
        VALUES (${approvedTransactionId}::uuid, NULL), (${rejectedTransactionId}::uuid, NULL)`;
      await tx.$executeRaw`
        INSERT INTO transaction_items (id, tenant_id, transaction_id, status)
        VALUES
          (${approvedItemId}::uuid, ${tenantId}::uuid, ${approvedTransactionId}::uuid, 'PENDING'),
          (${rejectedItemId}::uuid, ${tenantId}::uuid, ${rejectedTransactionId}::uuid, 'PENDING')`;
      await tx.$executeRaw`
        INSERT INTO products (id, tenant_id, name, active, stock_quantity, updated_at)
        VALUES
          (${approvedProductId}::uuid, ${tenantId}::uuid, 'Botella', true, 5, now()),
          (${rejectedProductId}::uuid, ${tenantId}::uuid, 'Toalla', true, 7, now())`;

      const client = tx as unknown as Prisma.TransactionClient;
      await reserveProductSale(
        client,
        {
          tenantId,
          transactionItemId: approvedItemId,
          productId: approvedProductId,
          quantity: 2,
          staffUserId: null,
        },
        true,
      );
      await reserveProductSale(
        client,
        {
          tenantId,
          transactionItemId: rejectedItemId,
          productId: rejectedProductId,
          quantity: 3,
          staffUserId: null,
        },
        true,
      );

      await tx.$executeRaw`UPDATE transaction_items SET status = 'APPROVED' WHERE id = ${approvedItemId}::uuid`;
      await tx.$executeRaw`UPDATE transaction_items SET status = 'APPROVED' WHERE id = ${approvedItemId}::uuid`;
      await tx.$executeRaw`UPDATE transaction_items SET status = 'REJECTED' WHERE id = ${approvedItemId}::uuid`;
      await tx.$executeRaw`UPDATE transaction_items SET status = 'REJECTED' WHERE id = ${rejectedItemId}::uuid`;
      await tx.$executeRaw`UPDATE transaction_items SET status = 'APPROVED' WHERE id = ${rejectedItemId}::uuid`;

      const rows = await tx.$queryRaw<
        { status: string; stock_quantity: number; movement_count: number }[]
      >`
        SELECT s.status::text, p.stock_quantity,
               (SELECT count(*)::int FROM product_stock_movements m WHERE m.product_id = p.id) AS movement_count
        FROM product_sale_items s
        JOIN products p ON p.id = s.product_id
        ORDER BY s.status::text`;
      expect(rows).toEqual([
        { status: 'RELEASED', stock_quantity: 7, movement_count: 1 },
        { status: 'SOLD', stock_quantity: 3, movement_count: 1 },
      ]);

      await refundProductSale(client, tenantId, approvedItemId, true, null);
      await refundProductSale(client, tenantId, approvedItemId, true, null);
      const [refunded] = await tx.$queryRaw<RefundRow[]>`
        SELECT p.stock_quantity, s.refunded_at, s.restocked,
               (SELECT count(*)::int FROM product_stock_movements m WHERE m.product_id = p.id) AS movement_count
        FROM product_sale_items s
        JOIN products p ON p.id = s.product_id
        WHERE s.transaction_item_id = ${approvedItemId}::uuid`;
      expect(refunded).toMatchObject({
        stock_quantity: 5,
        restocked: true,
        movement_count: 2,
      });
      expect(refunded?.refunded_at).toBeInstanceOf(Date);
      await tx.$executeRawUnsafe(`DROP SCHEMA ${schema} CASCADE`);
    });
  });
});
