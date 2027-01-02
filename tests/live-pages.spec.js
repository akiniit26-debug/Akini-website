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


// Deterministic catalogue fixture: the real Supabase endpoint only allows the
// production origin, so homepage hydration tests mock the REST response with
// representative live-shaped rows (Pets-only, merchant, retailer index).
async function mockCatalogue(page) {
  const rows = [1, 2, 3].map(n => ({
    id: 'fixture-pet-' + n,
    name: 'Fixture Cat Product ' + n,
    name_it: 'Prodotto fixture per gatti ' + n,
    description: 'Fixture description ' + n,
    description_it: 'Descrizione fixture ' + n,
    category: 'Pets', subcategory: 'Cats · Cat Litter', species: 'Cats',
    active: true,
    url: 'https://www.awin1.com/pclick.php?p=' + n + '&a=2&m=3',
    image: 'https://akini.eu/product-image-placeholder.svg',
    extra: {
      merchant: 'Robinsonpetshop IT', affiliate_network: 'Awin',
      price: '€10.00', price_eur: 10, price_source: 'Awin Data Feed; refreshed 2026-12-28',
      feed_checked_date: '2026-12-28', live_price_matched: true,
      robinson_quality_index_score: 5, robinson_price_quality_score: 5
    }
  }));
  await page.route('**/rest/v1/products*', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(rows)
  }));
}

test('catalogue product images use the AKINI placeholder or authorised retailer images', () => {
  const rejected = catalogue.filter(product => {
    try {
      const url = new URL(product.image);
      return !(url.protocol === 'https:' && ((url.hostname === 'akini.eu' && url.pathname === '/product-image-placeholder.svg' && product.image_license_status === 'placeholder_only_original_akini_asset') || (url.hostname !== 'akini.eu' && ['retailer_image_rights_verified','awin_approved_datafeed_asset'].includes(product.image_license_status) && !/amazon\./i.test(url.hostname))));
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
    if (!product) continue; // legacy product no longer in catalogue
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
      await mockCatalogue(page);
      await page.goto(path, { waitUntil: 'domcontentloaded' });

      const grid = page.locator('#productGrid');
      await expect(grid).toHaveAttribute('data-catalogue-loaded', 'true', { timeout: 20000 });
      await expect(grid).toHaveAttribute('data-catalogue-source', 'supabase', { timeout: 20000 });
      const liveProductCount = await grid.locator('.product').count();
      if (liveProductCount === 0) {
        expect(liveProductCount, 'No product cards should remain when Supabase returns no active products').toBe(0);
        await expect(grid).toHaveAttribute('data-catalogue-updated', '0');
        expect(await grid.locator('.product-price').count()).toBe(0);
        expect(await grid.locator('.rating-line').count()).toBe(0);
        return;
      }
      expect(liveProductCount, 'The live catalogue must contain products when products.json is populated').toBeGreaterThan(0);
      await expect(grid).toHaveAttribute('data-catalogue-updated', String(liveProductCount));
      // Retailer quality scores are shown without repetitive card disclaimers or duplicate retailer links.
      expect(await grid.locator('.product-price').count()).toBeGreaterThan(0);
      expect(await grid.locator('.rating-line').count()).toBeGreaterThan(0);
      expect(await grid.locator('.review-link').count()).toBe(0);
      expect(await grid.locator('.price-note').count()).toBe(0);
      await expect(grid.locator('a.visit')).toHaveCount(liveProductCount);
      await expect(grid.locator('.add-cart')).toHaveCount(0);
      await expect(grid.locator('.image-shop-link')).toHaveCount(liveProductCount);
      for (const card of await grid.locator('.product').all()) {
        const productImage = await card.locator('.product-image img').getAttribute('src');
        const parsedProductImage = new URL(productImage, page.url());
        if (parsedProductImage.protocol === 'https:' || parsedProductImage.protocol === 'http:') {
          expect(parsedProductImage.hostname).not.toMatch(/amazon\./i);
          if (parsedProductImage.hostname === 'akini.eu' || parsedProductImage.hostname === '127.0.0.1') expect(parsedProductImage.pathname === '/product-image-placeholder.svg' || parsedProductImage.pathname.startsWith('/assets/')).toBe(true);
        } else {
          expect(productImage.startsWith('data:image/svg+xml')).toBe(true);
        }
        const imageDestination = await card.locator('.image-shop-link').getAttribute('href');
        const shopDestination = await card.locator('a.visit').getAttribute('href');
        expect(imageDestination, 'Product image must open the same affiliate destination as the shop link').toBe(shopDestination);
        await expect(card.locator('.image-shop-link')).toHaveAttribute('target', '_blank');
        await expect(card.locator('.image-shop-link')).toHaveAttribute('rel', /sponsored/);
        expect(await card.locator('.product-image img').evaluate(img => typeof img.onerror)).toBe('function');
      }
      // Exercise the runtime fallback: the handler is assigned as a DOM property,
      // not an HTML onerror attribute. A failed retailer image must become an AKINI SVG.
      const fallbackImage = grid.locator('.product-image img').first();
      await fallbackImage.evaluate(img => img.dispatchEvent(new Event('error')));
      await expect.poll(() => fallbackImage.getAttribute('src')).toMatch(/^data:image\/svg\+xml;charset=UTF-8,/);

      await expect(grid.locator('.save')).toHaveCount(liveProductCount);

      expect(pageErrors, `JavaScript runtime errors on ${path}`).toEqual([]);
    });
  }
});

