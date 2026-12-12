import { prisma } from '../lib/prisma.js';

export const businessRepository = {
  findAllByUser(userId: string) {
    return prisma.business.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  },

  findByIdForUser(id: string, userId: string) {
    return prisma.business.findFirst({
      where: { id, userId },
    });
  },

  findByNameForUser(name: string, userId: string) {
    return prisma.business.findFirst({
      where: {
        userId,
        name: { equals: name.trim(), mode: 'insensitive' },
      },
    });
  },

  create(data: {
    userId: string;
    name: string;
    industry: string;
    description: string;
    defaultTone: string;
  }) {
    return prisma.business.create({ data });
  },

  update(
    id: string,
    data: Partial<{
      name: string;
      industry: string;
      description: string;
      defaultTone: string;
    }>,
  ) {
    return prisma.business.update({
      where: { id },
      data,
    });
  },
};
