const { PrismaClient } = require('./node_modules/@prisma/client');
const p = new PrismaClient();
p.$connect().then(()=>p.$queryRaw`SELECT 1`.then(r=>{console.log('DB OK',r); process.exit(0)})).catch(e=>{console.error('DB FAIL',e.message); process.exit(1)});
