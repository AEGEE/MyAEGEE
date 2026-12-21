const generator = require('../scripts/generator');

describe('integration test data', () => {
    test('generates distinct default codes and preserves explicitly supplied codes', () => {
        const codes = Array.from({ length: 1000 }, () => generator.generateIntegration().code);
        expect(new Set(codes).size).toBe(codes.length);
        expect(generator.generateIntegration({ code: 'explicit-code' }).code).toBe('explicit-code');
    });
});
