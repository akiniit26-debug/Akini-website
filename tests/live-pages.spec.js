const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, '../products.json'), 'utf8'));

async function installSupabaseMock(page, source) {
  // Install the test client before document scripts and block every CDN URL
  // containing supabase-js so the real SDK cannot replace the deterministic mock.
  await page.addInitScript(source);
  await page.route('**/*supabase-js*', route => route.abort());
}

test('catalogue product images use Amazon CDN or the AKINI-created placeholder only', () => {
  const rejected = catalogue.filter(product => {
    try {
      const url = new URL(product.image);
      return !(url.protocol === 'https:' && (url.hostname === 'm.media-amazon.com' ||
        (url.hostname === 'akini.eu' && url.pathname === '/product-image-placeholder.svg')));
    } catch { return true; }
  }).map(product => ({ id: product.id, image: product.image }));
  expect(rejected, 'Third-party retailer/manufacturer image hotlinks must not enter the catalogue').toEqual([]);
});
test('catalogue image source and rights audit metadata are complete', () => {
  const missing = catalogue.filter(product => !product.image_source || !product.image_license_status)
    .map(product => product.id);
  expect(missing, 'Every product image must have source and rights-status metadata').toEqual([]);
});
test('known third-party retailer image hotlinks stay replaced by AKINI-owned placeholders', () => {
  test.skip(catalogue.length === 0, 'No active catalogue products during affiliate reset');
  const ids = [
    'brita-aluna-white-filter-jug-24l',
    'anker-633-magnetic-battery-10000mah',
    'teehon-rfid-wallet-b0bwf23fp4',
    'yankee-candle-midsummers-night-large-jar'
  ];
  for (const id of ids) {
    const product = catalogue.find(item => item.id === id);
    expect(product, 'Expected legacy third-party image product '+id).toBeTruthy();
    expect(product.image).toBe('https://akini.eu/product-image-placeholder.svg');
    expect(product.image_license_status).toBe('placeholder_only_original_akini_asset');
  }
});

if (!Array.isArray(catalogue)) {
  throw new Error('products.json must be a JSON list.');
}
const pages = [
  '/', '/index-it.html',
  '/guides.html','/guides-it.html',
  '/air-fryer-comparison-guide.html','/air-fryer-comparison-guide-it.html',
  '/dog-harness-fit-guide.html','/dog-harness-fit-guide-it.html',
  '/cat-litter-box-guide.html','/cat-litter-box-guide-it.html',
  '/pet-carrier-travel-guide.html','/pet-carrier-travel-guide-it.html',
  '/pet-grooming-tools-guide.html','/pet-grooming-tools-guide-it.html',
  '/small-space-storage-guide.html','/small-space-storage-guide-it.html',
  '/kitchen-essentials-guide.html','/kitchen-essentials-guide-it.html',
  '/home-cleaning-tools-guide.html','/home-cleaning-tools-guide-it.html',
  '/reusable-everyday-items-guide.html','/reusable-everyday-items-guide-it.html',
  '/home-office-setup-guide.html','/home-office-setup-guide-it.html',
  '/travel-organiser-guide.html','/travel-organiser-guide-it.html',
  '/dog-snuffle-mat-guide.html','/dog-snuffle-mat-guide-it.html',
  '/about.html','/about-it.html','/contact.html','/contact-it.html',
  '/privacy-policy.html','/privacy-policy-it.html','/terms.html','/terms-it.html',
  '/cookie-policy.html','/cookie-policy-it.html',
  '/affiliate-disclosure.html','/affiliate-disclosure-it.html',
  '/editorial-policy.html','/editorial-policy-it.html','/akini-control-7f3c9a2d81b6.html'
];

for (const path of pages) {
  test(`live page renders without horizontal overflow: ${path}`, async ({ page }) => {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(response, `No response for ${path}`).not.toBeNull();
    expect(response.status(), `HTTP status for ${path}`).toBeLessThan(400);
    await expect(page.locator('body')).toBeVisible();
    const title = await page.title();
    expect(title.trim().length, `Missing title on ${path}`).toBeGreaterThan(3);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    expect(overflow, `Horizontal overflow on ${path}`).toBe(false);
  });
}