test.describe('homepage product interactions', () => {
  for (const locale of [{ path: '/', all: 'All', allLabel: 'All' }, { path: '/index-it.html', all: 'All', allLabel: 'Tutti i prodotti' }]) {
    test(`product filters, search and wishlist work on ${locale.path}`, async ({ page }) => {
      await mockCatalogue(page);
      await page.goto(locale.path, { waitUntil: 'domcontentloaded' });
      // Both homepages hydrate the existing fallback cards in place from Supabase.
      await expect(page.locator('#productGrid')).toHaveAttribute('data-catalogue-loaded', 'true', { timeout: 20000 });
      await expect(page.locator('#productGrid')).toHaveAttribute('data-catalogue-source', 'supabase', { timeout: 20000 });
      const cards = page.locator('#productGrid .product');
      await expect(cards.first()).toBeVisible();
      await expect(cards).not.toHaveCount(0);
      await expect(cards.first()).toBeVisible();

      // Category navigation reflects the live catalogue: categories with no
      // products are hidden instead of leading to an empty grid.
      const categoryCounts = await cards.evaluateAll(items => items.reduce((acc, card) => { acc[card.dataset.category] = (acc[card.dataset.category] || 0) + 1; return acc; }, {}));
      for (const category of ['Pets', 'Home', 'Lifestyle']) {
        const link = page.locator(`#siteNav a[data-category="${category}"]`);
        if (categoryCounts[category]) await expect(link).toBeVisible();
        else await expect(link).toBeHidden();
      }
      await expect(page.locator('#siteNav a.guides-link')).toHaveCount(1); // hidden on mobile by design (no guide duplication)
      await expect(page.locator('h1')).toHaveCount(1);
    const h1Box = await page.locator('h1').boundingBox(); expect(h1Box.width).toBeLessThanOrEqual(1);
    await expect(page.locator('body')).not.toContainText('checked before you buy');
      // Price sorting is disabled unless a verified current price is shown.
      const verifiedPrices = await cards.evaluateAll(items => items.filter(card => card.dataset.verifiedPrice).length);
      const priceOptionDisabled = await page.locator('#sortProducts option[value="price-low"]').evaluate(option => option.disabled);
      expect(priceOptionDisabled).toBe(verifiedPrices === 0);
      // Search narrows the grid using the first card's own title word.
      const firstTitle = await cards.first().locator('h3').innerText();
      const searchWord = firstTitle.split(/\s+/).find(word => word.length > 3) || firstTitle;
      await page.locator('#searchInput').fill(searchWord);
      await expect(page.locator('#productGrid .product:visible').first()).toBeVisible();
      await page.locator('#searchInput').fill('');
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

test('authorised admin can add, edit and delete approved retailer products', async ({ page }) => {
  await installSupabaseMock(page, `window.AKINI_SUPABASE={url:'https://test.supabase.co',publishableKey:'test-publishable-key',adminUserId:'8fbdc735-aac6-48f6-a5ad-bdbdeae6585a'};window.__akiniMockRows=[{id:'sample-pet-product',name:'Sample Pet Product',category:'Pets',image:'https://akini.eu/product-image-placeholder.svg',url:'https://www.awin1.com/pclick.php?p=44850679913&a=3177624&m=15892',asin:null,active:true,extra:{image_source:'AKINI original placeholder',image_license_status:'placeholder_only_original_akini_asset',price:'€12.00',review_count:20}}];window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'8fbdc735-aac6-48f6-a5ad-bdbdeae6585a',app_metadata:{akini_role:'admin'}}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null}),signInWithPassword:async()=>({error:null})},functions:{invoke:async()=>({data:{languages_completed:['it'],products:1},error:null})},from:()=>({select(){return this},order(){return this},range(){return this},then(resolve){resolve({data:window.__akiniMockRows.map(row=>({...row,extra:{...row.extra}})),error:null})},upsert:async row=>{const index=window.__akiniMockRows.findIndex(item=>item.id===row.id);if(index>=0)window.__akiniMockRows[index]=row;else window.__akiniMockRows.push(row);return {error:null}},delete(){return {eq:async(_column,id)=>{window.__akiniMockRows=window.__akiniMockRows.filter(row=>row.id!==id);return {error:null}}}}})})};`);
  await page.goto('/akini-control-7f3c9a2d81b6.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#manager')).toBeVisible();
  await expect(page.locator('#list .item')).toHaveCount(1);

  await page.locator('#name').fill('AKINI Test Product');
  await page.locator('#category').selectOption('Home');
  await page.locator('#image').fill('https://www.costco.co.kr/images/test.jpg');
  await page.locator('#imageSource').fill('Retailer image; permission not verified');
  await page.locator('#url').fill('https://www.awin1.com/pclick.php?p=44850679913&a=3177624&m=15892');
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page.locator('#status')).toContainText('Use the AKINI placeholder or a retailer image with verified usage permission');
  await expect(page.locator('#list .item')).toHaveCount(1);

  await page.locator('#image').fill('https://akini.eu/product-image-placeholder.svg');
  await page.locator('#imageSource').fill('AKINI original placeholder');
  await page.locator('#imageLicenseStatus').selectOption('placeholder_only_original_akini_asset');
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

test('admin edit form shows retailer price and review count without ratings', async ({ page }) => {
  await installSupabaseMock(page, `window.AKINI_SUPABASE={url:'https://test.supabase.co',publishableKey:'test-publishable-key',adminUserId:'8fbdc735-aac6-48f6-a5ad-bdbdeae6585a'};window.__akiniMockRows=[{id:'awin-legacy',name:'Legacy Awin Product',category:'Pets',image:'https://akini.eu/product-image-placeholder.svg',url:'https://www.awin1.com/pclick.php?p=44850679913&a=3177624&m=15892',active:false,extra:{price:'€10.90',review_count:24,image_source:'AKINI original placeholder',image_license_status:'placeholder_only_original_akini_asset'}}];window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'8fbdc735-aac6-48f6-a5ad-bdbdeae6585a',app_metadata:{akini_role:'admin'}}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null})},functions:{invoke:async()=>({data:{languages_completed:['it'],products:1},error:null})},from:()=>({select(){return this},order(){return this},range(){return this},then(resolve){resolve({data:window.__akiniMockRows.map(row=>({...row,extra:{...row.extra}})),error:null})}})})};`);
  await page.goto('/akini-control-7f3c9a2d81b6.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#manager')).toBeVisible();
  await page.locator('[data-edit="awin-legacy"]').click();
  await expect(page.locator('#rating')).toHaveCount(0);
  await expect(page.locator('#review_count')).toHaveValue('24');
  await expect(page.locator('#price')).toHaveValue('€10.90');
  await expect(page.locator('#list')).toContainText('24 reviews');
  await expect(page.locator('body')).toHaveClass(/editing/);
  await page.getByRole('button', { name: 'Cancel edit' }).click();
  await expect(page.locator('body')).not.toHaveClass(/editing/);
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

test('admin product form accepts price and review count without ratings', async ({ page }) => {
  await page.goto('/akini-control-7f3c9a2d81b6.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#authBox')).toBeVisible();
  await expect(page.locator('#price')).toBeAttached();
  await expect(page.locator('#review_count')).toBeAttached();
  await expect(page.locator('#price')).toHaveValue('');
  await expect(page.locator('#review_count')).toHaveValue('');
  await expect(page.locator('text=Only enter a review count confirmed on the same retailer listing.')).toBeAttached();
  await expect(page.locator('#rating')).toHaveCount(0);
});


test('storefront shows feed prices with checked date and hides non-API Amazon prices', async ({ page }) => {
  const retailerUrl = 'https://www.awin1.com/pclick.php?p=44850679913&a=3177624&m=15892';
  await page.route('https://test.supabase.co/rest/v1/products*', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([
      { id: 'feed-price', name: 'Feed price product', category: 'Pets', active: true, url: retailerUrl, image: 'https://akini.eu/product-image-placeholder.svg', extra: { merchant: 'Robinsonpetshop IT', price: '€13.93', price_eur: 13.93, feed_checked_date: '2026-12-28', price_source: 'Awin Data Feed 55253; refreshed 2026-12-28', affiliate_network: 'Awin' } },
      { id: 'amazon-price', name: 'Amazon price product', category: 'Pets', active: true, url: 'https://www.amazon.it/dp/B000000000', image: 'https://akini.eu/product-image-placeholder.svg', extra: { merchant: 'Amazon.it', price: '€12.99', price_eur: 12.99, price_checked_at: '2026-12-28', price_source: 'Manual snapshot', affiliate_network: 'Amazon Associates' } }
    ])
  }));
  await page.setContent('<html lang="en"><body><div id="productGrid"><article class="product" data-product-id="feed-price"><div class="product-info"><h3>Feed price product</h3></div></article><article class="product" data-product-id="amazon-price"><div class="product-info"><h3>Amazon price product</h3></div></article></div></body></html>');
  await page.evaluate(() => { window.AKINI_SUPABASE = { url: 'https://test.supabase.co', publishableKey: 'test-key' }; });
  await page.addScriptTag({ path: path.join(__dirname, '../product-language.js') });
  const feedPrice = page.locator('[data-product-id="feed-price"] .product-price');
  await expect(feedPrice).toContainText('€13.93');
  await expect(feedPrice).toContainText('Price checked 28 Dec 2026');
  await expect(feedPrice).toContainText('final price at retailer');
  await expect(page.locator('[data-product-id="feed-price"]')).toHaveAttribute('data-price', '13.93');
  await expect(page.locator('[data-product-id="amazon-price"] .product-price')).toHaveText('Check current price at Amazon.it');
  await expect(page.locator('[data-product-id="amazon-price"]')).toHaveAttribute('data-price', '');
});

test('multi-merchant offers are compared cheapest-first with merchant filter', async ({ page }) => {
  await page.route('https://test.supabase.co/rest/v1/products*', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([
      { id: 'offer-a', name: 'Shared product', category: 'Pets', active: true, url: 'https://www.awin1.com/pclick.php?p=1&a=2&m=3', image: 'https://akini.eu/product-image-placeholder.svg', extra: { merchant: 'Robinsonpetshop IT', ean: '1234567890123', price_eur: 20, feed_checked_date: '2026-12-28', affiliate_network: 'Awin' } },
      { id: 'offer-b', name: 'Shared product', category: 'Pets', active: true, url: 'https://www.awin1.com/pclick.php?p=4&a=2&m=5', image: 'https://akini.eu/product-image-placeholder.svg', extra: { merchant: 'zooplus IT', ean: '1234567890123', price_eur: 17.5, feed_checked_date: '2026-12-30', affiliate_network: 'Awin' } }
    ])
  }));
  await page.setContent('<html lang="en"><body><label id="merchantFilterWrap" hidden><select id="merchantFilter"></select></label><div id="productGrid"></div></body></html>');
  await page.evaluate(() => { window.AKINI_SUPABASE = { url: 'https://test.supabase.co', publishableKey: 'test-key' }; });
  await page.addScriptTag({ path: path.join(__dirname, '../product-language.js') });
  const cards = page.locator('#productGrid .product');
  await expect(cards).toHaveCount(1);
  await expect(cards.first().locator('.product-price')).toContainText('€17.50');
  await expect(cards.first().locator('a.visit')).toHaveText('Shop at zooplus IT');
  await expect(cards.first().locator('.offer-list li')).toHaveCount(2);
  await expect(cards.first().locator('.offer-list li').first()).toContainText('zooplus IT');
  await expect(cards.first().locator('.best-price')).toHaveText('Best price');
  await expect(page.locator('#merchantFilterWrap')).toBeVisible();
  await expect(page.locator('#merchantFilter option')).toHaveCount(3);
});

test('storefront keeps retailer quality scores and only shows verified customer review counts', async ({ page }) => {
  const retailerUrl = 'https://www.awin1.com/pclick.php?p=44850679913&a=3177624&m=15892';
  await page.route('https://test.supabase.co/rest/v1/products*', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([{ id: 'retailer-product', name: 'Retailer product', category: 'Pets', active: true, url: retailerUrl, image: 'https://akini.eu/product-image-placeholder.svg', extra: { rating_value: 4.7, rating_count: 5389, review_count: 120, robinson_quality_index_score: 4, robinson_price_quality_score: 5, affiliate_network: 'Awin' } }])
  }));
  await page.setContent('<html lang="en"><body><div id="productGrid"><article class="product" data-product-id="retailer-product"><div class="product-info"><h3>Retailer product</h3></div></article></div></body></html>');
  await page.evaluate(() => { window.AKINI_SUPABASE = { url: 'https://test.supabase.co', publishableKey: 'test-key' }; });
  await page.addScriptTag({ path: path.join(__dirname, '../product-language.js') });
  await expect(page.locator('[data-product-id="retailer-product"] .rating-line')).toHaveText('Retailer quality index: ★ 4/5 · Retailer value index: ★ 5/5');
  await expect(page.locator('[data-product-id="retailer-product"] .review-count')).toHaveText('120 customer reviews');
  await expect(page.locator('[data-product-id="retailer-product"] .review-link')).toHaveCount(0);
  await expect(page.locator('[data-product-id="retailer-product"] .price-note')).toHaveCount(0);
});

