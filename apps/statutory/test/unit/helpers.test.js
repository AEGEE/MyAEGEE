const helpers = require('../../lib/helpers');

describe('helpers.isNumber', () => {
    test.each([0, 1, 123, 2_147_483_647, '0', '1', '123', '007', '2147483647'])(
        'should accept %p',
        (value) => {
            expect(helpers.isNumber(value)).toEqual(true);
        },
    );

    test.each([
        12.5,
        Number.NaN,
        Infinity,
        -1,
        2_147_483_648,
        '',
        '12.5',
        '1e3',
        ' 123 ',
        '0x1A',
        '-1',
        '+1',
        'abc',
        '12abc',
        '123\n',
        '2147483648',
        '9'.repeat(309),
        null,
        undefined,
        true,
        {},
        [1],
    ])('should reject %p', (value) => {
        expect(helpers.isNumber(value)).toEqual(false);
    });
});
