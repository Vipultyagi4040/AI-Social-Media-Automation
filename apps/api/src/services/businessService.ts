import { NotFoundError } from '../lib/errors.js';
import { businessRepository } from '../repositories/businessRepository.js';

export const businessService = {
  async list(userId: string) {
    const items = await businessRepository.findAllByUser(userId);
    return items.map((b) => ({
      ...b,
      createdAt: b.createdAt.toISOString(),
    }));
  },

  async create(
    userId: string,
    input: { name: string; industry: string; description: string; defaultTone: string },
  ) {
    const created = await businessRepository.create({
      userId,
      name: input.name,
      industry: input.industry,
      description: input.description,
      defaultTone: input.defaultTone,
    });
    return {
      ...created,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async update(
    userId: string,
    id: string,
    input: Partial<{ name: string; industry: string; description: string; defaultTone: string }>,
  ) {
    const existing = await businessRepository.findByIdForUser(id, userId);
    if (!existing) {
      throw new NotFoundError('Brand profile not found');
    }
    const updated = await businessRepository.update(id, input);
    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
    };
  },
};