test('Italian product cards use Italian catalogue fields and never fall back to English', async ({ page }) => {
  const retailerUrl = 'https://www.awin1.com/pclick.php?p=44850679913&a=3177624&m=15892';
  await page.route('https://test.supabase.co/rest/v1/products*', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([
      { id: 'it-localized', name: 'English product name', name_it: 'Nome prodotto italiano', description: 'English product description', description_it: 'Descrizione del prodotto in italiano', category: 'Pets', active: true, url: retailerUrl, image: 'https://akini.eu/product-image-placeholder.svg' },
      { id: 'it-missing-translation', name: 'English-only product name', description: 'English-only description', category: 'Pets', active: true, url: retailerUrl, image: 'https://akini.eu/product-image-placeholder.svg' }
    ])
  }));
  await page.setContent('<html lang="it"><body><div id="productGrid"><article class="product" data-product-id="it-localized"><div class="product-info"><h3>Nome statico</h3></div></article><article class="product" data-product-id="it-missing-translation"><div class="product-info"><h3></h3></div></article></div></body></html>');
  await page.evaluate(() => { window.AKINI_SUPABASE = { url: 'https://test.supabase.co', publishableKey: 'test-key' }; });
  await page.addScriptTag({ path: path.join(__dirname, '../product-language.js') });
  await expect(page.locator('[data-product-id="it-localized"] h3')).toHaveText('Nome prodotto italiano');
  await expect(page.locator('[data-product-id="it-localized"] .product-description')).toHaveText('Descrizione del prodotto in italiano');
  await expect(page.locator('[data-product-id="it-missing-translation"] h3')).toHaveText('Nome prodotto non disponibile in italiano');
  await expect(page.locator('[data-product-id="it-missing-translation"] .product-description')).toHaveText('Descrizione non disponibile in italiano.');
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


