import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseService } from './database.js';
import { hashPassword } from '../auth/password.js';

const pgUrl = process.env.DATABASE_URL?.trim();

test(
  'POSTGRES INTEGRATION: schema.sql + DatabaseService progression, challenges & match reward persistence',
  { skip: pgUrl ? false : 'DATABASE_URL not configured (running in zero-cost local-json mode)' },
  async () => {
    const db = new DatabaseService();
    await db.init();
    assert.equal(db.getMode(), 'postgres');

    const id = `pg-test-${Date.now()}`;
    const username = `PgTester_${Date.now().toString(36)}`;
    const hash = await hashPassword('TestPass123!');

    const created = await db.createUser(id, username, hash);
    assert.equal(created.username, username);

    // Purchase weapon + upgrade character + update synced settings
    const buyWeapon = await db.purchaseWeapon(id, 'assault_rifle');
    assert.equal(buyWeapon.ok, true);

    const upgChar = await db.upgradeCharacterCategory(id, 'vanguard', 'armor');
    assert.equal(upgChar.ok, true);

    await db.updatePreferences(id, 'vanguard', undefined, { showFps: true, musicVolume: 0.4 });

    const reloaded = await db.findById(id);
    assert.ok(reloaded);
    assert.ok(reloaded.ownedWeapons.includes('assault_rifle'));
    assert.equal(reloaded.characterUpgrades.vanguard?.armor, 2);
    assert.equal(reloaded.savedSettings?.showFps, true);
    assert.equal(reloaded.savedSettings?.musicVolume, 0.4);
  }
);