test.describe('localized homepage runtime and catalogue hydration', () => {
  for (const path of ['/', '/index-it.html']) {
    test(`homepage scripts, live products, filters and controls work on ${path}`, async ({ page }) => {
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.goto(path, { waitUntil: 'domcontentloaded' });

      const grid = page.locator('#productGrid');
      await expect(grid).toHaveAttribute('data-catalogue-loaded', 'true', { timeout: 20000 });
      await expect(grid).toHaveAttribute('data-catalogue-source', 'supabase', { timeout: 20000 });
      const liveProductCount = await grid.locator('.product').count();
      if (catalogue.length === 0) {
        expect(liveProductCount, 'No product cards should remain while the affiliate catalogue is empty').toBe(0);
        await expect(grid).toHaveAttribute('data-catalogue-updated', '0');
        expect(await grid.locator('.product-price').count()).toBe(0);
        expect(await grid.locator('.rating-line').count()).toBe(0);
        return;
      }
      expect(liveProductCount, 'The live catalogue must contain products when products.json is populated').toBeGreaterThan(0);
      await expect(grid).toHaveAttribute('data-catalogue-updated', String(liveProductCount));
      // Price and rating fields are part of the current catalogue UI; the catalogue remains responsible for supplying only verified values.
      expect(await grid.locator('.product-price').count()).toBeGreaterThan(0);
      expect(await grid.locator('.rating-line').count()).toBeGreaterThan(0);
      await expect(grid.locator('a.visit')).toHaveCount(liveProductCount);
      await expect(grid.locator('.add-cart')).toHaveCount(0);
      await expect(grid.locator('.image-shop-link')).toHaveCount(liveProductCount);
      for (const card of await grid.locator('.product').all()) {
        const productImage = await card.locator('.product-image img').getAttribute('src');
        const parsedProductImage = new URL(productImage, page.url());
        expect(['m.media-amazon.com', 'akini.eu']).toContain(parsedProductImage.hostname);
        if (parsedProductImage.hostname === 'akini.eu') {
          expect(parsedProductImage.pathname).toBe('/product-image-placeholder.svg');
        }
        const imageDestination = await card.locator('.image-shop-link').getAttribute('href');
        const shopDestination = await card.locator('a.visit').getAttribute('href');
        expect(imageDestination, 'Product image must open the same affiliate destination as the shop link').toBe(shopDestination);
        await expect(card.locator('.image-shop-link')).toHaveAttribute('target', '_blank');
        await expect(card.locator('.image-shop-link')).toHaveAttribute('rel', /sponsored/);
        await expect(card.locator('.product-image img')).toHaveAttribute('onerror', /style.display/);
      }
      await expect(grid.locator('.save')).toHaveCount(liveProductCount);

      expect(pageErrors, `JavaScript runtime errors on ${path}`).toEqual([]);
    });
  }
});

