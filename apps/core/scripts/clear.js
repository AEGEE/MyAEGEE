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
const {
  User,
  Body,
  Circle,
  Permission,
  CircleMembership,
  CirclePermission,
  BodyMembership,
  Campaign,
  Payment,
  MailChange,
  JoinRequest,
  AccessToken,
  RefreshToken,
  MailConfirmation,
} = require("../models");

authenticate()
  .then(async () => {
    logger.info("[clear         ]: DB connected");

    await MailChange.destroy({ where: {}, truncate: { cascade: true } });
    await Payment.destroy({ where: {}, truncate: { cascade: true } });
    await JoinRequest.destroy({ where: {}, truncate: { cascade: true } });
    await BodyMembership.destroy({ where: {}, truncate: { cascade: true } });
    await Permission.destroy({ where: {}, truncate: { cascade: true } });
    await CirclePermission.destroy({ where: {}, truncate: { cascade: true } });
    await CircleMembership.destroy({ where: {}, truncate: { cascade: true } });
    await Circle.destroy({ where: {}, truncate: { cascade: true } });
    await Body.destroy({ where: {}, truncate: { cascade: true } });
    await AccessToken.destroy({ where: {}, truncate: { cascade: true } });
    await RefreshToken.destroy({ where: {}, truncate: { cascade: true } });
    await MailConfirmation.destroy({ where: {}, truncate: { cascade: true } });
    await User.destroy({ where: {}, truncate: { cascade: true } });
    await Campaign.destroy({ where: {}, truncate: { cascade: true } });

    await close();
  })
  .catch((error) => {
    logger.error(`[clear         ]: DB clearing error: ${error}`);
    process.exit(1);
  });
