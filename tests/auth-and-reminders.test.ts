import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INACTIVITY_TIMEOUT_SECONDS } from '@/lib/auth/config';
import { verifyManagerCredentials } from '@/lib/auth/password';
import {
  checkLoginRateLimit,
  recordFailedLogin,
  resetLoginRateLimit,
} from '@/lib/auth/rate-limit';
import {
  createSessionCookieAttributes,
  signSessionToken,
  verifySessionToken,
} from '@/lib/auth/session';
import {
  buildReminderEmailContent,
  buildWhatsAppReminderUrl,
} from '@/lib/domain/reminders';
import type { ClientRecord } from '@/lib/domain/types';

describe('Auth Session Signing, Rate Limiting & Reminders', () => {
  const originalSecret = process.env.AUTH_SESSION_SECRET;

  beforeEach(() => {
    process.env.AUTH_SESSION_SECRET =
      'test_secret_at_least_32_characters_long_12345';
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.AUTH_SESSION_SECRET;
    } else {
      process.env.AUTH_SESSION_SECRET = originalSecret;
    }
  });

  it('signs and verifies a 15-minute idle session token and builds session-only Secure SameSite=Strict cookie attributes', async () => {
    expect(INACTIVITY_TIMEOUT_SECONDS).toBe(15 * 60);
    const now = 1_766_680_000;
    const { token, expiresAt } = await signSessionToken('admin', now);
    expect(expiresAt).toBe(now + 15 * 60);

    const verified = await verifySessionToken(token, now + 60);
    expect(verified?.sub).toBe('admin');

    // Rejected after 15 minutes of inactivity
    const expired = await verifySessionToken(token, now + 15 * 60 + 1);
    expect(expired).toBeNull();

    // Tampered token rejected
    const tampered = `${token.slice(0, -2)}xx`;
    expect(await verifySessionToken(tampered, now + 60)).toBeNull();

    const fakeReq = new Request('https://tungsten.example.com/api/auth/login');
    const loginCookie = createSessionCookieAttributes(fakeReq, false);
    expect(loginCookie).toEqual({
      name: 'gym_desk_session',
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
      path: '/',
    });
    expect('maxAge' in loginCookie).toBe(false);
    expect('expires' in loginCookie).toBe(false);

    const logoutCookie = createSessionCookieAttributes(fakeReq, true);
    expect(logoutCookie).toEqual({
      name: 'gym_desk_session',
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
      path: '/',
      maxAge: 0,
    });
  });

  it('rate limits repeated failed login attempts and resets on success', () => {
    const ip = '203.0.113.10';
    const user = 'floor_mgr';
    const t0 = 1_000_000;

    resetLoginRateLimit(ip, user);
    expect(checkLoginRateLimit(ip, user, t0).allowed).toBe(true);

    for (let i = 0; i < 4; i++) {
      const res = recordFailedLogin(ip, user, t0 + i * 1000);
      expect(res.locked).toBe(false);
    }

    const fifth = recordFailedLogin(ip, user, t0 + 5000);
    expect(fifth.locked).toBe(true);
    expect(checkLoginRateLimit(ip, user, t0 + 6000).allowed).toBe(false);

    resetLoginRateLimit(ip, user);
    expect(checkLoginRateLimit(ip, user, t0 + 7000).allowed).toBe(true);
  });

  it('verifies simple MANAGER_PASSWORD credentials for personal use', async () => {
    const prevUser = process.env.MANAGER_USERNAME;
    const prevPass = process.env.MANAGER_PASSWORD;
    const prevHash = process.env.MANAGER_PASSWORD_HASH;

    process.env.MANAGER_USERNAME = 'admin';
    process.env.MANAGER_PASSWORD = '123';
    delete process.env.MANAGER_PASSWORD_HASH;

    expect(await verifyManagerCredentials('admin', '123')).toBe(true);
    expect(await verifyManagerCredentials('admin', 'wrong')).toBe(false);
    expect(await verifyManagerCredentials('other', '123')).toBe(false);

    process.env.MANAGER_USERNAME = prevUser;
    process.env.MANAGER_PASSWORD = prevPass;
    process.env.MANAGER_PASSWORD_HASH = prevHash;
  });

  it('builds pre-filled WhatsApp wa.me links and reminder emails with client details', () => {
    const client: ClientRecord = {
      id: 'GM-001',
      fullName: 'Priya Nair',
      phone: '+919820145110',
      email: 'priya@example.com',
      gender: 'Female',
      dateOfBirth: '1995-04-12',
      address: 'Bandra',
      emergencyContact: '',
      joinDate: '2026-09-29',
      plan: 'Quarterly',
      startDate: '2026-09-29',
      endDate: '2026-12-28',
      fee: 4500,
      amountPaid: 4500,
      balanceDue: 0,
      paymentMode: 'UPI',
      notes: '',
      consentGiven: true,
      consentGivenAt: '2026-09-29T07:15:00+05:30',
      renewalHistory: [],
      paymentHistory: [],
      lastRemindedOn: null,
      lastReminderChannel: null,
      createdAt: '2026-09-29T07:15:00+05:30',
      updatedAt: '2026-09-29T07:15:00+05:30',
    };

    const waUrl = buildWhatsAppReminderUrl(
      client,
      'Tungsten Fitness',
      '2026-12-25'
    );
    expect(waUrl.startsWith('https://wa.me/919820145110?text=')).toBe(true);
    const decoded = decodeURIComponent(waUrl.split('text=')[1]);
    expect(decoded).toContain('Priya Nair');
    expect(decoded).toContain('Tungsten Fitness');
    expect(decoded).toContain('Quarterly');
    expect(decoded).toContain('28 Dec 2026');
    expect(decoded).toContain('3 days left');

    const email = buildReminderEmailContent(
      client,
      'Tungsten Fitness',
      '2026-12-25'
    );
    expect(email.subject).toContain('Tungsten Fitness');
    expect(email.subject).toContain('3 days left');
    expect(email.text).toContain('Priya Nair');
    expect(email.text).toContain('28 Dec 2026');
  });
});