test.describe('homepage product interactions', () => {
  for (const locale of [{ path: '/', all: 'All', allLabel: 'All' }, { path: '/index-it.html', all: 'All', allLabel: 'Tutti i prodotti' }]) {
    test(`product filters, search and wishlist work on ${locale.path}`, async ({ page }) => {
      test.skip(catalogue.length === 0, 'No active products during affiliate reset');
      await page.goto(locale.path, { waitUntil: 'domcontentloaded' });
      // Both homepages hydrate the existing fallback cards in place from Supabase.
      await expect(page.locator('#productGrid')).toHaveAttribute('data-catalogue-loaded', 'true', { timeout: 20000 });
      await expect(page.locator('#productGrid')).toHaveAttribute('data-catalogue-source', 'supabase', { timeout: 20000 });
      const cards = page.locator('#productGrid .product');
      await expect(cards.first()).toBeVisible();
      await expect(cards).not.toHaveCount(0);
      await expect(cards.first()).toBeVisible();

      const expectedCatCount = await cards.evaluateAll(items => items.filter(card => (card.dataset.subcategory || '').toLowerCase().includes('cat')).length);
      expect(expectedCatCount, 'The live catalogue should include cat products for the filter test').toBeGreaterThan(0);
      await page.locator('[data-filter="Cats"]').click();
      await expect(page.locator('#productGrid .product:visible')).toHaveCount(expectedCatCount);
      await expect(page.locator('#productGrid .product:visible h3')).toContainText(['Catit', 'PETKIT']);

      await expect(page.locator(`[data-filter="${locale.all}"]`)).toHaveText(locale.allLabel);
      await page.locator(`[data-filter="${locale.all}"]`).click();
      await page.locator('#catalogSearchInput').fill('catit');
      await expect(page.locator('#productGrid .product:visible')).toHaveCount(1);
      await expect(page.locator('#productGrid .product:visible h3')).toContainText('Catit');

      await page.locator('#catalogSearchInput').fill('');
      const firstProductCard = cards.first();
      const firstProductId = await firstProductCard.getAttribute('data-product-id');
      const firstProductName = await firstProductCard.locator('h3').innerText();
      const stableFirstProductCard = page.locator('#productGrid .product[data-product-id="' + firstProductId + '"]');
      await expect(stableFirstProductCard).toBeVisible();
      await expect(stableFirstProductCard.locator('.image-shop-link')).toHaveAttribute('href', /https:\/\//);
      await expect(page.locator('#sortProducts')).toHaveCount(1);
      await expect(page.locator('#cartDialog')).toHaveCount(0);
      await expect(page.locator('.header-actions button')).toHaveCount(1);

      await stableFirstProductCard.locator('.save').click();
      await page.locator('.header-actions button').first().click();
      await expect(page.locator('#wishlistDialog')).toBeVisible();
      await expect(page.locator('#wishlistItems')).toContainText(firstProductName);
      await expect(page.locator('#wishlistItems img')).toHaveCount(1);
    });
  }
  test('Black Friday controls are absent until verified offers exist', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const blackFridayControls = page.locator('[data-filter="BlackFriday"]');
    await expect(blackFridayControls).toHaveCount(0);
  });
});


test.describe('language selector on every EU homepage', () => {
  for (const path of ['/', '/index-it.html']) {
    test(`searchable language picker is available on ${path}`, async ({ page }) => {
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.goto(path, { waitUntil: 'domcontentloaded' });

      await expect(page.locator('#lang')).toBeAttached();
      await expect(page.locator('.akini-language-trigger'), `Missing language picker on ${path}`).toBeVisible();
      const state = await page.evaluate(() => ({
        optionCount: document.querySelectorAll('#lang option').length,
        pickerCount: document.querySelectorAll('.akini-language-trigger').length,
        languageRegistryCount: window.AKINI_LANGUAGES?.length || 0
      }));
      expect(state.optionCount, `Expected 2 native language options on ${path}`).toBe(2);
      expect(state.pickerCount).toBe(1);
      expect(pageErrors, `JavaScript runtime errors on ${path}`).toEqual([]);
    });
  }
});

test('language picker switches between English and Italian only', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const trigger = page.locator('.akini-language-trigger');
  await expect(trigger).toBeVisible();
  await trigger.click();
  const search = page.locator('.akini-language-search');
  await expect(search).toBeVisible();
  await search.fill('Italiano');
  await expect(page.locator('.akini-language-option')).toHaveCount(1);
  await page.locator('.akini-language-option').click();
  await page.waitForURL('**/index-it.html');
  await expect(page.locator('.akini-language-trigger')).toBeVisible();
  await page.locator('.akini-language-trigger').click();
  await page.locator('.akini-language-search').fill('English');
  await expect(page.locator('.akini-language-option')).toHaveCount(1);
  await page.locator('.akini-language-option').click();
  await page.waitForURL('**/');
  await expect(page.locator('.akini-language-trigger')).toBeVisible();
});

test('admin manager denies an authenticated non-admin account', async ({ page }) => {
  await installSupabaseMock(page, `window.__akiniSignOutCount=0;window.AKINI_SUPABASE={url:'https://test.supabase.co',publishableKey:'test-publishable-key',adminUserId:'8fbdc735-aac6-48f6-a5ad-bdbdeae6585a'};window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'00000000-0000-4000-8000-000000000001',app_metadata:{}}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>{window.__akiniSignOutCount++;return {error:null}},signInWithPassword:async()=>({error:{message:'Invalid login credentials'}})},from:()=>({select:()=>({order:()=>({order:async()=>({data:[],error:null})})})})})};`);
  await page.goto('/akini-control-7f3c9a2d81b6.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#authBox')).toBeVisible();
  await expect(page.locator('#sessionBox')).toBeHidden();
  await expect(page.locator('#manager')).toBeHidden();
  await expect(page.locator('#status')).toContainText('Access denied');
  expect(await page.evaluate(() => window.__akiniSignOutCount)).toBe(1);
});

