import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  addSessionToVaultCookie,
  buildVaultSetCookieHeader,
  changeAccountPassword,
  extractCookieValue,
  getAccountById,
  loginAccount,
  MULTI_SESSION_COOKIE_NAME,
  registerAccount,
  removeSessionFromVaultCookie,
  restoreMultiSessionsFromVault,
  switchActiveInVaultCookie,
  updateAccountSpreadsheet,
  validateSpreadsheetUrl,
  verifySessionToken,
  type PublicUserProfile,
} from '../../api/_lib/authService.ts';
import {
  buildTemplateSheets,
  generateSpreadsheetTemplateXlsx,
} from './spreadsheetTemplate';

function createTempStorePath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fmt-auth-test-'));
  return path.join(dir, 'accounts.json');
}

test('register, login, per-account spreadsheet isolation, and password change work securely', async () => {
  const storePath = createTempStorePath();
  const secret = 'test-signing-secret-32-bytes-long-abc';
  const opts = { storePath, sessionSecret: secret };

  // 1. Register user A
  const regA = await registerAccount({ username: 'andi_bisnis', password: 'Password123' }, opts);
  assert.equal(regA.status, 201);
  const userA = regA.body.user as PublicUserProfile;
  const tokenA = regA.body.token as string;
  assert.equal(userA.username, 'andi_bisnis');
  assert.equal(userA.spreadsheetConfig.appsScriptUrl, '');
  assert.ok(tokenA.includes('.'));

  // Token verification succeeds with valid secret and fails when tampered
  const verifiedA = verifySessionToken(tokenA, secret);
  assert.equal(verifiedA?.sub, userA.id);
  assert.equal(verifySessionToken(`${tokenA}tampered`, secret), null);

  // Duplicate registration (case-insensitive) fails with 409
  const dup = await registerAccount({ username: 'ANDI_BISNIS', password: 'Password456' }, opts);
  assert.equal(dup.status, 409);

  // Register user B
  const regB = await registerAccount({ username: 'siti.keuangan', password: 'SitiSecret99' }, opts);
  assert.equal(regB.status, 201);
  const userB = regB.body.user as PublicUserProfile;

  // Link separate spreadsheets to User A and User B
  const linkA = await updateAccountSpreadsheet(
    userA.id,
    {
      appsScriptUrl: 'https://script.google.com/macros/s/AKfycbUserA/exec',
      apiToken: 'token-A',
      spreadsheetName: 'Keuangan Andi',
    },
    opts
  );
  assert.equal(linkA.status, 200);

  const linkB = await updateAccountSpreadsheet(
    userB.id,
    {
      appsScriptUrl: 'https://script.google.com/macros/s/AKfycbUserB/exec',
      apiToken: 'token-B',
      spreadsheetName: 'Pembukuan Siti',
    },
    opts
  );
  assert.equal(linkB.status, 200);

  // Verify complete isolation between accounts
  const profileA = (getAccountById(userA.id, opts).body.user as PublicUserProfile);
  const profileB = (getAccountById(userB.id, opts).body.user as PublicUserProfile);
  assert.equal(profileA.spreadsheetConfig.appsScriptUrl, 'https://script.google.com/macros/s/AKfycbUserA/exec');
  assert.equal(profileA.spreadsheetConfig.spreadsheetName, 'Keuangan Andi');
  assert.equal(profileB.spreadsheetConfig.appsScriptUrl, 'https://script.google.com/macros/s/AKfycbUserB/exec');
  assert.equal(profileB.spreadsheetConfig.spreadsheetName, 'Pembukuan Siti');

  // Verify wrong password is rejected
  const badLogin = await loginAccount({ username: 'andi_bisnis', password: 'WrongPassword' }, opts);
  assert.equal(badLogin.status, 401);

  // Verify correct login succeeds
  const okLogin = await loginAccount({ username: 'andi_bisnis', password: 'Password123' }, opts);
  assert.equal(okLogin.status, 200);

  // Change password and verify old password no longer works
  const pwdRes = await changeAccountPassword(
    userA.id,
    { currentPassword: 'Password123', newPassword: 'NewStrongPassword!' },
    opts
  );
  assert.equal(pwdRes.status, 200);

  const oldPwdLogin = await loginAccount({ username: 'andi_bisnis', password: 'Password123' }, opts);
  assert.equal(oldPwdLogin.status, 401);
  const newPwdLogin = await loginAccount({ username: 'andi_bisnis', password: 'NewStrongPassword!' }, opts);
  assert.equal(newPwdLogin.status, 200);

  // Verify stored JSON file never contains plaintext passwords
  const rawStored = fs.readFileSync(storePath, 'utf8');
  assert.equal(rawStored.includes('Password123'), false);
  assert.equal(rawStored.includes('NewStrongPassword!'), false);
  assert.equal(rawStored.includes('SitiSecret99'), false);
});

test('validateSpreadsheetUrl accepts HTTPS public URLs and empty string, blocks HTTP/javascript/private hosts', () => {
  assert.equal(validateSpreadsheetUrl('').ok, true);
  assert.equal(validateSpreadsheetUrl('https://script.google.com/macros/s/abc/exec').ok, true);
  assert.equal(validateSpreadsheetUrl('http://script.google.com/macros/s/abc/exec').ok, false);
  assert.equal(validateSpreadsheetUrl('javascript:alert(1)').ok, false);
  assert.equal(validateSpreadsheetUrl('https://localhost/exec').ok, false);
  assert.equal(validateSpreadsheetUrl('https://127.0.0.1/exec').ok, false);
  assert.equal(validateSpreadsheetUrl('https://169.254.169.254/latest/meta-data').ok, false);
});