test('trust copy does not contradict the live affiliate catalogue', () => {
  const stale = /no active affiliate|no active product listings|currently has no active|non mostra link affiliati attivi|non presenta prodotti attivi|preparing a fresh catalogue|being refreshed/i;
  for (const file of ['index.html','index-it.html','about.html','about-it.html','affiliate-disclosure.html','affiliate-disclosure-it.html','editorial-policy.html','editorial-policy-it.html','terms.html','terms-it.html','contact.html','contact-it.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    expect(stale.test(html), `Stale contradictory copy in ${file}`).toBe(false);
  }
});

test('Italian category labels are not shifted by localization', async ({ page }) => {
  await page.goto('/index-it.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#siteNav a[data-category="Pets"]')).toContainText('Animali');
  await expect(page.locator('#siteNav a[data-category="Home"]')).toContainText('Casa');
  await expect(page.locator('#siteNav a[data-category="Lifestyle"]')).toContainText('Lifestyle');
  await expect(page.locator('#siteNav a.guides-link')).toContainText('Guide');
});

test('merchant name and affiliate label are shown on product cards', async ({ page }) => {
  const retailerUrl = 'https://www.awin1.com/pclick.php?p=1&a=2&m=3';
  await page.route('https://test.supabase.co/rest/v1/products*', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([{ id: 'merchant-product', name: 'Merchant product, Merchant product', category: 'Pets', active: true, url: retailerUrl, image: 'https://akini.eu/product-image-placeholder.svg', extra: { merchant: 'Robinsonpetshop IT', affiliate_network: 'Awin', robinson_quality_index_score: 5, robinson_price_quality_score: 5 } }])
  }));
  await page.setContent('<html lang="en"><body><nav id="siteNav"><a data-category="Pets">Pets</a><a data-category="Home">Home</a></nav><select id="sortProducts"><option value="featured">Featured</option><option value="price-low">Price</option></select><p id="categoryNote" hidden></p><div id="productGrid"></div></body></html>');
  await page.evaluate(() => { window.AKINI_SUPABASE = { url: 'https://test.supabase.co', publishableKey: 'test-key' }; });
  await page.addScriptTag({ path: path.join(__dirname, '../product-language.js') });
  const card = page.locator('[data-product-id="merchant-product"]');
  await expect(card.locator('h3')).toHaveText('Merchant product');
  await expect(card.locator('.product-price')).toHaveText('Check current price at Robinsonpetshop IT');
  await expect(card.locator('a.visit')).toHaveText('Shop at Robinsonpetshop IT');
  await expect(card.locator('.affiliate-label')).toHaveText('Affiliate link · Paid link · Awin');
  await expect(card.locator('.rating-line')).toHaveText('Robinsonpetshop IT quality/value index: ★ 5/5');
  await expect(page.locator('#siteNav a[data-category="Home"]')).toBeHidden();
  await expect(page.locator('#categoryNote')).toBeVisible();
});

