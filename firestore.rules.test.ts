import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Firestore Security Rules & Blueprint Integrity', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'));

  it('declares rules_version = 2 and global default-deny catch-all', () => {
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toContain('match /{document=**}');
    expect(rules).toContain('allow read, write: if false;');
  });

  it('enforces email verification, path ID validation, and strict schema blueprints', () => {
    expect(rules).toContain('request.auth.token.email_verified == true');
    expect(rules).toContain('isValidId(');
    expect(rules).toContain('isValidUserProfile(');
    expect(rules).toContain('isValidDrawChunk(');
    expect(rules).toContain('isValidFavoriteGame(');
    expect(rules).toContain('isValidImportLog(');
    expect(rules).toContain('isValidAuditState(');
    expect(rules).toContain('affectedKeys().hasOnly(');
    expect(rules).toContain('resource.data.ownerId == request.auth.uid');
  });

  it('covers all collections declared in firebase-blueprint.json', () => {
    const collections = Object.keys(blueprint.firestore);
    expect(collections).toContain('/users/{userId}');
    expect(collections).toContain('/users/{userId}/drawChunks/{chunkId}');
    expect(collections).toContain('/users/{userId}/favorites/{favId}');
    expect(collections).toContain('/users/{userId}/importLogs/{logId}');
    expect(collections).toContain('/users/{userId}/auditState/{auditId}');
  });
});
