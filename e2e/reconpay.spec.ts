import { expect, Page, test } from '@playwright/test';

async function enterUpiPin(page: Page, digits: string) {
  for (const ch of digits) {
    await page.getByTestId(`pin-key-${ch}`).click();
  }
  await page.getByTestId('pin-confirm-btn').click();
}

async function verifyBalanceOnDedicatedPage(
  page: Page,
  expectedBalanceText: string,
  testWrongPinFirst = false
) {
  await expect(page.getByTestId('revealed-balance')).toHaveCount(0);
  await expect(page.getByTestId('masked-balance')).toHaveCount(0);
  await page.getByTestId('action-check-balance').click();
  if (testWrongPinFirst) {
    await enterUpiPin(page, '9999');
    await expect(page.getByTestId('pin-error-text')).toContainText('Incorrect');
  }
  await enterUpiPin(page, '1234');
  await expect(page.getByTestId('balance-page-amount')).toContainText(expectedBalanceText, {
    timeout: 10000,
  });
  await page.getByTestId('balance-done-btn').click();
  await expect(page.getByTestId('home-user-name')).toBeVisible({ timeout: 10000 });
}

async function loginDemoAccount(page: Page, phone: string, expectedName: string) {
  await page.goto('/login');
  await expect(page.getByTestId(`demo-login-${phone}`)).toBeVisible({ timeout: 20000 });

  let otpRequestedForDemo = false;
  const onRequest = (req: import('@playwright/test').Request) => {
    if (req.url().includes('/api/v1/auth/otp/request')) {
      otpRequestedForDemo = true;
    }
  };
  page.on('request', onRequest);

  const demoResPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/auth/demo-login') && res.request().method() === 'POST'
  );
  await page.getByTestId(`demo-login-${phone}`).click();

  const demoRes = await demoResPromise;
  page.off('request', onRequest);
  expect(demoRes.status()).toBe(200);
  expect(otpRequestedForDemo).toBe(false);

  await expect(page.getByTestId('home-user-name')).toHaveText(expectedName, {
    timeout: 15000,
  });
  await expect(page.getByTestId('ws-status-pill')).toContainText('Live Sync', {
    timeout: 15000,
  });
}

async function assertSvgIconsVisible(page: Page) {
  const svgs = page.locator('svg');
  const count = await svgs.count();
  expect(count).toBeGreaterThanOrEqual(8);
  for (let i = 0; i < count; i += 1) {
    const svg = svgs.nth(i);
    if (await svg.isVisible()) {
      const box = await svg.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(0);
      expect(box!.height).toBeGreaterThan(0);
    }
  }
  const missingGlyph = await page.evaluate(() => document.body.innerText.includes('\uF33A'));
  expect(missingGlyph).toBe(false);
}