test('authorised admin can add, edit and delete catalogue products', async ({ page }) => {
  await installSupabaseMock(page, `window.AKINI_SUPABASE={url:'https://test.supabase.co',publishableKey:'test-publishable-key',adminUserId:'8fbdc735-aac6-48f6-a5ad-bdbdeae6585a'};window.__akiniMockRows=[{id:'sample-pet-product',name:'Sample Pet Product',category:'Pets',image:'https://m.media-amazon.com/images/I/sample.jpg',url:'https://example.com/product',asin:null,active:true,extra:{image_source:'Amazon.it exact ASIN image; licence/source to be confirmed',price:'€12.00',rating:4.5,review_count:20}}];window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'8fbdc735-aac6-48f6-a5ad-bdbdeae6585a',app_metadata:{akini_role:'admin'}}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null}),signInWithPassword:async()=>({error:null})},functions:{invoke:async()=>({data:{languages_completed:['it'],products:1},error:null})},from:()=>({select(){return this},order(){return this},range(){return this},then(resolve){resolve({data:window.__akiniMockRows.map(row=>({...row,extra:{...row.extra}})),error:null})},upsert:async row=>{const index=window.__akiniMockRows.findIndex(item=>item.id===row.id);if(index>=0)window.__akiniMockRows[index]=row;else window.__akiniMockRows.push(row);return {error:null}},delete(){return {eq:async(_column,id)=>{window.__akiniMockRows=window.__akiniMockRows.filter(row=>row.id!==id);return {error:null}}}}})})};`);
  await page.goto('/akini-control-7f3c9a2d81b6.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#manager')).toBeVisible();
  await expect(page.locator('#list .item')).toHaveCount(1);

  await page.locator('#name').fill('AKINI Test Product');
  await page.locator('#category').selectOption('Home');
  await page.locator('#asin').fill('B000000001');
  await page.locator('#image').fill('https://www.costco.co.kr/images/test.jpg');
  await page.locator('#imageSource').fill('Retailer image; no permission');
  await page.locator('#url').fill('https://www.amazon.it/dp/B000000001?tag=akiniit26-21');
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page.locator('#status')).toContainText('Third-party retailer image URLs are blocked');
  await expect(page.locator('#list .item')).toHaveCount(1);
  await page.locator('#image').fill('https://m.media-amazon.com/images/I/test.jpg');
  await page.locator('#imageSource').fill('Test fixture only; not a production rights claim.');
  await page.locator('#imageSource').fill('Amazon.it exact ASIN product advertising content');
  await page.locator('#imageLicenseStatus').selectOption('amazon_program_content_rights_not_yet_verified');
  await page.locator('#url').fill('https://www.amazon.it/dp/B000000001?tag=akiniit26-21');
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page.locator('#list .item')).toHaveCount(2);
  await expect(page.locator('#list')).toContainText('AKINI Test Product');

  await page.locator('[data-edit="akini-test-product"]').click();
  await expect(page.locator('#formTitle')).toHaveText('Edit product');
  await page.locator('#name').fill('AKINI Updated Test Product');
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page.locator('#list')).toContainText('AKINI Updated Test Product');

  page.on('dialog', dialog => dialog.accept());
  await page.locator('[data-delete="akini-test-product"]').click();
  await expect(page.locator('#list .item')).toHaveCount(1);
  await expect(page.locator('#list')).not.toContainText('AKINI Updated Test Product');
});

