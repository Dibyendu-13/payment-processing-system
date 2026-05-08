import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.payment.createMany({
    data: []
  });
}

main().finally(async () => {
  await prisma.$disconnect();
});
