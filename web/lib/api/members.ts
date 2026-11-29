/**
 * Members API (módulo `members`).
 */

import { apiRequest } from '@/lib/api/client';
import type { ContractDetail } from '@/lib/api/contracts';
import { toSearchParams } from '@/lib/api/list';
import type { ListParams, ListResult } from '@/lib/api/list';

export type MemberStatus = 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';

export type MemberDetail = {
  id: string;
  tenantId: string;
  email: string;
  name: string | null;
  phone: string | null;
  document: string | null;
  imageUrl: string | null;
  branchId: string | null;
  status: MemberStatus;
  createdAt: string;
  updatedAt: string;
};

/** Alias usado por pase manual / selects. */
export type MemberSummary = MemberDetail;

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
  createdAt: string;
};

export type CreateCustomerInput = {
  email: string;
  name: string;
  phone?: string;
  password?: string;
};

export type CreateMemberInput = {
  email: string;
  /** Sin password → `ChangeMe123!` temporal (RN-ASI-003). */
  password?: string;
  name: string;
  phone?: string;
  document?: string;
  imageUrl?: string;
};

export type UpdateMemberInput = {
  email?: string;
  name?: string;
  phone?: string | null;
  document?: string | null;
  imageUrl?: string | null;
};

export type MemberAccountDetail = {
  member: MemberDetail;
  summary: {
    activeContracts: number;
    hasAccessLibre: boolean;
    totalCreditsRemaining: number;
  };
  debt: {
    amount: number;
    status: 'AL_DIA' | 'EN_DEUDA';
  };
  contracts: ContractDetail[];
  recentTransactionItems: {
    id: string;
    amount: number;
    status: string;
    method: string;
    packId: string | null;
    createdAt: string;
  }[];
  reservations: {
    id: string;
    sessionId: string;
    serviceName: string;
    startsAt: string;
    endsAt: string;
    status: string;
    coverage: string;
  }[];
};

export type ListMembersInput = { status?: MemberStatus } & ListParams;

/**
 * Lista afiliados del gym (`members.read`), paginado.
 *
 * @param input Si se omite `status`, la API devuelve todos.
 */
export function listMembers(
  input?: ListMembersInput,
): Promise<ListResult<MemberDetail>> {
  const qs = toSearchParams(input);
  return apiRequest<ListResult<MemberDetail>>(`/members${qs ? `?${qs}` : ''}`);
}

export function listCustomers(
  input?: ListParams,
): Promise<ListResult<CustomerSummary>> {
  const qs = toSearchParams(input);
  return apiRequest<ListResult<CustomerSummary>>(
    `/customers${qs ? `?${qs}` : ''}`,
  );
}

export function createCustomer(
  input: CreateCustomerInput,
): Promise<CustomerSummary> {
  return apiRequest<CustomerSummary>('/customers', {
    method: 'POST',
    body: input,
  });
}

export function listCustomerPurchases(
  customerId: string,
): Promise<CustomerProductPurchase[]> {
  return apiRequest<CustomerProductPurchase[]>(
    `/customers/${customerId}/purchases`,
  );
}

/**
 * Detalle de un afiliado.
 */
export function getMember(memberId: string): Promise<MemberDetail> {
  return apiRequest<MemberDetail>(`/members/${memberId}`);
}

/**
 * Estado de cuenta (CU-AFI-004).
 *
 * @param coverage Staff default API = `all`. `current` = contratos que cubren hoy.
 */
export function getMemberAccount(
  memberId: string,
  input?: { coverage?: 'current' | 'all' },
): Promise<MemberAccountDetail> {
  const qs = input?.coverage ? `?coverage=${input.coverage}` : '';
  return apiRequest<MemberAccountDetail>(
    `/members/${memberId}/account${qs}`,
  );
}

/**
 * Alta de afiliado (CU-AFI-001).
 */
export function createMember(input: CreateMemberInput): Promise<MemberDetail> {
  return apiRequest<MemberDetail>('/members', {
    method: 'POST',
    body: input,
  });
}

/**
 * Edición de ficha (CU-AFI-002).
 */
export function updateMember(
  memberId: string,
  input: UpdateMemberInput,
): Promise<MemberDetail> {
  return apiRequest<MemberDetail>(`/members/${memberId}`, {
    method: 'PATCH',
    body: input,
  });
}

/**
 * Cambio de status (CU-AFI-003 / `members.deactivate`).
 */
export function updateMemberStatus(
  memberId: string,
  status: MemberStatus,
): Promise<MemberDetail> {
  return apiRequest<MemberDetail>(`/members/${memberId}/status`, {
    method: 'PATCH',
    body: { status },
  });
}

/**
 * Eliminación segura de afiliado (`members.deactivate`).
 *
 * @remarks 409 `MEMBER_HAS_HISTORY` si tiene pagos/contratos/reservas/etc.
 */
export function deleteMember(memberId: string): Promise<{ deleted: true }> {
  return apiRequest<{ deleted: true }>(`/members/${memberId}`, {
    method: 'DELETE',
  });
}