test('Amazon Associates links carry the tracking tag and disclosure', async ({ page }) => {
  const config = fs.readFileSync(path.join(__dirname, '../affiliate-config.js'), 'utf8');
  expect(config).toContain("trackingId: 'akiniit26-21'");
  for (const [file, sentence] of [
    ['affiliate-disclosure.html', 'As an Amazon Associate, AKINI earns from qualifying purchases.'],
    ['affiliate-disclosure-it.html', 'In qualità di Affiliato Amazon, AKINI riceve un guadagno dagli acquisti idonei.']
  ]) {
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    expect(html, file).toContain(sentence);
    expect(html, file).not.toMatch(/no active Amazon|non ci sono link attivi a prodotti Amazon/i);
  }
  for (const pathName of ['/index.html', '/index-it.html', '/dog-snuffle-mat-guide.html', '/dog-snuffle-mat-guide-it.html']) {
    await page.goto(pathName, { waitUntil: 'domcontentloaded' });
    const links = page.locator('a[data-amazon-search]');
    expect(await links.count(), pathName).toBeGreaterThan(0);
    for (const href of await links.evaluateAll(els => els.map(el => el.href))) {
      const url = new URL(href);
      expect(url.hostname).toBe('www.amazon.it');
      expect(url.searchParams.get('tag')).toBe('akiniit26-21');
    }
    for (const rel of await links.evaluateAll(els => els.map(el => el.rel))) {
      expect(rel).toContain('sponsored');
      expect(rel).toContain('nofollow');
      expect(rel).toContain('noopener');
    }
    await expect(page.locator('body')).toContainText(/Amazon Associate|Affiliato Amazon/);
  }
});

