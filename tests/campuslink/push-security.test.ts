import { describe, expect, it } from 'vitest';
import { validatePushEndpoint } from '../../src/server/campuslink/push.ts';

describe('CampusLink push endpoint validation', () => {
  it('accepts HTTPS endpoints from supported push providers', () => {
    expect(validatePushEndpoint('https://fcm.googleapis.com/fcm/send/example').hostname).toBe('fcm.googleapis.com');
    expect(validatePushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/example').hostname)
      .toBe('updates.push.services.mozilla.com');
    expect(validatePushEndpoint('https://web.push.apple.com/Q/example').hostname).toBe('web.push.apple.com');
  });

  it('rejects non-HTTPS endpoints and unapproved hosts', () => {
    expect(() => validatePushEndpoint('http://fcm.googleapis.com/send/example')).toThrow();
    expect(() => validatePushEndpoint('https://attacker.example/push')).toThrow();
  });

  it('rejects non-standard ports, embedded credentials, and fragments', () => {
    expect(() => validatePushEndpoint('https://fcm.googleapis.com:8443/send/example')).toThrow();
    expect(() => validatePushEndpoint('https://user@fcm.googleapis.com/send/example')).toThrow();
    expect(() => validatePushEndpoint('https://fcm.googleapis.com/send/example#fragment')).toThrow();
  });
});
