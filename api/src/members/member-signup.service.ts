import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { MemberSignupStatus, PaymentMethod } from '@prisma/client';
import { OnlinePaymentService } from '../payment/online-payment.service';
import { TransactionService } from '../payment/transaction.service';
import { PlatformPlansService } from '../platform-plans/platform-plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { StartMemberSignupDto } from './dto/member.dto';
import { MembersService } from './members.service';
import { MemberSignupCheckout, MemberSignupView } from './members.types';

/**
 * Alta web del socio con pago previo (CU-AFI-007, RN-CTA-007).
 *
 * @description La solicitud guarda los datos; para productos, la transacción y
 * la reserva de stock nacen antes del pago. El socio se crea al aprobarse.
 * Mismo patrón que el alta del gym (`PlatformSignup`).
 */
@Injectable()
export class MemberSignupService {
  private readonly logger = new Logger(MemberSignupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly members: MembersService,
    private readonly onlinePayment: OnlinePaymentService,
    private readonly transactions: TransactionService,
    private readonly plans: PlatformPlansService,
  ) {}

  /**
   * Valida, guarda (o reutiliza) la solicitud abierta y crea el checkout MP.
   */
  async start(
    identityId: string,
    dto: StartMemberSignupDto,
  ): Promise<MemberSignupCheckout> {
    const { tenantId, email } = await this.members.assertCanSelfJoin(
      identityId,
      dto.tenantSlug,
      dto.document,
    );
    if (Boolean(dto.packId) === Boolean(dto.items?.length)) {
      throw new ConflictException('Elegí un plan o uno o más productos.');
    }
    const modules = await this.plans.getTenantModules(tenantId);
    if (dto.packId && !modules.includes('club')) {
      throw new NotFoundException('Club signup is unavailable');
    }
    if (dto.items?.length && !modules.includes('ecommerce')) {
      throw new NotFoundException('Product checkout is unavailable');
    }

    const pack = dto.packId
      ? await this.prisma.pack.findFirst({
          where: {
            id: dto.packId,
            tenantId,
            active: true,
            originServiceId: null,
          },
          select: { id: true, price: true },
        })
      : null;
    if (dto.packId && !pack) {
      throw new NotFoundException(`Pack ${dto.packId} not found in tenant`);
    }

    const products = dto.items?.length
      ? await this.resolveSignupProducts(tenantId, dto.items)
      : [];
    const amount =
      pack?.price ??
      products.reduce(
        (sum, product) => sum + product.price * product.quantity,
        0,
      );
    const data = {
      packId: pack?.id ?? null,
      amount,
      name: dto.name.trim(),
      document: dto.document.trim(),
      phone: dto.phone?.trim() || null,
      mpPreferenceId: null,
    };
    const open = await this.prisma.memberSignup.findFirst({
      where: { tenantId, identityId, status: MemberSignupStatus.PENDING },
    });
    if (open?.transactionId) {
      const transaction = await this.prisma.transaction.findUnique({
        where: { id: open.transactionId },
      });
      if (!products.length) {
        throw new ConflictException(
          'El checkout pendiente tiene otros productos; completalo antes de iniciar otra compra.',
        );
      }
      if (transaction?.mpInitPoint || transaction?.mpSandboxInitPoint) {
        if (
          !(await this.matchesPendingProducts(
            tenantId,
            open.transactionId,
            products,
          ))
        ) {
          throw new ConflictException(
            'El checkout pendiente tiene otros productos; completalo antes de iniciar otra compra.',
          );
        }
        return {
          signupId: open.id,
          checkoutUrl: transaction.mpInitPoint,
          sandboxCheckoutUrl: transaction.mpSandboxInitPoint,
        };
      }
      if (transaction?.status !== 'PENDING' || transaction.mpPreferenceId) {
        throw new ConflictException(
          'Ya hay una compra pendiente para esta cuenta.',
        );
      }
      if (
        !(await this.matchesPendingProducts(
          tenantId,
          open.transactionId,
          products,
        ))
      ) {
        await this.rejectPendingCart(tenantId, open.transactionId);
        await this.prisma.memberSignup.update({
          where: { id: open.id },
          data: {
            status: MemberSignupStatus.FAILED,
            lastError: 'El carrito cambió antes de crear el checkout.',
          },
        });
        throw new ConflictException(
          'El carrito cambió; volvé a iniciar la compra.',
        );
      }
      return this.createProductSignupPreference(
        tenantId,
        email,
        open.id,
        transaction.id,
        transaction.amount,
        products,
      );
    }
    if (
      open?.mpPreferenceId &&
      (dto.items?.length || open.packId !== pack?.id)
    ) {
      throw new ConflictException(
        'Ya hay un checkout pendiente para esta cuenta.',
      );
    }
    const signup = open
      ? await this.prisma.memberSignup.update({ where: { id: open.id }, data })
      : await this.prisma.memberSignup.create({
          data: { tenantId, identityId, ...data },
        });

    if (products.length) {
      const cart = await this.prisma.$transaction(async (tx) => {
        const pending = await this.transactions.initiateTransaction(
          {
            tenantId,
            memberId: null,
            method: PaymentMethod.MP,
            items: products.map((product) => ({
              productId: product.id,
              productQuantity: product.quantity,
              amount: product.price * product.quantity,
              idempotencyKey: `member-signup:${signup.id}:${product.id}`,
            })),
          },
          tx,
        );
        await tx.memberSignup.update({
          where: { id: signup.id },
          data: { transactionId: pending.id },
        });
        return pending;
      });
      return this.createProductSignupPreference(
        tenantId,
        email,
        signup.id,
        cart.id,
        cart.amount,
        products,
      );
    }

    const preference = await this.onlinePayment.createSignupPreference({
      tenantId,
      items: [{ kind: 'PACK', id: pack!.id }],
      signupId: signup.id,
      payerEmail: email,
    });
    await this.prisma.memberSignup.update({
      where: { id: signup.id },
      data: {
        amount: preference.amount,
        mpPreferenceId: preference.preferenceId,
      },
    });
    return {
      signupId: signup.id,
      checkoutUrl: preference.checkoutUrl,
      sandboxCheckoutUrl: preference.sandboxCheckoutUrl,
    };
  }

