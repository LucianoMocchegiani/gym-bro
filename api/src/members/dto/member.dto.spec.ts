import 'reflect-metadata';
import { validate } from 'class-validator';
import { CreateMemberDto, ListMembersQueryDto } from './member.dto';

describe('CreateMemberDto', () => {
  it('allows an omitted password and validates one when supplied', async () => {
    const dto = Object.assign(new CreateMemberDto(), {
      email: 'customer@example.com',
      name: 'Customer',
    });

    expect(await validate(dto)).toHaveLength(0);

    dto.password = 'short';
    expect(
      (await validate(dto)).some((error) => error.property === 'password'),
    ).toBe(true);
  });
});

describe('ListMembersQueryDto', () => {
  it('accepts CURRENT/NONE and rejects an unknown contract filter', async () => {
    for (const contract of ['CURRENT', 'NONE']) {
      const dto = Object.assign(new ListMembersQueryDto(), { contract });
      expect(await validate(dto)).toHaveLength(0);
    }
    const bad = Object.assign(new ListMembersQueryDto(), {
      contract: 'vigente',
    });
    expect(
      (await validate(bad)).some((error) => error.property === 'contract'),
    ).toBe(true);
  });

  it('rejects a malformed lastAccessBefore', async () => {
    const bad = Object.assign(new ListMembersQueryDto(), {
      lastAccessBefore: '20/11/2026',
    });
    expect(
      (await validate(bad)).some(
        (error) => error.property === 'lastAccessBefore',
      ),
    ).toBe(true);
    const ok = Object.assign(new ListMembersQueryDto(), {
      lastAccessBefore: '2026-11-20',
    });
    expect(await validate(ok)).toHaveLength(0);
  });
});
