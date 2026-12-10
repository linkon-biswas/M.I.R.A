import fs from 'fs';
import path from 'path';
import os from 'os';
import { assertDatabaseConfigured, loadEnvConfig, config } from '../src/config/env';
import { UserRepository } from '../src/auth/user.repository';
import * as dbModule from '../src/db';

describe('Environment Preloading & Database Configuration Guard', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = { ...originalEnv };
  });

  describe('DOTENV_CONFIG_PATH Preloading', () => {
    let tempEnvPath: string;

    beforeEach(() => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'env-test-'));
      tempEnvPath = path.join(tempDir, '.env.custom');
      fs.writeFileSync(tempEnvPath, 'CUSTOM_PRELOAD_KEY=preload_verified_123\n');
    });

    afterEach(() => {
      try {
        if (fs.existsSync(tempEnvPath)) {
          fs.unlinkSync(tempEnvPath);
          fs.rmdirSync(path.dirname(tempEnvPath));
        }
      } catch {
        // ignore cleanup errors
      }
    });

    it('honors externally supplied DOTENV_CONFIG_PATH', () => {
      process.env.DOTENV_CONFIG_PATH = tempEnvPath;
      loadEnvConfig();

      expect(process.env.CUSTOM_PRELOAD_KEY).toBe('preload_verified_123');
    });
  });

  describe('Development Startup Database Guard (assertDatabaseConfigured)', () => {
    it('throws safe error in development when DATABASE_URL is absent', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.DATABASE_URL;
      delete process.env.TEST_DATABASE_URL;

      expect(() => assertDatabaseConfigured()).toThrow(
        /DATABASE_URL is not configured\. PostgreSQL is required for persistent authentication/i
      );

      // Verify no secrets or credentials leaked in error message
      try {
        assertDatabaseConfigured();
      } catch (err: any) {
        expect(err.message).not.toContain('postgres://');
        expect(err.message).not.toContain('postgresql://');
        expect(err.message).not.toContain('password');
      }
    });

    it('does not throw in development when DATABASE_URL is provided', () => {
      process.env.NODE_ENV = 'development';
      process.env.DATABASE_URL = 'postgresql://localhost:5432/test_db';

      expect(() => assertDatabaseConfigured()).not.toThrow();
    });

    it('does not throw in test mode when DATABASE_URL is absent (preserving mock tests)', () => {
      process.env.NODE_ENV = 'test';
      delete process.env.DATABASE_URL;
      delete process.env.TEST_DATABASE_URL;

      expect(() => assertDatabaseConfigured()).not.toThrow();
    });
  });

  describe('UserRepository Missing-Database Guard', () => {
    it('refuses silent in-memory fallback in development when pool is absent', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.DATABASE_URL;
      delete process.env.TEST_DATABASE_URL;

      expect(() => new UserRepository()).toThrow(
        /Database connection required: DATABASE_URL is not configured/i
      );
    });

    it('permits in-memory fallback in test mode when pool is absent', () => {
      process.env.NODE_ENV = 'test';
      delete process.env.DATABASE_URL;
      delete process.env.TEST_DATABASE_URL;

      let repo: UserRepository | null = null;
      expect(() => {
        repo = new UserRepository();
      }).not.toThrow();
      expect(repo).toBeDefined();
    });

    it('uses case-insensitive LOWER(email) query against PostgreSQL', async () => {
      const mockQuery = jest.fn().mockResolvedValue({
        rows: [
          {
            id: 'usr_1',
            email: 'User@Example.com',
            password_hash: 'hashed',
            role: 'owner',
            created_at: new Date().toISOString(),
          },
        ],
      });

      const mockPool: any = { query: mockQuery };
      jest.spyOn(dbModule, 'getDbPool').mockReturnValue(mockPool);

      const repo = new UserRepository();
      const user = await repo.findByEmail('USER@EXAMPLE.COM');

      expect(user).toBeDefined();
      expect(mockQuery).toHaveBeenCalled();
      const sql = mockQuery.mock.calls[0][0];
      const params = mockQuery.mock.calls[0][1];

      expect(sql).toContain('LOWER(email) = LOWER($1)');
      expect(params).toEqual(['USER@EXAMPLE.COM']);

      jest.restoreAllMocks();
    });
  });
});