test('admin edit form restores legacy verified ratings without treating old price snapshots as current', async ({ page }) => {
  await installSupabaseMock(page, `window.AKINI_SUPABASE={url:'https://test.supabase.co',publishableKey:'test-publishable-key',adminUserId:'8fbdc735-aac6-48f6-a5ad-bdbdeae6585a'};window.__akiniMockRows=[{id:'amazon-legacy',name:'Legacy Amazon Product',category:'Lifestyle',image:'https://m.media-amazon.com/images/I/sample.jpg',url:'https://www.amazon.it/dp/B000000001?tag=akiniit26-21',asin:'B000000001',active:true,extra:{rating_value:4.7,rating_count:5389,price_snapshot:'€13.93',rating_source:'Amazon.it exact ASIN snapshot'}},{id:'awin-legacy',name:'Legacy Awin Product',category:'Pets',image:'https://akini.eu/product-image-placeholder.svg',url:'https://www.robinsonpetshop.it/product/test',asin:null,active:false,extra:{price:'€10.90',price_eur:10.9,rating_value:null,rating_count:null,image_source:'AKINI original placeholder',image_license_status:'placeholder_only_original_akini_asset'}}];window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'8fbdc735-aac6-48f6-a5ad-bdbdeae6585a',app_metadata:{akini_role:'admin'}}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null})},functions:{invoke:async()=>({data:{languages_completed:['it'],products:1},error:null})},from:()=>({select(){return this},order(){return this},range(){return this},then(resolve){resolve({data:window.__akiniMockRows.map(row=>({...row,extra:{...row.extra}})),error:null})}})})};`);
  await page.goto('/akini-control-7f3c9a2d81b6.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#manager')).toBeVisible();
  await page.locator('[data-edit="amazon-legacy"]').click();
  await expect(page.locator('#rating')).toHaveValue('4.7');
  await expect(page.locator('#review_count')).toHaveValue('5389');
  await expect(page.locator('#price')).toHaveValue('');
  await expect(page.locator('#list')).toContainText('Price not verified');
  await expect(page.locator('body')).toHaveClass(/editing/);
  await page.getByRole('button', { name: 'Cancel edit' }).click();
  await expect(page.locator('body')).not.toHaveClass(/editing/);
  await page.locator('[data-edit="awin-legacy"]').click();
  await expect(page.locator('#price')).toHaveValue('€10.90');
  await expect(page.locator('#rating')).toHaveValue('');
  await expect(page.locator('#review_count')).toHaveValue('');
});

test('legacy admin URL is no longer served', async ({ page }) => {
  const response = await page.goto('/manage-products.html', { waitUntil: 'domcontentloaded' });
  expect(response.status()).toBe(404);
});

test('admin page is noindex and does not expose a prefilled login email', async ({ page }) => {
  await page.goto('/akini-control-7f3c9a2d81b6.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
  await expect(page.locator('#authBox')).toBeVisible();
  await expect(page.locator('#email')).toHaveValue('');
  await expect(page.locator('#manager')).toBeHidden();
});

test('admin page never restores a previously saved browser session', async ({ page }) => {
  await installSupabaseMock(page, `window.__akiniAuthOptions=null;window.AKINI_SUPABASE={url:'https://test.supabase.co',publishableKey:'test-publishable-key',adminUserId:'8fbdc735-aac6-48f6-a5ad-bdbdeae6585a'};window.supabase={createClient:(_url,_key,options)=>{window.__akiniAuthOptions=options;return {auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signInWithPassword:async()=>({error:{message:'Invalid login credentials'}}),signOut:async()=>({error:null})},from:()=>({select:()=>({order:()=>({order:async()=>({data:[],error:null})})})})}}};`);
  await page.goto('/akini-control-7f3c9a2d81b6.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#authBox')).toBeVisible();
  await expect(page.locator('#manager')).toBeHidden();
  const authOptions = await page.evaluate(() => window.__akiniAuthOptions?.auth);
  expect(authOptions.persistSession).toBe(false);
  expect(authOptions.detectSessionInUrl).toBe(false);
});

test('admin product form accepts verified price and rating data without inventing defaults', async ({ page }) => {
  await page.goto('/akini-control-7f3c9a2d81b6.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#authBox')).toBeVisible();
  await expect(page.locator('#price')).toBeAttached();
  await expect(page.locator('#rating')).toBeAttached();
  await expect(page.locator('#review_count')).toBeAttached();
  await expect(page.locator('#price')).toHaveValue('');
  await expect(page.locator('#rating')).toHaveValue('');
  await expect(page.locator('#review_count')).toHaveValue('');
  await expect(page.locator('text=Only enter values confirmed on the same Amazon.it or retailer listing.')).toBeAttached();
});


