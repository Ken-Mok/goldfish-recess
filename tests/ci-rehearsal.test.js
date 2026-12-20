const test = require('node:test');
const assert = require('node:assert/strict');
test('deliberate CI failure on rehearsal branch only', () => assert.fail('intentional rehearsal for issue 2'));
