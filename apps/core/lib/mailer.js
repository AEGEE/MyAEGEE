const { request } = require('./http');

const config = require('../config');
const { createMailError } = require('./errors');

/**
 * @param {Object} options
 * @param {string|string[]} options.to
 * @param {string} options.template
 * @param {string} options.subject
 * @param {object} options.reply_to
 * @param {object} options.parameters
 */
module.exports.sendMail = async (options) => {
    const { timeout } = config.mailer;
    // Every error names the template, so that a failure can be told apart without an address.
    const fail = (message, cause) => {
        const err = createMailError(message, cause);
        err.template = options.template;
        return err;
    };
    let response;

    try {
        response = await request({
            url: config.mailer.url + ':' + config.mailer.port + '/',
            method: 'POST',
            body: {
                from: options.from,
                to: options.to,
                subject: options.subject,
                template: options.template,
                parameters: options.parameters,
                reply_to: options.reply_to,
            },
            fullResponse: true,
            timeout,
        });
    } catch (error) {
        // A mailer that hangs must not hold the request, and the database transaction around it, for longer.
        if (error.name === 'TimeoutError') {
            throw fail(`No response from mailer within ${timeout} ms`, error);
        }

        throw fail('Could not reach the mailer', error);
    }

    const mailerBody = response.body;

    // The messages carry the status only: the mailer's error text can name a recipient.
    if (!mailerBody || typeof mailerBody !== 'object') {
        throw fail(`Malformed response from mailer (status ${response.statusCode})`);
    }

    if (!mailerBody.success) {
        throw fail(`Unsuccessful response from mailer (status ${response.statusCode})`);
    }

    return mailerBody;
};