  private async createProductSignupPreference(
    tenantId: string,
    email: string,
    signupId: string,
    transactionId: string,
    transactionAmount: number,
    products: { id: string; price: number; quantity: number }[],
  ): Promise<MemberSignupCheckout> {
    try {
      const preference = await this.onlinePayment.createSignupPreference({
        tenantId,
        items: products.map(({ id, quantity }) => ({
          kind: 'PRODUCT',
          id,
          quantity,
        })),
        signupId,
        payerEmail: email,
      });
      if (preference.amount !== transactionAmount) {
        throw new ConflictException(
          'El precio del catálogo cambió; volvé a intentar.',
        );
      }
      await this.prisma.$transaction([
        this.prisma.memberSignup.update({
          where: { id: signupId },
          data: {
            amount: preference.amount,
            mpPreferenceId: preference.preferenceId,
          },
        }),
        this.prisma.transaction.update({
          where: { id: transactionId },
          data: {
            mpPreferenceId: preference.preferenceId,
            mpInitPoint: preference.checkoutUrl,
            mpSandboxInitPoint: preference.sandboxCheckoutUrl,
          },
        }),
        this.prisma.transactionItem.updateMany({
          where: { transactionId },
          data: {
            mpPreferenceId: preference.preferenceId,
            mpInitPoint: preference.checkoutUrl,
            mpSandboxInitPoint: preference.sandboxCheckoutUrl,
          },
        }),
      ]);
      return {
        signupId,
        checkoutUrl: preference.checkoutUrl,
        sandboxCheckoutUrl: preference.sandboxCheckoutUrl,
      };
    } catch (error: unknown) {
      await this.rejectPendingCart(tenantId, transactionId);
      await this.prisma.memberSignup.update({
        where: { id: signupId },
        data: {
          status: MemberSignupStatus.FAILED,
          lastError: 'No se pudo crear el checkout.',
        },
      });
      throw error;
    }
  }

  private async matchesPendingProducts(
    tenantId: string,
    transactionId: string,
    products: { id: string; price: number; quantity: number }[],
  ): Promise<boolean> {
    const saved = await this.prisma.$queryRaw<
      { productId: string; quantity: number; amount: number }[]
    >`SELECT s.product_id AS "productId", s.quantity, i.amount
      FROM product_sale_items s
      JOIN transaction_items i ON i.id = s.transaction_item_id
      WHERE i.tenant_id = ${tenantId}::uuid
        AND i.transaction_id = ${transactionId}::uuid`;
    return (
      saved.length === products.length &&
      products.every((product) => {
        const line = saved.find((item) => item.productId === product.id);
        return (
          line?.quantity === product.quantity &&
          line.amount === product.price * product.quantity
        );
      })
    );
  }

  private async resolveSignupProducts(
    tenantId: string,
    items: NonNullable<StartMemberSignupDto['items']>,
  ): Promise<{ id: string; price: number; quantity: number }[]> {
    const quantities = new Map<string, number>();
    for (const item of items) {
      const quantity = (quantities.get(item.id) ?? 0) + item.quantity;
      if (!Number.isSafeInteger(quantity) || quantity > 100) {
        throw new ConflictException('La cantidad de productos no es válida.');
      }
      quantities.set(item.id, quantity);
    }
    const products: { id: string; price: number; quantity: number }[] = [];
    for (const [id, quantity] of quantities) {
      const [product] = await this.prisma.$queryRaw<
        { id: string; price: number; active: boolean }[]
      >`SELECT id, price, active FROM products WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid`;
      if (!product || !product.active) {
        throw new NotFoundException('Producto no disponible.');
      }
      if (
        !Number.isSafeInteger(product.price * quantity) ||
        product.price < 1
      ) {
        throw new ConflictException('El precio del producto no es válido.');
      }
      products.push({ id, price: product.price, quantity });
    }
    return products;
  }

