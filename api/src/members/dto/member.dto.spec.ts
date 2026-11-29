import 'reflect-metadata';
import { validate } from 'class-validator';
import { CreateCustomerDto } from './member.dto';

describe('CreateCustomerDto', () => {
  it('allows an omitted password and keeps validation when supplied', async () => {
    const dto = Object.assign(new CreateCustomerDto(), {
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