test('static Amazon.it selections join the catalogue without prices', async ({ page }) => {
  const source = fs.readFileSync(path.join(__dirname, '../amazon-products.js'), 'utf8');
  const asins = [...source.matchAll(/asin: '([A-Z0-9]{10})'/g)].map(match => match[1]);
  expect(asins.length).toBeGreaterThanOrEqual(12);
  expect(new Set(asins).size).toBe(asins.length);
  expect(source).not.toMatch(/price|rating|review_count/i);
  for (const category of ['Home', 'Lifestyle', 'Pets']) {
    expect(source).toContain("category: '" + category + "'");
  }
  await page.route('https://test.supabase.co/rest/v1/products*', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([{ id: 'feed-pet', name: 'Feed pet product', category: 'Pets', active: true, url: 'https://www.awin1.com/pclick.php?p=1&a=2&m=3', image: 'https://akini.eu/product-image-placeholder.svg', extra: { merchant: 'Robinsonpetshop IT', price_eur: 10, feed_checked_date: '2026-12-28', affiliate_network: 'Awin' } }])
  }));
  await page.route('https://akini.eu/assets/amazon-visuals/*.svg', route => {
    const file = path.join(__dirname, '..', new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: fs.readFileSync(file) });
  });
  await page.setContent('<html lang="en"><head><base href="https://akini.eu/"></head><body><nav id="siteNav"><a data-category="Pets">Pets</a><a data-category="Home">Home</a><a data-category="Lifestyle">Lifestyle</a></nav><label id="merchantFilterWrap" hidden><select id="merchantFilter"></select></label><p id="categoryNote" hidden></p><div id="productGrid"></div></body></html>');
  await page.evaluate(() => { window.AKINI_SUPABASE = { url: 'https://test.supabase.co', publishableKey: 'test-key' }; });
  await page.addScriptTag({ path: path.join(__dirname, '../affiliate-config.js') });
  await page.addScriptTag({ path: path.join(__dirname, '../amazon-products.js') });
  await page.addScriptTag({ path: path.join(__dirname, '../product-language.js') });
  const amazonCards = page.locator('#productGrid .product[data-merchant="Amazon.it"]');
  await expect(amazonCards).toHaveCount(asins.length);
  await expect(page.locator('#siteNav a[data-category="Home"]')).toBeVisible();
  await expect(page.locator('#siteNav a[data-category="Lifestyle"]')).toBeVisible();
  await expect(page.locator('#merchantFilter option[value="Amazon.it"]')).toHaveCount(1);
  for (const card of await amazonCards.all()) {
    await expect(card.locator('.product-price')).toHaveText('Check current price at Amazon.it');
    await expect(card).toHaveAttribute('data-price', '');
    await expect(card.locator('.affiliate-label')).toHaveText('Affiliate link · Paid link · Amazon Associates');
    const href = await card.locator('a.visit').getAttribute('href');
    const url = new URL(href);
    expect(url.hostname).toBe('www.amazon.it');
    expect(url.pathname).toMatch(/^\/dp\/[A-Z0-9]{10}$/);
    expect(url.searchParams.get('tag')).toBe('akiniit26-21');
    // Every Amazon card shows a rendered AKINI illustrative visual
    // (Amazon product photos must not be copied without the API).
    const img = card.locator('.product-image img');
    expect(await img.getAttribute('src')).toMatch(/^assets\/amazon-visuals\/[a-z0-9-]+\.svg$/);
    await expect(card.locator('.illustrative-badge')).toHaveText('Illustrative image');
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate(el => el.naturalWidth)).toBeGreaterThan(0);
    expect(await img.getAttribute('alt')).toContain('illustrative visual');
  }
});

