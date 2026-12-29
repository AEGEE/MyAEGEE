// Events are looked up by their URL in lower case, and new URLs are stored that way. Older ones
// still have the capitals they were written with, so their page could not be opened. A URL that
// another event has in a different case is left as it is.
module.exports = {
  up: (queryInterface) =>
    queryInterface.sequelize.query(`
      UPDATE events AS event
      SET url = lower(url)
      WHERE url <> lower(url)
        AND NOT EXISTS (
          SELECT 1 FROM events AS other
          WHERE other.id <> event.id AND lower(other.url) = lower(event.url)
        )
    `),
  async down() {
    // The capitals are not restored: the previous version works with lower case too.
  },
};
