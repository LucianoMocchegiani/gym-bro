import 'reflect-metadata';
import { validate } from 'class-validator';
import { CreateMemberDto } from './member.dto';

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
