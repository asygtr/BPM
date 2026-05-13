import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const { Pool } = pg;

const prisma = new PrismaClient({
  adapter: new PrismaPg(
    new Pool({
      connectionString: process.env.DATABASE_URL,
    })
  ),
});

async function main() {
  const tickets = await prisma.ticket.findMany({
    where: { originalRequesterId: null },
    select: {
      id: true,
      requesterId: true,
      events: {
        where: {
          actorId: {
            not: null,
          },
        },
        orderBy: { createdAt: "asc" },
        select: {
          actorId: true,
          type: true,
        },
      },
    },
  });

  for (const ticket of tickets) {
    const createdEvent =
      ticket.events.find((event) => event.type === "TICKET_CREATED" && event.actorId) ??
      ticket.events.find((event) => event.actorId);

    const originalRequesterId = createdEvent?.actorId ?? ticket.requesterId;

    await prisma.ticket.update({
      where: { id: ticket.id },
      data: { originalRequesterId },
    });
  }

  console.log(`Updated ${tickets.length} ticket(s).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