test.describe('ReconPay GPay UI + Java Backend E2E', () => {
  test('demo passwordless login (no OTP), visible SVG icons, multi-tab real-time P2P transfer, split reconciliation, and logout', async ({
    browser,
  }) => {
    const apiBase = `http://127.0.0.1:${process.env.E2E_BACKEND_PORT || 18080}`;
    const arunContext = await browser.newContext({
      viewport: { width: 430, height: 900 },
    });
    const priyaContext = await browser.newContext({
      viewport: { width: 430, height: 900 },
    });
    await arunContext.addInitScript((url) => {
      window.localStorage.setItem('reconpay.api.baseUrl', url);
    }, apiBase);
    await priyaContext.addInitScript((url) => {
      window.localStorage.setItem('reconpay.api.baseUrl', url);
    }, apiBase);

    const arunPage = await arunContext.newPage();
    const priyaPage = await priyaContext.newPage();

    const pageErrors: string[] = [];
    const unexpectedConsoleErrors: string[] = [];
    arunPage.on('pageerror', (err) => pageErrors.push(`Arun pageerror: ${err.message}`));
    priyaPage.on('pageerror', (err) => pageErrors.push(`Priya pageerror: ${err.message}`));
    arunPage.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('status of 401')) {
        unexpectedConsoleErrors.push(`Arun console.error: ${msg.text()}`);
      }
    });
    priyaPage.on('console', (msg) => {
      if (msg.type() === 'error') {
        unexpectedConsoleErrors.push(`Priya console.error: ${msg.text()}`);
      }
    });

    console.log('Step 1: Instant Demo Login (No OTP) for Prasanna & Eswar + Verify ReconPay Brand, 3 Demo Users & SVG Icons');
    await arunPage.goto('/login');
    await expect(arunPage.getByTestId('brand-title')).toHaveText('ReconPay', { timeout: 20000 });
    await expect(arunPage.getByTestId('demo-login-9876543215')).toContainText('Prasanna', {
      timeout: 20000,
    });
    await expect(arunPage.getByTestId('demo-login-9876543216')).toContainText('Eswar');
    await expect(arunPage.getByTestId('demo-login-9876543217')).toContainText('Swaminathan');
    await expect(arunPage.locator('[data-testid^="demo-login-"]')).toHaveCount(3);

    // Typing a demo phone on Sign In hides OTP controls and offers direct PIN login
    await arunPage.getByTestId('input-phone').fill('9876543217');
    await expect(arunPage.getByTestId('demo-bypass-banner')).toBeVisible();
    await expect(arunPage.getByTestId('request-otp-btn')).toHaveCount(0);
    await expect(arunPage.getByTestId('input-otp')).toHaveCount(0);
    await arunPage.getByTestId('input-phone').fill('');
    await expect(arunPage.getByTestId('request-otp-btn')).toBeVisible();

    await loginDemoAccount(arunPage, '9876543215', 'Prasanna');
    await expect(arunPage.getByTestId('home-brand-label')).toHaveText('ReconPay');
    await expect(arunPage.getByTestId('home-user-upi')).toContainText('prasanna@reconpay');
    await expect(arunPage.getByTestId('home-logout-btn')).toHaveCount(0);
    await expect(arunPage.getByTestId('revealed-balance')).toHaveCount(0);
    await expect(arunPage.getByTestId('masked-balance')).toHaveCount(0);
    const blueHeaderBox = await arunPage.getByTestId('home-blue-header').boundingBox();
    expect(blueHeaderBox).not.toBeNull();
    expect(blueHeaderBox!.height).toBeGreaterThanOrEqual(185);
    await assertSvgIconsVisible(arunPage);

    await loginDemoAccount(priyaPage, '9876543216', 'Eswar');
    await assertSvgIconsVisible(priyaPage);

    console.log('Step 2: PIN-protected balance check on dedicated /balance page');
    await verifyBalanceOnDedicatedPage(arunPage, '10,000.00', true);
    await verifyBalanceOnDedicatedPage(priyaPage, '10,000.00');

    console.log('Step 3: First-time ₹1 limit, receiver verification, and real-time unlock for P2P transfer');
    await arunPage.getByTestId('action-pay-phone').click();
    await arunPage.getByTestId('pay-contact-9876543216').click();
    await expect(arunPage.getByTestId('pay-verified-recipient')).toContainText('Banking name: Eswar');
    await expect(arunPage.getByTestId('pay-trust-banner')).toContainText(
      'First-time limit: ₹1.00 max to Eswar',
      { timeout: 10000 }
    );

    // First-time manual payment > ₹1 must be blocked until ₹1 trial + receiver verification
    await arunPage.getByTestId('pay-preset-500').click();
    await expect(arunPage.getByTestId('pay-amount-input')).toHaveValue('500');
    await arunPage.getByTestId('pay-amount-input').fill('250');
    await arunPage.getByTestId('pay-continue-btn').click();
    await expect(arunPage.getByTestId('pay-error-box')).toContainText('capped at ₹1.00');

    // Pay ₹1.00 verification trial first
    await arunPage.getByTestId('pay-preset-1').click();
    await expect(arunPage.getByTestId('pay-amount-input')).toHaveValue('1');
    await arunPage.getByTestId('pay-note-input').fill('Trial verification');
    await arunPage.getByTestId('pay-continue-btn').click();
    await enterUpiPin(arunPage, '1234');
    await expect(arunPage.getByTestId('p2p-success-screen')).toBeVisible({ timeout: 15000 });
    await expect(arunPage.getByTestId('payment-success-badge')).toBeVisible();
    await expect(arunPage.getByTestId('payment-confetti-0')).toBeAttached();
    await expect(arunPage.getByTestId('payment-success-amount')).toContainText('1.00', {
      timeout: 5000,
    });

    // Recipient Eswar receives instant verification request popup + pending banner
    await expect(priyaPage.getByTestId('realtime-toast-banner')).toBeVisible({ timeout: 10000 });
    await expect(priyaPage.getByTestId('realtime-toast-title')).toContainText(
      'Verify first-time sender'
    );
    await expect(priyaPage.getByTestId('realtime-toast-body')).toContainText('Prasanna sent');
    await priyaPage.getByTestId('realtime-toast-dismiss').click();

    await arunPage.getByTestId('p2p-done-btn').click();

    // Confirm additional manual payments remain locked until Eswar approves Prasanna
    await arunPage.getByTestId('action-pay-phone').click();
    await arunPage.getByTestId('pay-contact-9876543216').click();
    await expect(arunPage.getByTestId('pay-trust-banner')).toContainText(
      "Awaiting Eswar's authenticity approval",
      { timeout: 10000 }
    );
    await arunPage.getByTestId('pay-amount-input').fill('249');
    await arunPage.getByTestId('pay-continue-btn').click();
    await expect(arunPage.getByTestId('pay-error-box')).toContainText('Waiting for Eswar to verify');

    // Receiver Eswar verifies Prasanna as authentic right from Home banner
    await expect(priyaPage.getByTestId('verify-banner-9876543215')).toBeVisible({ timeout: 10000 });
    await priyaPage.getByTestId('verify-sender-btn-9876543215').click();
    await expect(priyaPage.getByTestId('verify-banner-9876543215')).toHaveCount(0, {
      timeout: 10000,
    });
    await expect(priyaPage.getByTestId('realtime-toast-banner')).toBeVisible({ timeout: 10000 });
    await expect(priyaPage.getByTestId('realtime-toast-title')).toContainText('Prasanna verified');
    await priyaPage.getByTestId('realtime-toast-dismiss').click();

    // Sender Prasanna receives instant approval popup & Pay screen unlocks without reload
    await expect(arunPage.getByTestId('realtime-toast-banner')).toBeVisible({ timeout: 10000 });
    await expect(arunPage.getByTestId('realtime-toast-title')).toContainText('Sender verified!');
    await arunPage.getByTestId('realtime-toast-dismiss').click();
    await expect(arunPage.getByTestId('pay-trust-banner')).toContainText(
      'Verified authentic by Eswar',
      { timeout: 10000 }
    );

    // Send larger amount (₹249.00) now that sender is verified authentic
    await arunPage.getByTestId('pay-note-input').fill('Coffee treat');
    await arunPage.getByTestId('pay-continue-btn').click();
    await enterUpiPin(arunPage, '1234');
    await expect(arunPage.getByTestId('p2p-success-screen')).toBeVisible({ timeout: 15000 });
    await expect(arunPage.getByTestId('payment-success-badge')).toBeVisible();
    await expect(arunPage.getByTestId('payment-confetti-0')).toBeAttached();
    await expect(arunPage.getByTestId('payment-success-amount')).toContainText('249.00', {
      timeout: 5000,
    });

    // Recipient Eswar receives instant popup for ₹249.00 without reloading
    await expect(priyaPage.getByTestId('realtime-toast-banner')).toBeVisible({ timeout: 10000 });
    await expect(priyaPage.getByTestId('realtime-toast-title')).toContainText('Money received');
    await expect(priyaPage.getByTestId('realtime-toast-body')).toContainText('Prasanna sent you');
    await expect(priyaPage.getByTestId('realtime-toast-body')).toContainText('249.00');
    await priyaPage.getByTestId('realtime-toast-dismiss').click();

    await arunPage.getByTestId('p2p-done-btn').click();
    await verifyBalanceOnDedicatedPage(arunPage, '9,750.00');

    // Tap Recent Transaction row on Home to inspect Receipt Modal
    await arunPage.locator('[data-testid^="ledger-row-"]').first().click();
    await expect(arunPage.getByTestId('tx-detail-modal')).toBeVisible();
    await arunPage.getByTestId('tx-detail-close').click();

    await verifyBalanceOnDedicatedPage(priyaPage, '10,250.00');

    console.log('Step 4: Split v1 create & pay');
    await arunPage.getByTestId('action-new-split').click();
    await arunPage.getByTestId('split-title-input').fill('Goa Trip');
    await arunPage.getByTestId('split-total-input').fill('400');
    await arunPage.getByTestId('split-friend-9876543216').click();
    await expect(arunPage.getByTestId('split-equal-preview')).toContainText('200.00 each');
    await arunPage.getByTestId('create-split-submit-btn').click();

    await expect(arunPage.getByTestId('split-detail-title')).toHaveText('Goa Trip', {
      timeout: 15000,
    });
    await expect(arunPage.getByTestId('split-detail-version')).toHaveText('v1');
    await expect(arunPage.getByTestId('split-progress-bar')).toContainText('50% settled');
    const splitUrl = arunPage.url();
    const splitId = splitUrl.split('/').pop()!;
    console.log('Created splitId:', splitId);

    await expect(priyaPage.getByTestId('realtime-toast-banner')).toBeVisible({ timeout: 10000 });
    await expect(priyaPage.getByTestId('realtime-toast-title')).toContainText('New split request');
    await expect(priyaPage.getByTestId('realtime-toast-body')).toContainText('Goa Trip');
    await priyaPage.getByTestId('realtime-toast-dismiss').click();

    const priyaBanner = priyaPage.getByTestId(`pending-banner-${splitId}`);
    await expect(priyaBanner).toBeVisible({ timeout: 10000 });
    await priyaPage.getByTestId(`quick-pay-split-${splitId}`).click();
    await enterUpiPin(priyaPage, '1234');
    await expect(priyaBanner).toHaveCount(0, { timeout: 10000 });

    await expect(arunPage.getByTestId('realtime-toast-banner')).toBeVisible({ timeout: 10000 });
    await expect(arunPage.getByTestId('realtime-toast-body')).toContainText('Eswar paid');
    await arunPage.getByTestId('realtime-toast-dismiss').click();

    await verifyBalanceOnDedicatedPage(priyaPage, '10,050.00');

    await expect(arunPage.getByTestId('split-detail-status')).toHaveText('SETTLED', {
      timeout: 10000,
    });

    console.log('Step 5: Increase split v1 -> v2 (consent-first)');
    await arunPage.getByTestId('increase-total-input').fill('500');
    await arunPage.getByTestId('increase-submit-btn').click();
    await expect(arunPage.getByTestId('split-detail-version')).toHaveText('v2', {
      timeout: 10000,
    });
    await expect(arunPage.getByTestId('split-detail-status')).toHaveText('ACTIVE');

    await expect(priyaPage.getByTestId('realtime-toast-banner')).toBeVisible({ timeout: 10000 });
    await expect(priyaPage.getByTestId('realtime-toast-title')).toContainText('Split updated');
    await priyaPage.getByTestId('realtime-toast-dismiss').click();

    await expect(priyaPage.getByTestId(`quick-pay-split-${splitId}`)).toContainText('50.00', {
      timeout: 10000,
    });

    await priyaPage.getByTestId(`quick-pay-split-${splitId}`).click();
    await enterUpiPin(priyaPage, '1234');
    await expect(priyaPage.getByTestId(`quick-pay-split-${splitId}`)).toHaveCount(0, {
      timeout: 10000,
    });
    await expect(arunPage.getByTestId('realtime-toast-banner')).toBeVisible({ timeout: 10000 });
    await arunPage.getByTestId('realtime-toast-dismiss').click();

    await verifyBalanceOnDedicatedPage(priyaPage, '10,000.00');
    await expect(arunPage.getByTestId('split-detail-status')).toHaveText('SETTLED', {
      timeout: 10000,
    });

    console.log('Step 6: Reduce split v2 -> v3 (solvency + PIN + refund + celebration animation)');
    await arunPage.getByTestId('reduce-total-input').fill('300');
    await arunPage.getByTestId('reduce-preview-btn').click();
    await expect(arunPage.getByTestId('solvency-preview-card')).toContainText(
      'Solvency Check Passed',
      { timeout: 10000 }
    );
    await expect(arunPage.getByTestId('solvency-preview-card')).toContainText('100.00');
    await arunPage.getByTestId('confirm-solvency-pin-btn').click();
    await enterUpiPin(arunPage, '1234');

    await expect(arunPage.getByTestId('refund-success-screen')).toBeVisible({ timeout: 15000 });
    await expect(arunPage.getByTestId('payment-success-badge')).toBeVisible();
    await expect(arunPage.getByTestId('payment-confetti-0')).toBeAttached();
    await expect(arunPage.getByTestId('payment-success-amount')).toContainText('100.00', {
      timeout: 5000,
    });
    await expect(arunPage.getByTestId('refund-success-screen')).toContainText('Refunded to Eswar');

    await expect(priyaPage.getByTestId('realtime-toast-banner')).toBeVisible({ timeout: 10000 });
    await expect(priyaPage.getByTestId('realtime-toast-title')).toContainText('Split reduced');
    await expect(priyaPage.getByTestId('realtime-toast-body')).toContainText('100.00');
    await priyaPage.getByTestId('realtime-toast-dismiss').click();

    await arunPage.getByTestId('refund-done-btn').click();
    await expect(arunPage.getByTestId('split-detail-version')).toHaveText('v3', {
      timeout: 10000,
    });
    await verifyBalanceOnDedicatedPage(priyaPage, '10,100.00');

    console.log('Step 7: Delete split v3 -> v4 (solvency + PIN + full refund + celebration animation)');
    await arunPage.getByTestId('delete-preview-btn').click();
    await expect(arunPage.getByTestId('solvency-preview-card')).toContainText('150.00', {
      timeout: 10000,
    });
    await arunPage.getByTestId('confirm-solvency-pin-btn').click();
    await enterUpiPin(arunPage, '1234');

    await expect(arunPage.getByTestId('refund-success-screen')).toBeVisible({ timeout: 15000 });
    await expect(arunPage.getByTestId('payment-success-badge')).toBeVisible();
    await expect(arunPage.getByTestId('payment-confetti-0')).toBeAttached();
    await expect(arunPage.getByTestId('payment-success-amount')).toContainText('150.00', {
      timeout: 5000,
    });
    await expect(arunPage.getByTestId('refund-success-screen')).toContainText('Refunded to Eswar');

    await expect(priyaPage.getByTestId('realtime-toast-banner')).toBeVisible({ timeout: 10000 });
    await expect(priyaPage.getByTestId('realtime-toast-title')).toContainText('Split deleted');
    await expect(priyaPage.getByTestId('realtime-toast-body')).toContainText('150.00');
    await priyaPage.getByTestId('realtime-toast-dismiss').click();

    await arunPage.getByTestId('refund-done-btn').click();
    await expect(arunPage.getByTestId('split-detail-status')).toHaveText('DELETED', {
      timeout: 10000,
    });
    await verifyBalanceOnDedicatedPage(priyaPage, '10,250.00');

    console.log('Step 8: Profile QR check + Logout strictly via Profile screen');
    await arunPage.goto('/');
    await expect(arunPage.getByTestId('home-profile-btn')).toBeVisible({ timeout: 10000 });
    await arunPage.getByTestId('home-profile-btn').click();
    await expect(arunPage.getByTestId('profile-user-name')).toHaveText('Prasanna', {
      timeout: 10000,
    });
    await expect(arunPage.getByTestId('profile-upi-qr')).toBeVisible();
    await arunPage.getByTestId('profile-logout-btn').click();
    await expect(arunPage.getByTestId('request-otp-btn')).toBeVisible({ timeout: 10000 });

    await expect(priyaPage.getByTestId('home-logout-btn')).toHaveCount(0);
    await priyaPage.getByTestId('home-profile-btn').click();
    await priyaPage.getByTestId('profile-logout-btn').click();
    await expect(priyaPage.getByTestId('request-otp-btn')).toBeVisible({ timeout: 10000 });

    expect(pageErrors).toEqual([]);
    expect(unexpectedConsoleErrors).toEqual([]);
    await arunContext.close();
    await priyaContext.close();
  });

  test('new registration skips PIN before OTP, sets PIN on dedicated screen, and resets PIN via Forgot PIN OTP', async ({
    browser,
  }) => {
    const apiBase = `http://127.0.0.1:${process.env.E2E_BACKEND_PORT || 18080}`;
    const ctx = await browser.newContext({
      viewport: { width: 430, height: 900 },
    });
    await ctx.addInitScript((url) => {
      window.localStorage.setItem('reconpay.api.baseUrl', url);
    }, apiBase);
    const page = await ctx.newPage();

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/login');
    await page.getByTestId('tab-register').click();

    // Registration form must NOT ask for PIN on the OTP screen
    await expect(page.getByTestId('input-pin')).toHaveCount(0);

    await page.getByTestId('input-name').fill('Kiran Dev');
    await page.getByTestId('input-phone').fill('9876543299');

    const regOtpPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/otp/request') && res.request().method() === 'POST'
    );
    await page.getByTestId('request-otp-btn').click();
    const regOtpPayload = await (await regOtpPromise).json();
    const regOtp: string = regOtpPayload.data.demoOtp;
    expect(regOtp).toMatch(/^\d{6}$/);

    // Still no PIN input during OTP verification step for registration
    await expect(page.getByTestId('input-pin')).toHaveCount(0);
    await page.getByTestId('input-otp').fill(regOtp);
    await page.getByTestId('auth-submit-btn').click();

    // Navigates to Create PIN page after submitting OTP
    await expect(page.getByTestId('create-pin-title')).toHaveText('Create Your UPI PIN', {
      timeout: 10000,
    });
    await page.getByTestId('create-pin-input').fill('2468');
    await page.getByTestId('confirm-pin-input').fill('9999');
    await page.getByTestId('create-pin-submit-btn').click();
    await expect(page.getByTestId('create-pin-error')).toContainText('do not match');

    await page.getByTestId('confirm-pin-input').fill('2468');
    await page.getByTestId('create-pin-submit-btn').click();

    await expect(page.getByTestId('home-user-name')).toHaveText('Kiran Dev', {
      timeout: 15000,
    });

    // Logout via Profile
    await page.getByTestId('home-profile-btn').click();
    await page.getByTestId('profile-logout-btn').click();
    await expect(page.getByTestId('forgot-pin-link')).toBeVisible({ timeout: 10000 });

    // Forgot PIN with OTP -> Create New PIN
    await page.getByTestId('forgot-pin-link').click();
    await page.getByTestId('forgot-phone-input').fill('9876543299');

    const resetOtpPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/otp/request') && res.request().method() === 'POST'
    );
    await page.getByTestId('forgot-request-otp-btn').click();
    const resetOtpPayload = await (await resetOtpPromise).json();
    const resetOtp: string = resetOtpPayload.data.demoOtp;
    expect(resetOtp).toMatch(/^\d{6}$/);

    await expect(page.getByTestId('forgot-otp-sent-banner')).toBeVisible();
    const visibleBody = await page.evaluate(() => document.body.innerText);
    expect(visibleBody).not.toContain(resetOtp);

    await page.getByTestId('forgot-otp-input').fill(resetOtp);
    await page.getByTestId('forgot-verify-btn').click();

    await expect(page.getByTestId('create-pin-title')).toHaveText('Create New UPI PIN', {
      timeout: 10000,
    });
    await page.getByTestId('create-pin-input').fill('8642');
    await page.getByTestId('confirm-pin-input').fill('8642');
    await page.getByTestId('create-pin-submit-btn').click();

    await expect(page.getByTestId('home-user-name')).toHaveText('Kiran Dev', {
      timeout: 15000,
    });

    // Confirm old PIN (2468) fails and new PIN (8642) works on /balance
    await page.getByTestId('action-check-balance').click();
    await enterUpiPin(page, '2468');
    await expect(page.getByTestId('pin-error-text')).toContainText('Incorrect');
    await enterUpiPin(page, '8642');
    await expect(page.getByTestId('balance-page-amount')).toContainText('10,000.00', {
      timeout: 10000,
    });

    // Regular (non-demo) users still require OTP for standard Sign In
    await page.getByTestId('balance-done-btn').click();
    await page.getByTestId('home-profile-btn').click();
    await page.getByTestId('profile-logout-btn').click();
    await page.getByTestId('input-phone').fill('9876543299');
    await expect(page.getByTestId('demo-bypass-banner')).toHaveCount(0);
    await expect(page.getByTestId('request-otp-btn')).toBeVisible();

    const loginOtpPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/otp/request') && res.request().method() === 'POST'
    );
    await page.getByTestId('request-otp-btn').click();
    const loginOtpPayload = await (await loginOtpPromise).json();
    const loginOtp: string = loginOtpPayload.data.demoOtp;
    expect(loginOtp).toMatch(/^\d{6}$/);

    await page.getByTestId('input-otp').fill(loginOtp);
    await page.getByTestId('input-pin').fill('8642');
    await page.getByTestId('auth-submit-btn').click();
    await expect(page.getByTestId('home-user-name')).toHaveText('Kiran Dev', {
      timeout: 15000,
    });

    // Scan & Pay bypasses the ₹1 first-time cap on a brand-new recipient
    await page.getByTestId('action-scan-pay').click();
    await page.getByTestId('scan-tab-myqr').click();
    await expect(page.getByTestId('my-upi-qr-card')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('scan-tab-scanner').click();
    await expect(page.getByTestId('scan-friend-qr-9876543217')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('scan-friend-qr-9876543217').click();

    await expect(page.getByTestId('pay-scan-mode-badge')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('pay-trust-banner')).toHaveCount(0);
    await page.getByTestId('pay-amount-input').fill('150');
    await page.getByTestId('pay-continue-btn').click();
    await enterUpiPin(page, '8642');
    await expect(page.getByTestId('p2p-success-screen')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('payment-success-amount')).toContainText('150.00', {
      timeout: 5000,
    });
    await page.getByTestId('p2p-done-btn').click();

    await page.getByTestId('action-check-balance').click();
    await enterUpiPin(page, '8642');
    await expect(page.getByTestId('balance-page-amount')).toContainText('9,850.00', {
      timeout: 10000,
    });
    await page.getByTestId('balance-done-btn').click();

    expect(pageErrors).toEqual([]);
    await ctx.close();
  });
});
