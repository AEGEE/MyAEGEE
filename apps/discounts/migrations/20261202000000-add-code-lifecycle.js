module.exports = {
    up: (queryInterface, Sequelize) =>
        queryInterface.sequelize.transaction(async (transaction) => {
            for (const column of ['expires_at', 'archived_at', 'claimed_at']) {
                // Sequelize DATE maps to TIMESTAMP WITH TIME ZONE on Postgres.
                await queryInterface.addColumn(
                    'codes',
                    column,
                    { type: Sequelize.DATE },
                    { transaction },
                );
            }

            await queryInterface.sequelize.query(
                'UPDATE codes SET claimed_at = updated_at WHERE claimed_by IS NOT NULL',
                { transaction },
            );

            await queryInterface.addIndex('codes', ['integration_id', 'expires_at', 'id'], {
                name: 'codes_claim_available',
                where: { claimed_by: null, archived_at: null },
                transaction,
            });
        }),

    down: (queryInterface) =>
        queryInterface.sequelize.transaction(async (transaction) => {
            await queryInterface.removeIndex('codes', 'codes_claim_available', { transaction });
            for (const column of ['claimed_at', 'archived_at', 'expires_at']) {
                await queryInterface.removeColumn('codes', column, { transaction });
            }
        }),
};
