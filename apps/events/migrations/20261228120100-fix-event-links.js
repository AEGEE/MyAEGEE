// Links typed in before the API checked them: those that start with a host name (www.example.org)
// get https://, as the frontend already opens them; spaces around a link go, and a blank
// link becomes null. Any other text that is not a link stays as it is.
const FIELDS = ["budget", "programme", "link_info_travel_country"];
const WITHOUT_SCHEME = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i;
// "budget.pdf" is a file name, not a host.
const FILE_NAME = /^[^/]+\.(docx?|jpe?g|od[pst]|pdf|png|pptx?|txt|xlsx?|zip)$/i;

function fixLink(value) {
  const text = value.trim();
  if (text === "") {
    return null;
  }

  const link = WITHOUT_SCHEME.test(text) && !FILE_NAME.test(text) ? `https://${text}` : text;
  return /^https?:\/\//i.test(link) && URL.canParse(link) ? link : value;
}

module.exports = {
  up: (queryInterface) =>
    queryInterface.sequelize.transaction(async (transaction) => {
      for (const field of FIELDS) {
        const [rows] = await queryInterface.sequelize.query(
          `SELECT id, ${field} AS link FROM events WHERE ${field} IS NOT NULL FOR UPDATE`,
          { transaction },
        );

        for (const { id, link } of rows) {
          const fixed = fixLink(link);
          if (fixed !== link) {
            await queryInterface.sequelize.query(
              `UPDATE events SET ${field} = :fixed WHERE id = :id`,
              { replacements: { id, fixed }, transaction },
            );
          }
        }
      }
    }),
  async down() {
    // The old values are not restored: the previous version works with the new ones too.
  },
};
