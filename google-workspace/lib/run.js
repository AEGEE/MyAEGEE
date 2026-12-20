const { startServer, stopServer } = require('./server');

process.on('SIGTERM', async () => {
    await stopServer();
    process.exit(0);
});

startServer().catch((err) => {
    console.error(err);
    process.exit(1);
});