test('generateSpreadsheetTemplateXlsx produces a valid ZIP/OOXML workbook with all 8 required tabs', () => {
  const starterSheets = buildTemplateSheets('starter');
  assert.deepEqual(
    starterSheets.map((s) => s.name),
    [
      'Panduan_Setup',
      'Bagan_Akun',
      'Detail_Rekening',
      'Setoran',
      'Pengeluaran',
      'Transfer_Dana',
      'Jurnal_Manual',
      'Rekonsiliasi_Bank',
    ]
  );

  // Starter mode has starter accounts & bank details, and empty transaction sheets with proofUrl headers
  assert.ok(starterSheets[1].rows.length >= 10);
  assert.ok(starterSheets[2].rows.length >= 3);
  assert.equal(starterSheets[3].rows.length, 0);
  assert.equal(starterSheets[4].rows.length, 0);
  assert.ok(starterSheets[3].headers.includes('proofUrl'));
  assert.ok(starterSheets[4].headers.includes('proofUrl'));
  assert.ok(starterSheets[5].headers.includes('proofUrl'));
  assert.ok(starterSheets[6].headers.includes('proofUrl'));

  // Sample mode includes sample transactions
  const sampleSheets = buildTemplateSheets('sample');
  assert.ok(sampleSheets[3].rows.length > 0);
  assert.ok(sampleSheets[4].rows.length > 0);

  // Generated binary starts with PK\x03\x04 ZIP magic bytes and contains expected OOXML entries
  const xlsxBytes = generateSpreadsheetTemplateXlsx('starter');
  assert.equal(xlsxBytes[0], 0x50); // P
  assert.equal(xlsxBytes[1], 0x4b); // K
  assert.equal(xlsxBytes[2], 0x03);
  assert.equal(xlsxBytes[3], 0x04);

  const asAscii = Buffer.from(xlsxBytes).toString('utf8');
  assert.ok(asAscii.includes('[Content_Types].xml'));
  assert.ok(asAscii.includes('xl/workbook.xml'));
  assert.ok(asAscii.includes('xl/worksheets/sheet8.xml'));
  assert.ok(asAscii.includes('Bagan_Akun'));
  assert.ok(asAscii.includes('Rekonsiliasi_Bank'));
});

test('multi-account session vault supports adding accounts, 1-click switching, tamper rejection, and selective/all logout', async () => {
  const storePath = createTempStorePath();
  const secret = 'multi-account-vault-secret-32-bytes-xyz';
  const opts = { storePath, sessionSecret: secret };

  const reg1 = await registerAccount({ username: 'pribadi_budi', password: 'Password123' }, opts);
  const reg2 = await registerAccount({ username: 'toko_budi', password: 'Password456' }, opts);
  assert.equal(reg1.status, 201);
  assert.equal(reg2.status, 201);

  const user1 = reg1.body.user as PublicUserProfile;
  const token1 = reg1.body.token as string;
  const user2 = reg2.body.user as PublicUserProfile;
  const token2 = reg2.body.token as string;

  const vault1 = addSessionToVaultCookie(null, user1.id, token1, secret);
  const vault2 = addSessionToVaultCookie(vault1, user2.id, token2, secret);

  const setCookie = buildVaultSetCookieHeader(vault2);
  assert.ok(setCookie.includes(`${MULTI_SESSION_COOKIE_NAME}=`));
  assert.ok(setCookie.includes('HttpOnly'));
  assert.ok(setCookie.includes('Secure'));
  assert.ok(setCookie.includes('SameSite=None'));
  assert.ok(setCookie.includes('Partitioned'));

  const extracted = extractCookieValue(
    `other=1; ${MULTI_SESSION_COOKIE_NAME}=${encodeURIComponent(vault2)}`,
    MULTI_SESSION_COOKIE_NAME
  );
  assert.equal(extracted, vault2);

  const restored = restoreMultiSessionsFromVault(extracted, opts);
  assert.equal(restored.activeUserId, user2.id);
  assert.equal(restored.sessions.length, 2);
  assert.deepEqual(
    restored.sessions.map((s) => s.user.username),
    ['pribadi_budi', 'toko_budi']
  );

  const switched = switchActiveInVaultCookie(vault2, user1.id, secret);
  assert.equal(switched.ok, true);
  if (switched.ok) {
    const afterSwitch = restoreMultiSessionsFromVault(switched.cookieValue, opts);
    assert.equal(afterSwitch.activeUserId, user1.id);
    assert.equal(afterSwitch.sessions.length, 2);
  }

  const tamperedRestore = restoreMultiSessionsFromVault(`${vault2}corrupted`, opts);
  assert.equal(tamperedRestore.activeUserId, null);
  assert.equal(tamperedRestore.sessions.length, 0);

  const removedOne = removeSessionFromVaultCookie(vault2, user1.id, secret);
  assert.equal(removedOne.activeUserId, user2.id);
  assert.ok(removedOne.cookieValue);
  const afterRemoveOne = restoreMultiSessionsFromVault(removedOne.cookieValue, opts);
  assert.equal(afterRemoveOne.sessions.length, 1);
  assert.equal(afterRemoveOne.sessions[0].user.id, user2.id);

  const removedAll = removeSessionFromVaultCookie(vault2, 'all', secret);
  assert.equal(removedAll.cookieValue, null);
  assert.equal(removedAll.activeUserId, null);
  const clearHeader = buildVaultSetCookieHeader(null);
  assert.ok(clearHeader.includes('Max-Age=0'));
});

