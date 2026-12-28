// This empties the whole database. Check it before loading the config, which turns an empty
// NODE_ENV into "development".
if (process.env.NODE_ENV !== "development") {
  process.stderr.write(
    `Not clearing the database: NODE_ENV is "${process.env.NODE_ENV ?? ""}", it has to be development.\n`,
  );
  process.exit(1);
}

const { authenticate, close } = require("../lib/sequelize");
const logger = require("../lib/logger");
const { Application, Event } = require("../models");

authenticate()
  .then(async () => {
    logger.info("[clear         ]: DB connected");

    await Application.destroy({ where: {}, truncate: { cascade: true } });
    await Event.destroy({ where: {}, truncate: { cascade: true } });

    await close();
  })
  .catch((error) => {
    logger.error(`[clear         ]: DB clearing error: ${error}`);
    process.exit(1);
  });
