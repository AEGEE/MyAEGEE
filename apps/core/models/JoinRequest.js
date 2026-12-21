const { Sequelize, sequelize } = require('../lib/sequelize');

const JoinRequest = sequelize.define(
    'join_request',
    {
        id: {
            allowNull: false,
            autoIncrement: true,
            primaryKey: true,
            type: Sequelize.INTEGER,
        },
        motivation: {
            type: Sequelize.TEXT,
            allowNull: true,
        },
        status: {
            // A withdrawn request is kept, so that the board sees it; a rejected one is deleted.
            type: Sequelize.ENUM('pending', 'approved', 'withdrawn'),
            allowNull: false,
            defaultValue: 'pending',
            validate: {
                isIn: {
                    args: [['pending', 'approved', 'withdrawn']],
                    msg: 'Status should be one of these: "pending", "approved", "withdrawn".',
                },
            },
        },
    },
    {
        underscored: true,
        tableName: 'join_requests',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
    },
);

JoinRequest.beforeValidate(async (request) => {
    // skipping these fields if they are unset, will catch it later.
    if (typeof request.motivation === 'string') {
        request.motivation = request.motivation.trim();
    }
});

module.exports = JoinRequest;
