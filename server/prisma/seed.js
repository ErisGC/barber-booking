const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  // Servicios iniciales
  const services = [
    {
      name: "Style cut",
      description: "Classic men’s style cut, tailored to your look.",
      priceCents: 35_00,
      durationMin: 40,
    },
    {
      name: "Zero / skin fade",
      description: "Clean zero or skin fade with sharp finish.",
      priceCents: 40_00,
      durationMin: 40,
    },
    {
      name: "Zero / skin + beard",
      description: "Zero or skin fade including beard trim and shape.",
      priceCents: 50_00,
      durationMin: 40,
    },
  ];

  for (const s of services) {
    await prisma.service.upsert({
      where: { name: s.name },
      update: {},
      create: s,
    });
  }

  // Horarios (Tue=2, Wed=3, Thu=4, Fri=5, Sat=6)
  const workingHours = [
    { dayOfWeek: 2, startTime: "17:30", endTime: "21:30" },
    { dayOfWeek: 3, startTime: "17:30", endTime: "21:30" },
    { dayOfWeek: 4, startTime: "17:30", endTime: "21:30" },
    { dayOfWeek: 5, startTime: "17:30", endTime: "21:30" },
    { dayOfWeek: 6, startTime: "09:00", endTime: "17:00" },
  ];

  for (const wh of workingHours) {
    await prisma.workingHour.upsert({
      where: {
        dayOfWeek_startTime_endTime: {
          dayOfWeek: wh.dayOfWeek,
          startTime: wh.startTime,
          endTime: wh.endTime,
        },
      },
      update: {},
      create: wh,
    });
  }

  console.log("Seed completed");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
