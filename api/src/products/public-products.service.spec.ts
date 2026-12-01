import { PublicProductsService } from './public-products.service';

function sqlText(strings: TemplateStringsArray, values: unknown[]) {
  return strings.reduce(
    (text, part, index) =>
      text +
      part +
      ((values[index] as { sql?: string } | undefined)?.sql ?? ''),
    '',
  );
}

describe('PublicProductsService', () => {
  it('returns only active storefront fields in the standard paginated shape', async () => {
    const queries: string[] = [];
    const prisma = {
      $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = sqlText(strings, values);
        queries.push(sql);
        return sql.includes('SELECT id, name')
          ? Promise.resolve([
              {
                id: 'product-1',
                name: 'Botella',
                description: 'Acero',
                price: 1200,
                image_url: null,
                stock_quantity: 25,
              },
            ])
          : Promise.resolve([{ count: 1n }]);
      },
    } as never;
    const service = new PublicProductsService(prisma);

    await expect(
      service.list('tenant-id', { page: 1, pageSize: 1 }),
    ).resolves.toEqual({
      items: [
        {
          id: 'product-1',
          name: 'Botella',
          description: 'Acero',
          price: 1200,
          imageUrl: null,
        },
      ],
      page: 1,
      pageSize: 1,
      total: 1,
      hasMore: false,
    });
    expect(queries.every((query) => query.includes('active = true'))).toBe(
      true,
    );
    expect(queries[1]).not.toContain('stock_quantity');
  });

  it('applies tenant-safe text and category filters to count and product queries', async () => {
    const queries: string[] = [];
    const prisma = {
      $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
        queries.push(sqlText(strings, values));
        return strings.join('').includes('SELECT id, name')
          ? Promise.resolve([])
          : Promise.resolve([{ count: 0n }]);
      },
    } as never;
    const service = new PublicProductsService(prisma);

    await service.list('tenant-id', {
      q: 'botella',
      categoryCode: 'sports-fitness',
      page: 1,
      pageSize: 12,
    });

    expect(queries).toHaveLength(2);
    for (const query of queries) {
      expect(query).toContain('tenant_id =');
      expect(query).toContain('active = true');
      expect(query).toContain('position(');
      expect(query).toContain('category_code =');
    }
  });

  it('lists only categories used by active products of the requested tenant', async () => {
    let query = '';
    const prisma = {
      $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
        query = sqlText(strings, values);
        return Promise.resolve([
          { code: 'sports-fitness', name: 'Deportes y Fitness' },
        ]);
      },
    } as never;
    const service = new PublicProductsService(prisma);

    await expect(service.listCategories('tenant-id')).resolves.toEqual([
      {
        code: 'sports-fitness',
        name: 'Deportes y Fitness',
      },
    ]);
    expect(query).toContain('DISTINCT');
    expect(query).toContain('p.tenant_id =');
    expect(query).toContain('p.active = true');
  });

  it('clamps requests beyond the last page before querying products', async () => {
    const pages: number[] = [];
    let productQuery = false;
    const prisma = {
      $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = sqlText(strings, values);
        if (sql.includes('SELECT id, name')) {
          productQuery = true;
          pages.push(Number(values[2]));
          return Promise.resolve([]);
        }
        return Promise.resolve([{ count: 3n }]);
      },
    } as never;
    const service = new PublicProductsService(prisma);
    const result = await service.list('tenant-id', { page: 9, pageSize: 2 });

    expect(result.page).toBe(2);
    expect(productQuery).toBe(true);
    expect(pages).toEqual([2]);
  });
});
