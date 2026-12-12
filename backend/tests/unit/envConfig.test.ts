import { loadConfig } from '../../src/config/env';

describe('loadConfig', () => {
  it('should parse valid environment variables', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      PORT: '5000',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/db',
      JWT_SECRET: 'a-very-secure-secret-key-at-least-16-chars',
      JWT_EXPIRES_IN: '2h',
      CORS_ORIGIN: 'https://example.com',
    });

    expect(config.PORT).toBe(5000);
    expect(config.NODE_ENV).toBe('production');
    expect(config.CORS_ORIGIN).toBe('https://example.com');
  });

  it('should throw immediately when JWT_SECRET or DATABASE_URL is missing or too short', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/db',
        JWT_SECRET: 'short',
      }),
    ).toThrow(/Invalid environment configuration/);
  });
});