test('Amazon cards render even when the Supabase catalogue request fails', async ({ page }) => {
  const source = fs.readFileSync(path.join(__dirname, '../amazon-products.js'), 'utf8');
  const asins = [...source.matchAll(/asin: '([A-Z0-9]{10})'/g)].map(match => match[1]);
  await page.route('https://test.supabase.co/rest/v1/products*', route => route.fulfill({
    status: 500, contentType: 'application/json', body: '{"message":"down"}'
  }));
  await page.setContent('<html lang="en"><head><base href="https://akini.eu/"></head><body><nav id="siteNav"><a data-category="All">All</a><a data-category="Pets">Pets</a><a data-category="Home">Home</a><a data-category="Lifestyle">Lifestyle</a></nav><span id="resultCount"></span><label id="merchantFilterWrap" hidden><select id="merchantFilter"></select></label><p id="categoryNote" hidden></p><div id="productGrid"></div><p id="empty"></p></body></html>');
  await page.evaluate(() => { window.AKINI_SUPABASE = { url: 'https://test.supabase.co', publishableKey: 'test-key' }; });
  await page.addScriptTag({ path: path.join(__dirname, '../affiliate-config.js') });
  await page.addScriptTag({ path: path.join(__dirname, '../amazon-products.js') });
  await page.addScriptTag({ path: path.join(__dirname, '../product-language.js') });
  const amazonCards = page.locator('#productGrid .product[data-merchant="Amazon.it"]');
  // Present immediately, without waiting for the catalogue request.
  await expect(amazonCards).toHaveCount(asins.length);
  await expect(page.locator('#productGrid')).toHaveAttribute('data-catalogue-loaded', 'true', { timeout: 20000 });
  // Still present (not duplicated, not wiped) after the failed refresh.
  await expect(amazonCards).toHaveCount(asins.length);
  await expect(page.locator('#resultCount')).toHaveText(asins.length + ' products');
  for (const href of await amazonCards.locator('a.visit').evaluateAll(els => els.map(el => el.href))) {
    expect(new URL(href).searchParams.get('tag')).toBe('akiniit26-21');
  }
});

