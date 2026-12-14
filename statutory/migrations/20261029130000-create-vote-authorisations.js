module.exports = {
    up: (queryInterface) => queryInterface.sequelize.query(`
        -- The JC confirms for an Antenna that a written authorisation was given: the delegates
        -- of the Antenna who are present may cast the votes of its delegates who are not.
        -- A voting reads this when it opens (see lib/voting_lifecycle.js).
        CREATE TABLE vote_authorisations (
            id           serial PRIMARY KEY,
            event_id     integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            body_id      integer NOT NULL,
            confirmed_by integer NOT NULL,
            created_at   timestamptz NOT NULL,
            updated_at   timestamptz NOT NULL,
            CONSTRAINT one_authorisation_per_body UNIQUE (event_id, body_id)
        );
    `),
    down: (queryInterface) => queryInterface.sequelize.query('DROP TABLE vote_authorisations;')
};
