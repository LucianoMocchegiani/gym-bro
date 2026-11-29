import { ContractDetail } from '../contracts/contracts.types';

/**
 * Afiliado expuesto por la API (sin password).
 */
export type MemberDetail = {
  id: string;
  tenantId: string;
  email: string;
  name: string | null;
  phone: string | null;
  document: string | null;
  imageUrl: string | null;
  branchId: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  createdAt: Date;
  updatedAt: Date;
};

export type CustomerSummary = Pick<
  MemberDetail,
  'id' | 'email' | 'name' | 'phone' | 'createdAt'
>;

export type CustomerProductPurchase = {
  id: string;
  productName: string;
  quantity: number;
  amount: number;
  status: string;
  method: string;
  createdAt: Date;
};

/**
 * Alta web iniciada: link de Mercado Pago. El socio nace al aprobarse el pago.
 */
export type MemberSignupCheckout = {
  signupId: string;
  checkoutUrl: string | null;
  sandboxCheckoutUrl: string | null;
};

/**
 * Estado del alta web. Con COMPLETED el cliente pide el JWT de socio
 * (`POST /auth/select-context` con `tenantId`).
 */
export type MemberSignupView = {
  id: string;
  tenantId: string;
  status: 'PENDING' | 'COMPLETED' | 'FAILED';
};

/**
 * Resumen de deuda (placeholder hasta E5 / RN-TEN-004).
 */
export type MemberAccountDebt = {
  amount: number;
  status: 'AL_DIA' | 'EN_DEUDA';
};

/**
 * Pago reciente en estado de cuenta.
 */
export type MemberAccountTransactionItem = {
  id: string;
  amount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REFUNDED';
  method: 'STUB' | 'CASH' | 'MP' | 'TRANSFER';
  packId: string | null;
  createdAt: Date;
};

/**
 * Totales derivados de contrataciones ACTIVE.
 */
export type MemberAccountSummary = {
  activeContracts: number;
  hasAccessLibre: boolean;
  totalCreditsRemaining: number;
};

/**
 * Resumen de reserva próxima en estado de cuenta.
 */
export type MemberAccountReservation = {
  id: string;
  sessionId: string;
  serviceName: string;
  startsAt: Date;
  endsAt: Date;
  status: 'CONFIRMED' | 'CANCELLED';
  coverage: 'CREDIT' | 'DROP_IN';
};

/**
 * Estado de cuenta (CU-AFI-004 / CU-AFI-005).
 *
 * @remarks `debt` placeholder hasta E5. `reservations` = CONFIRMED con `endsAt` ≥ ahora.
 */
export type MemberAccountDetail = {
  member: MemberDetail;
  summary: MemberAccountSummary;
  debt: MemberAccountDebt;
  contracts: ContractDetail[];
  recentTransactionItems: MemberAccountTransactionItem[];
  reservations: MemberAccountReservation[];
};
