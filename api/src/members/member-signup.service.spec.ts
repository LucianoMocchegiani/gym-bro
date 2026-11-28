import { ConflictException, NotFoundException } from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
import { MemberSignupService } from './member-signup.service';

describe('MemberSignupService', () => {
  it('does not start a public Club signup for ecommerce-only tenants', async () => {
    const createSignupPreference = jest.fn();
    const service = new MemberSignupService(
      {} as never,
      {
        assertCanSelfJoin: jest
          .fn()
          .mockResolvedValue({ tenantId: 'shop', email: 'buyer@example.test' }),
      } as never,
      { createSignupPreference } as never,
      {} as never,
      { getTenantModules: jest.fn().mockResolvedValue(['ecommerce']) } as never,
    );

    await expect(
      service.start('identity-1', {
        tenantSlug: 'shop',
        document: '123456',
        packId: 'pack-1',
        name: 'Buyer',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(createSignupPreference).not.toHaveBeenCalled();
  });

  it('reserves server-priced products before creating the signup preference', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'signup-1' });
    const update = jest.fn().mockResolvedValue({});
    const txSignupUpdate = jest.fn().mockResolvedValue({});
    const prisma = {
      $queryRaw: jest
        .fn()
        .mockResolvedValue([{ id: 'product-1', price: 500, active: true }]),
      memberSignup: {
        findFirst: jest.fn().mockResolvedValue(null),
        create,
        update,
      },
      transaction: { update: jest.fn().mockResolvedValue({}) },
      transactionItem: { updateMany: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(
        async (
          work:
            | ((tx: {
                memberSignup: { update: typeof txSignupUpdate };
              }) => Promise<unknown>)
            | Promise<unknown>[],
        ) => {
          if (Array.isArray(work)) return Promise.all(work);
          return work({ memberSignup: { update: txSignupUpdate } });
        },
      ),
    };
    const initiateTransaction = jest.fn().mockResolvedValue({
      id: 'transaction-1',
      amount: 1000,
    });
    const createSignupPreference = jest.fn().mockResolvedValue({
      amount: 1000,
      preferenceId: 'preference-1',
      checkoutUrl: 'https://mp.example/checkout',
      sandboxCheckoutUrl: null,
    });
    const service = new MemberSignupService(
      prisma as never,
      {
        assertCanSelfJoin: jest
          .fn()
          .mockResolvedValue({ tenantId: 'shop', email: 'buyer@example.test' }),
      } as never,
      { createSignupPreference } as never,
      { initiateTransaction } as never,
      { getTenantModules: jest.fn().mockResolvedValue(['ecommerce']) } as never,
    );

    await expect(
      service.start('identity-1', {
        tenantSlug: 'shop',
        document: '123456',
        name: 'Buyer',
        items: [{ id: 'product-1', quantity: 2 }],
      }),
    ).resolves.toEqual({
      signupId: 'signup-1',
      checkoutUrl: 'https://mp.example/checkout',
      sandboxCheckoutUrl: null,
    });
    expect(initiateTransaction).toHaveBeenCalledWith(
      {
        tenantId: 'shop',
        memberId: null,
        method: PaymentMethod.MP,
        items: [
          {
            productId: 'product-1',
            productQuantity: 2,
            amount: 1000,
            idempotencyKey: 'member-signup:signup-1:product-1',
          },
        ],
      },
      expect.anything(),
    );
    expect(createSignupPreference).toHaveBeenCalledWith({
      tenantId: 'shop',
      items: [{ kind: 'PRODUCT', id: 'product-1', quantity: 2 }],
      signupId: 'signup-1',
      payerEmail: 'buyer@example.test',
    });
    expect(txSignupUpdate).toHaveBeenCalledWith({
      where: { id: 'signup-1' },
      data: { transactionId: 'transaction-1' },
    });
  });

  it('does not create a member when an approved webhook arrives after the cart was rejected', async () => {
    const createFromPaidSignup = jest.fn();
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'signup-1' }]),
      memberSignup: {
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: 'signup-1',
          tenantId: 'shop',
          identityId: 'identity-1',
          name: 'Buyer',
          document: '123456',
          phone: null,
          status: 'PENDING',
          transactionId: 'transaction-1',
        }),
      },
      transaction: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'transaction-1',
          status: 'REJECTED',
        }),
      },
    };
    const service = new MemberSignupService(
      {
        $transaction: jest.fn((work: (client: typeof tx) => unknown) =>
          work(tx),
        ),
      } as never,
      { createFromPaidSignup } as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.fulfillPaid('shop', 'signup-1', 'payment-1'),
    ).resolves.toBeNull();
    expect(createFromPaidSignup).not.toHaveBeenCalled();
  });

  it('links and approves the reserved transaction atomically with signup fulfillment', async () => {
    const updateSignup = jest.fn().mockResolvedValue({});
    const updateTransaction = jest.fn().mockResolvedValue({});
    const updateItems = jest.fn().mockResolvedValue({});
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'signup-1' }]),
      memberSignup: {
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: 'signup-1',
          identityId: 'identity-1',
          name: 'Buyer',
          document: '123456',
          phone: null,
          status: 'PENDING',
          transactionId: 'transaction-1',
        }),
        update: updateSignup,
      },
      transaction: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'transaction-1',
          status: 'PENDING',
        }),
        update: updateTransaction,
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'transaction-1' }),
      },
      transactionItem: { updateMany: updateItems },
    };
    const createFromPaidSignup = jest.fn().mockResolvedValue('member-1');
    const service = new MemberSignupService(
      {
        $transaction: jest.fn((work: (client: typeof tx) => unknown) =>
          work(tx),
        ),
      } as never,
      { createFromPaidSignup } as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.fulfillPaid('shop', 'signup-1', 'payment-1'),
    ).resolves.toBe('transaction-1');
    expect(updateTransaction).toHaveBeenCalledWith({
      where: { id: 'transaction-1' },
      data: { status: 'APPROVED', mpPaymentId: 'payment-1' },
    });
    expect(updateItems).toHaveBeenCalledWith({
      where: { transactionId: 'transaction-1' },
      data: { status: 'APPROVED' },
    });
    expect(updateSignup).toHaveBeenCalledWith({
      where: { id: 'signup-1' },
      data: {
        status: 'COMPLETED',
        memberId: 'member-1',
        transactionId: 'transaction-1',
        lastError: null,
      },
    });
  });

  it('requires exactly one pack or product cart', async () => {
    const service = new MemberSignupService(
      {} as never,
      {
        assertCanSelfJoin: jest
          .fn()
          .mockResolvedValue({ tenantId: 'shop', email: 'buyer@example.test' }),
      } as never,
      {} as never,
      {} as never,
      { getTenantModules: jest.fn() } as never,
    );
    await expect(
      service.start('identity-1', {
        tenantSlug: 'shop',
        document: '123456',
        name: 'Buyer',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
