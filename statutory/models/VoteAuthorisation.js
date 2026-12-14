const { Sequelize, sequelize } = require('../lib/sequelize');

// The JC confirms that the Antenna gave a written authorisation to cast the votes of its
// absent delegates. It counts for the votings of the Agora that open after it is recorded.
const VoteAuthorisation = sequelize.define('VoteAuthorisation', {
    event_id: {
        allowNull: false,
        type: Sequelize.INTEGER
    },
    body_id: {
        allowNull: false,
        type: Sequelize.INTEGER
    },
    confirmed_by: {
        allowNull: false,
        type: Sequelize.INTEGER
    }
}, {
    underscored: true,
    tableName: 'vote_authorisations',
    createdAt: 'created_at',
    updatedAt: 'updated_at'
});

module.exports = VoteAuthorisation;
