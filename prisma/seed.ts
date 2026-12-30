import { PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const prisma = new PrismaClient();
const rows = JSON.parse(await readFile(resolve('orders.json'), 'utf8')) as Array<Record<string, any>>;
const date = (value: string | null) => value ? new Date(`${value}T00:00:00.000Z`) : null;
try {
  for (const row of rows) {
    await prisma.order.upsert({
      where: { reference: row.reference },
      update: {},
      create: {
        reference: row.reference, customerName: row.customerName,
        email: String(row.email).trim().toLowerCase(), service: row.service,
        receivedOn: date(row.receivedOn)!, stage: row.stage, stageSince: date(row.stageSince)!,
        neededBy: date(row.neededBy), heldFrom: row.heldFrom, holdReason: row.holdReason
      }
    });
  }
  console.log(`Seeded ${rows.length} sample orders. Emails were trimmed and lowercased.`);
} finally { await prisma.$disconnect(); }
