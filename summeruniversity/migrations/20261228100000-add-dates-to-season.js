const NEW_DATES = [
    'first_submission_starts',
    'second_submission_starts',
    'second_submission_ends',
    'minimal_publication_starts',
    'full_publication_starts'
];

module.exports = {
    up: async (queryInterface, Sequelize) => queryInterface.sequelize.transaction(async (transaction) => {
        await queryInterface.renameColumn('seasons', 'event_submission_deadline', 'first_submission_ends', { transaction });
        for (const field of NEW_DATES) {
            await queryInterface.addColumn('seasons', field, { type: Sequelize.DATE, allowNull: true }, { transaction });
        }
    }),
    down: async (queryInterface) => queryInterface.sequelize.transaction(async (transaction) => {
        for (const field of NEW_DATES) {
            await queryInterface.removeColumn('seasons', field, { transaction });
        }
        await queryInterface.renameColumn('seasons', 'first_submission_ends', 'event_submission_deadline', { transaction });
    })
};