  private async rejectPendingCart(tenantId: string, transactionId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.transactionItem.updateMany({
        where: { transactionId, tenantId, status: 'PENDING' },
        data: { status: 'REJECTED' },
      });
      await tx.transaction.updateMany({
        where: { id: transactionId, tenantId, status: 'PENDING' },
        data: { status: 'REJECTED' },
      });
    });
  }

  async failPending(tenantId: string, signupId: string): Promise<void> {
    await this.prisma.memberSignup.updateMany({
      where: {
        id: signupId,
        tenantId,
        status: MemberSignupStatus.PENDING,
        transactionId: { not: null },
      },
      data: {
        status: MemberSignupStatus.FAILED,
        lastError: 'Pago rechazado o cancelado.',
      },
    });
  }

  /**
   * Estado de la solicitud (dueño de la cuenta).
   */
  async getMine(
    identityId: string,
    signupId: string,
  ): Promise<MemberSignupView> {
    const row = await this.prisma.memberSignup.findFirst({
      where: { id: signupId, identityId },
      select: { id: true, tenantId: true, status: true },
    });
    if (!row) {
      throw new NotFoundException(`Signup ${signupId} not found`);
    }
    return row;
  }

  /**
   * Webhook: pago aprobado de un alta → crea el socio y asocia la transacción.
   *
   * @returns Id del cart a confirmar, o null si el socio no se pudo crear
   * (queda FAILED con `lastError`; el pago sigue aprobado y lo resuelve el gym).
   * @remarks Idempotente ante reintentos del webhook.
   */
  async fulfillPaid(
    tenantId: string,
    signupId: string,
    mpPaymentId: string,
  ): Promise<string | null> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM member_signups
          WHERE id = ${signupId}::uuid AND tenant_id = ${tenantId}::uuid
          FOR UPDATE`;
        const signup = await tx.memberSignup.findFirstOrThrow({
          where: { id: signupId, tenantId },
        });
        if (
          signup.status === MemberSignupStatus.COMPLETED &&
          signup.transactionId
        ) {
          return signup.transactionId;
        }
        if (signup.status === MemberSignupStatus.FAILED) {
          return null;
        }
        const pendingCart = signup.transactionId
          ? await tx.transaction.findFirst({
              where: { id: signup.transactionId, tenantId },
              select: { id: true, status: true },
            })
          : null;
        if (pendingCart && pendingCart.status !== 'PENDING') {
          return null;
        }

        let memberId: string;
        try {
          memberId = await this.members.createFromPaidSignup({
            tenantId,
            identityId: signup.identityId,
            name: signup.name,
            document: signup.document,
            phone: signup.phone,
          });
        } catch (error: unknown) {
          if (
            error instanceof ConflictException ||
            error instanceof ForbiddenException
          ) {
            this.logger.warn(
              `Member signup ${signup.id} paid but not fulfilled: ${error.message}`,
            );
            await tx.memberSignup.update({
              where: { id: signup.id },
              data: {
                status: MemberSignupStatus.FAILED,
                lastError: error.message,
              },
            });
            return null;
          }
          throw error;
        }

        const idempotencyKey = `member-signup:${signup.id}`;
        const cart = pendingCart
          ? await (async () => {
              await tx.transaction.update({
                where: { id: pendingCart.id },
                data: { memberId },
              });
              await tx.transactionItem.updateMany({
                where: { transactionId: pendingCart.id },
                data: { memberId },
              });
              return tx.transaction.findUniqueOrThrow({
                where: { id: pendingCart.id },
                select: { id: true },
              });
            })()
          : ((await tx.transaction.findUnique({
              where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } },
              select: { id: true },
            })) ??
            (await this.transactions.initiateTransaction(
              {
                tenantId,
                memberId,
                method: PaymentMethod.MP,
                items: [
                  {
                    packId: signup.packId!,
                    amount: signup.amount,
                    idempotencyKey,
                  },
                ],
                mpPreferenceId: signup.mpPreferenceId,
              },
              tx,
            )));

        await tx.transaction.update({
          where: { id: cart.id },
          data: { status: 'APPROVED', mpPaymentId },
        });
        await tx.transactionItem.updateMany({
          where: { transactionId: cart.id },
          data: { status: 'APPROVED' },
        });
        await tx.memberSignup.update({
          where: { id: signup.id },
          data: {
            status: MemberSignupStatus.COMPLETED,
            memberId,
            transactionId: cart.id,
            lastError: null,
          },
        });
        return cart.id;
      },
      { timeout: 30000 },
    );
  }
}