test('storefront never displays historical price_snapshot values as current prices', async ({ page }) => {
  await page.route('https://test.supabase.co/rest/v1/products*', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([
      { id: 'old-price', name: 'Old price product', category: 'Home', active: true, url: 'https://www.amazon.it/dp/B000000004?tag=akiniit26-21', image: 'https://akini.eu/product-image-placeholder.svg', extra: { price_snapshot: '€13.93', price_checked_at: '2026-12-10', metadata_source: 'Historical Amazon.it page snapshot: €13.93; checked 2026-12-10' } }
    ])
  }));
  await page.setContent('<html lang="en"><body><div id="productGrid"><article class="product" data-product-id="old-price"><div class="product-info"><h3>Old price product</h3></div></article></div></body></html>');
  await page.evaluate(() => { window.AKINI_SUPABASE = { url: 'https://test.supabase.co', publishableKey: 'test-key' }; });
  await page.addScriptTag({ path: path.join(__dirname, '../product-language.js') });
  await expect(page.locator('[data-product-id="old-price"] .product-price')).toHaveText('Check current price');
  await expect(page.locator('[data-product-id="old-price"] .product-price')).toHaveAttribute('data-verified', 'false');
});

test('storefront only renders recent exact-ASIN ratings sourced through Amazon APIs', async ({ page }) => {
  await page.route('https://test.supabase.co/rest/v1/products*', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([
      { id: 'page-snapshot', name: 'Recent page snapshot', category: 'Home', active: true, url: 'https://www.amazon.it/dp/B000000001?tag=akiniit26-21', image: 'https://akini.eu/product-image-placeholder.svg', extra: { rating_value: 4.7, rating_count: 5389, rating_source: 'Amazon.it exact ASIN product page', rating_checked_at: new Date().toISOString().slice(0, 10) } },
      { id: 'stale-api', name: 'Stale API product', category: 'Home', active: true, url: 'https://www.amazon.it/dp/B000000002?tag=akiniit26-21', image: 'https://akini.eu/product-image-placeholder.svg', extra: { rating_value: 4.8, rating_count: 900, rating_source: 'Amazon.it Creators API exact ASIN response', rating_checked_at: '2026-11-20' } },
      { id: 'fresh-api', name: 'Fresh API product', category: 'Home', active: true, url: 'https://www.amazon.it/dp/B000000003?tag=akiniit26-21', image: 'https://akini.eu/product-image-placeholder.svg', extra: { rating_value: 4.6, rating_count: 250, rating_source: 'Amazon.it Creators API exact ASIN response', rating_checked_at: new Date().toISOString().slice(0, 10) } }
    ])
  }));
  await page.setContent('<html lang="en"><body><div id="productGrid"><article class="product" data-product-id="page-snapshot"><div class="product-info"><h3>Recent page snapshot</h3></div></article><article class="product" data-product-id="stale-api"><div class="product-info"><h3>Stale API product</h3></div></article><article class="product" data-product-id="fresh-api"><div class="product-info"><h3>Fresh API product</h3></div></article></div></body></html>');
  await page.evaluate(() => { window.AKINI_SUPABASE = { url: 'https://test.supabase.co', publishableKey: 'test-key' }; });
  await page.addScriptTag({ path: path.join(__dirname, '../product-language.js') });
  await expect(page.locator('[data-product-id="page-snapshot"] .rating-line')).toHaveText('Rating not verified');
  await expect(page.locator('[data-product-id="page-snapshot"] .rating-line')).toHaveAttribute('data-verified', 'false');
  await expect(page.locator('[data-product-id="stale-api"] .rating-line')).toHaveText('Rating not verified');
  await expect(page.locator('[data-product-id="fresh-api"] .rating-line')).toContainText('4.6 / 5');
  await expect(page.locator('[data-product-id="fresh-api"] .rating-line')).toContainText('250 ratings');
});
 
test('products with unresolved audit holds are excluded from both locale fallbacks', () => {
  const heldIds = [
    'furminator-deshedding-tool-m-medium-long-hair',
    'petsafe-easy-walk-harness-black-medium',
    'songmics-set-4-kitchen-organizers',
    'supvan-e10-bluetooth-label-maker'
  ];
  const english = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const italian = fs.readFileSync(path.join(__dirname, '../index-it.html'), 'utf8');
  for (const id of heldIds) {
    expect(catalogue.some(item => item.id === id), 'Held product must be absent from public catalogue: '+id).toBe(false);
    expect(english.includes(id), 'Held product must be absent from English homepage: '+id).toBe(false);
    expect(italian.includes(id), 'Held product must be absent from Italian homepage: '+id).toBe(false);
  }
});