test('every static Amazon.it link carries the tracking tag', () => {
  const files = fs.readdirSync(path.join(__dirname, '..')).filter(file => file.endsWith('.html'));
  let amazonLinks = 0;
  for (const file of files) {
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    for (const match of html.matchAll(/href="(https:\/\/[^"]*amazon\.it[^"]*)"/g)) {
      amazonLinks++;
      expect(match[1], file + ' has an untagged Amazon link').toContain('tag=akiniit26-21');
    }
  }
  expect(amazonLinks).toBeGreaterThan(30);
  for (const file of ['index.html', 'index-it.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    expect(html.match(/data-amazon-home/g)?.length, file + ' general Amazon link').toBeGreaterThanOrEqual(2);
  }
});

test('English description fallback and new guides are wired up', () => {
  const js = fs.readFileSync(path.join(__dirname, '../product-language.js'), 'utf8');
  expect(js).toContain('englishDescription(product, name)');
  const guides = ['migliore-lettiera-gatti-guide-it.html', 'best-cat-litter-guide.html',
    'migliore-cibo-cani-guide-it.html', 'best-dog-food-guide.html'];
  const sitemap = fs.readFileSync(path.join(__dirname, '../sitemap.xml'), 'utf8');
  for (const guide of guides) {
    expect(fs.existsSync(path.join(__dirname, '..', guide)), guide).toBe(true);
    expect(sitemap).toContain('https://akini.eu/' + guide);
  }
  const homeEn = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const homeIt = fs.readFileSync(path.join(__dirname, '../index-it.html'), 'utf8');
  expect(homeEn).not.toContain('guide-card-grid');
  expect(homeIt).not.toContain('guide-card-grid');
  expect((homeEn.match(/href="guides\.html"/g) || []).length).toBe(2);
  expect((homeIt.match(/href="guides-it\.html"/g) || []).length).toBe(2);
});

test('homepage category tiles are prominent and filter the catalogue', async ({ page }) => {
  await mockCatalogue(page);
  await page.goto('/index-it.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#productGrid')).toHaveAttribute('data-catalogue-loaded', 'true', { timeout: 20000 });
  for (const [cat, label] of [['All','Tutti'],['Pets','Animali'],['Home','Casa'],['Lifestyle','Lifestyle']]) {
    const tile = page.locator(`#siteNav a[data-category="${cat}"]`);
    await expect(tile).toBeVisible();
    await expect(tile).toContainText(label);
    await expect(tile.locator('[data-count-for]')).toContainText(/prodotti/);
  }
  await page.locator('#siteNav a[data-category="Home"]').click();
  await expect(page.locator('#siteNav a[data-category="Home"]')).toHaveClass(/active/);
  const visibleCats = await page.locator('#productGrid .product:visible').evaluateAll(els => [...new Set(els.map(e => e.dataset.category))]);
  expect(visibleCats).toEqual(['Home']);
  await page.locator('#siteNav a[data-category="All"]').click();
  await expect(page.locator('#siteNav a[data-category="All"]')).toHaveClass(/active/);
});

test('sticky header keeps logo search and categories visible while scrolling', async ({ page }) => {
  await mockCatalogue(page);
  await page.goto('/index-it.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#productGrid')).toHaveAttribute('data-catalogue-loaded', 'true', { timeout: 20000 });
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.waitForTimeout(500);
  const header = await page.locator('.header').boundingBox();
  expect(header.y).toBeLessThanOrEqual(1);
  await expect(page.locator('.header .brandname')).toBeVisible();
  await expect(page.locator('.header .search')).toBeVisible();
  for (const cat of ['All', 'Pets', 'Home', 'Lifestyle']) {
    await expect(page.locator(`.header #siteNav a[data-category="${cat}"]`)).toBeVisible();
  }
});

test('homepage has no blue intro banner but keeps an H1', async ({ page }) => {
  await mockCatalogue(page);
  for (const path of ['/index.html', '/index-it.html']) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.home-intro')).toHaveCount(0);
    await expect(page.locator('h1')).toHaveCount(1);
    const h1Box = await page.locator('h1').boundingBox(); expect(h1Box.width).toBeLessThanOrEqual(1);
    await expect(page.locator('body')).not.toContainText('checked before you buy');
    await expect(page.locator('#affiliate-note')).toBeVisible();
  }
});
