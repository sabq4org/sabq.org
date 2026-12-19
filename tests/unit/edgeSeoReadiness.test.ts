import { beforeEach, describe, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ exec: [] as unknown[][], byKeyword: vi.fn(), rows: [] as unknown[][], limits: [] as number[], offsets: [] as number[], author: vi.fn(), knownPath: vi.fn(), known: vi.fn() }));
vi.mock('../../server/db', () => {
  const select = () => {
    const result = f.rows.shift() || [];
    const query: any = { then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
    for (const method of ['from', 'leftJoin', 'innerJoin', 'where', 'orderBy', 'groupBy']) query[method] = () => query;
    query.limit = (n: number) => { f.limits.push(n); return query; };
    query.offset = (n: number) => { f.offsets.push(n); return query; };
    return query;
  };
  return { db: { select, selectDistinctOn: select, execute: async () => ({ rows: f.exec.shift() || [
    { title: "مستجدات حساب المواطن", publishedAt: new Date(), englishSlug: "citizen-latest" },
  ] }) } };
});
vi.mock('../../server/services/saudiLeagueService', () => ({ getTeamSeoMeta: vi.fn(), getMatchSeoMeta: vi.fn() }));
vi.mock('../../server/services/asianCupService', () => ({ getAcMatchDetail: vi.fn(), getAcPlayerCard: vi.fn(), getAcTeamProfile: vi.fn() }));
vi.mock('../../server/services/keywordService', () => ({ getArticlesByKeyword: f.byKeyword }));
vi.mock('../../server/services/meetingsService', () => ({ getMeetingByInviteToken: vi.fn() }));
vi.mock('../../server/services/archiveSeo', () => ({
  LEGACY_ARTICLE_PREFIXES: new Set(),
  isKnownArchiveCanonicalPath: f.knownPath,
  resolveKnownArchiveCanonical: f.known,
  resolveLegacyArticlePath: vi.fn(),
  resolveArchiveCanonical: vi.fn(async () => null),
}));
vi.mock('../../server/services/authorProfileService', () => ({ getAuthorPageByName: f.author }));
import router from '../../server/routes/edgeMeta';
import { seoInjectorMiddleware } from '../../server/seoInjector';
import { bumpSeoCacheGeneration } from '../../server/services/seoCacheInvalidation';

async function request(route: string, params: Record<string,string>, query: Record<string,string> = {}) {
  const layer = (router as any).stack.find((entry: any) => entry.route?.path === route);
  let body: any; let status = 200; const headers: Record<string,string> = {};
  const res: any = { set: (key: string,value: string) => { headers[key] = value; return res; }, status: (code: number) => { status = code; return res; }, json: (value: unknown) => { body = value; return res; } };
  await layer.route.stack.at(-1).handle({ params, query, path: route }, res);
  return { body, status, headers };
}
beforeEach(() => { f.exec = []; f.byKeyword.mockReset(); f.byKeyword.mockResolvedValue({ articles: [], muqtarabTopics: [] }); f.rows = []; f.limits = []; f.offsets = []; f.author.mockReset(); f.knownPath.mockReset(); f.knownPath.mockReturnValue(false); f.known.mockReset(); f.known.mockResolvedValue(null); bumpSeoCacheGeneration('test'); });

describe('public SEO projections', () => {
  it('paginates category rows deterministically and gives page two its own canonical', async () => {
    f.rows = [[{id:'c', nameAr:'محليات',slug:'saudi', englishSlug:'local'}], Array.from({length:31},(_,i)=>({id:`a${i}`,title:`خبر ${i}`,slug:`s${i}`,publishedAt:'2026-09-01'}))];
    const r = await request('/api/categories/:slug/seo-bundle', {slug:'saudi'}, {page:'2'});
    expect(r.status).toBe(200); expect(f.offsets).toEqual([30]);
    expect(r.body.articles).toHaveLength(30);
    expect(r.body.canonical).toBe('https://sabq.org/category/local?page=2');
    expect(r.body.pagination.previousHref).toBe('/category/local');
    expect(r.body.pagination.nextHref).toBe('/category/local?page=3');
  });
  it('returns non-cacheable 404 for an empty archive page', async () => {
    f.rows = [[{id:'c', nameAr:'محليات',slug:'saudi'}], []];
    const r = await request('/api/categories/:slug/seo-bundle', {slug:'saudi'}, {page:'2'});
    expect(r.status).toBe(404); expect(r.headers['Cache-Control']).toBe('no-store');
  });
  it('projects the existing public author bio and next-page links', async () => {
    f.author.mockResolvedValue({ author:{name:'كاتب الاختبار',bio:'نبذة الكاتب'}, stats:{articleCount:40}, recentArticles:[{title:'خبر',slug:'a'}], pagination:{hasMore:true} });
    const r = await request('/api/edge/seo-meta', {}, {path:'/author/name?page=2&utm_source=x'});
    expect(f.author).toHaveBeenCalledWith('name',{page:2,limit:18});
    expect(r.body.jsonLd['@type']).toBe('ProfilePage');
    expect(r.body.semanticHtml).toContain('نبذة الكاتب');
    expect(r.body.semanticHtml).toContain('?page=3');
    expect(r.body.canonical).toContain('?page=2');
  });
  it('does not expose a member bio without published work', async () => {
    f.author.mockResolvedValue({ author:{name:'private',bio:'PRIVATE'}, stats:{articleCount:0}, recentArticles:[], pagination:{hasMore:false} });
    const r = await request('/api/edge/seo-meta', {}, {path:'/author/private'});
    expect(r.body.robots).toContain('noindex');
    expect(JSON.stringify(r.body)).not.toContain('PRIVATE');
  });
  it('rejects an unbounded archive page without touching the database', async () => {
    const r = await request('/api/edge/seo-meta', {}, {path:'/category/local?page=999999999'});
    expect(r.status).toBe(400); expect(f.limits).toEqual([]);
  });
  it('does not leak draft content through the article bundle', async () => {
    f.rows = [[{id:'d',title:'DRAFT',content:'SECRET',slug:'draft',status:'draft',seo:{},publishedAt:null}], []];
    const r = await request('/api/articles/:slug/seo-bundle', {slug:'draft'});
    expect(r.status).toBe(404); expect(JSON.stringify(r.body)).not.toContain('SECRET');
    expect(r.headers['Cache-Control']).toBe('no-store');
  });
  it('answers an unpublished row like a missing one in seo-meta', async () => {
    const hidden = {id:'d',title:'HIDDEN-TITLE',excerpt:'HIDDEN-EXCERPT',aiSummary:'HIDDEN-SUMMARY',content:'<p>HIDDEN-BODY</p>',imageUrl:'https://img.example/hidden.jpg',slug:'s',englishSlug:'x',seo:{},publishedAt:'2026-10-30',updatedAt:'2026-10-20',reporterFirstName:'HIDDEN-REPORTER'};
    for (const [path, status] of [['/article/x','draft'],['/opinion/x','archived'],['/en/article/x','scheduled'],['/ur/article/x','draft']]) {
      f.rows = [[{...hidden, status}]];
      const r = await request('/api/edge/seo-meta', {}, {path});
      expect(r.body.robots, path).toBe('noindex, follow');
      expect(JSON.stringify(r.body), path).not.toContain('HIDDEN');
    }
    f.rows = [[{id:'g',country:'HIDDEN-COUNTRY',eventType:'x',content:'HIDDEN-BODY',status:'draft'}]];
    expect(JSON.stringify((await request('/api/edge/seo-meta', {}, {path:'/gulf/g'})).body)).not.toContain('HIDDEN');
    f.rows = [[{title:'HIDDEN-TITLE',excerpt:'HIDDEN-EXCERPT',content:{plainText:'HIDDEN-BODY'},status:'draft',seoMeta:{},topicSlug:'t',angleNameAr:'زاوية',angleSlug:'a'}]];
    expect(JSON.stringify((await request('/api/edge/seo-meta', {}, {path:'/muqtarab/a/topic/t'})).body)).not.toContain('HIDDEN');
    f.rows = [[{id:'o',title:'HIDDEN-TITLE',description:'HIDDEN-SUMMARY',status:'completed'}]];
    const omq = await request('/api/edge/seo-meta', {}, {path:'/omq/o'});
    expect(omq.body.robots).toBe('noindex, follow'); expect(JSON.stringify(omq.body)).not.toContain('HIDDEN');
    f.rows = [[{...hidden, englishSlug:'y', status:'published'}]];
    expect((await request('/api/edge/seo-meta', {}, {path:'/article/y'})).body.title).toContain('HIDDEN-TITLE');
  });
  it('links a service-date article to its service page in the crawler body and the SPA-shell fallback', async () => {
    const row = {id:'a1',title:'حساب المواطن يودع 3 مليارات ريال لمستفيدي دفعة سبتمبر',content:'<p>نص الخبر</p>',slug:'s1',englishSlug:'x1',status:'published',seo:{},publishedAt:'2026-09-10',updatedAt:'2026-09-10',categorySlug:'saudi',articleType:'news'};
    f.rows = [[row]];
    const bundle = await request('/api/articles/:slug/seo-bundle', {slug:'x1'});
    expect(bundle.status).toBe(200);
    expect(bundle.body.contentHtml).toBe('<p>نص الخبر</p>\n<p><a href="/services/citizen-account-date">موعد صرف حساب المواطن القادم</a> · <a href="/services/guide-citizen">دليل حساب المواطن وأسئلته</a> · <a href="/services/citizen-account-eligibility">أهلية حساب المواطن</a> · <a href="/services/citizen-account-objection">تقديم اعتراض</a> · <a href="/services/citizen-account-calculator">حاسبة الدعم</a></p>');
    f.rows = [[row]];
    const shell = await request('/api/edge/seo-meta', {}, {path:'/article/x1'});
    expect(shell.body.semanticHtml).toContain('<a href="/services/citizen-account-date">موعد صرف حساب المواطن القادم</a>');
    expect(shell.body.semanticHtml).toContain('<a href="/services/guide-citizen">دليل حساب المواطن وأسئلته</a>');
    expect((shell.body.semanticHtml.match(/href="\/services\/guide-citizen"/g) || []).length).toBe(1);
    f.rows = [[{...row, title:'الإسكان تكشف شروط ومعايير آلية استحقاق الدعم'}]];
    bumpSeoCacheGeneration('test-guide-only');
    const guideShell = await request('/api/edge/seo-meta', {}, {path:'/article/x1'});
    expect(guideShell.body.semanticHtml).toContain('<h2>دليل سبق</h2>');
    expect(guideShell.body.semanticHtml).toContain('<a href="/services/guide-housing">دليل الإسكان وأسئلته</a>');
    expect(guideShell.body.semanticHtml).not.toContain('<h2>مواعيدك</h2>');
    f.rows = [[{...row, articleType:'column'}]];
    const column = await request('/api/articles/:slug/seo-bundle', {slug:'x1'});
    expect(column.body.contentHtml).not.toContain('/services/');
  });
  it('answers an unknown top-level path with a real 404 and no canonical', async () => {
    const r = await request('/api/edge/seo-meta', {}, {path:'/this-page-does-not-exist-xyz123'});
    expect(r.body.status).toBe(404); expect(r.body.robots).toBe('noindex, follow');
    expect(r.body.canonical).toBe('');
    const known = await request('/api/edge/seo-meta', {}, {path:'/lite'});
    expect(known.body.status).toBeUndefined(); expect(known.body.image).toContain('/branding/sabq-og-image.png');
  });
  it('gives institutional pages their own title and crawlable text', async () => {
    const about = await request('/api/edge/seo-meta', {}, {path:'/about'});
    expect(about.body.title).toBe('من نحن — سبق'); expect(about.body.semanticHtml).toContain('<h1>');
    const policy = await request('/api/edge/seo-meta', {}, {path:'/ai-policy'});
    expect(policy.body.semanticHtml).toContain('تدريب نماذج الأساس');
    f.rows = [[{slug:'o1',englishSlug:'op1',title:'مقال رأي'}]];
    const opinion = await request('/api/edge/seo-meta', {}, {path:'/opinion'});
    expect(opinion.body.title).toBe('الرأي — سبق'); expect(opinion.body.semanticHtml).toContain('/article/op1');
    const contact = await request('/api/edge/seo-meta', {}, {path:'/contact'});
    expect(contact.body.title).toBe('اتصل بنا — سبق');
  });
  it('gives each join page its own share image, title and description', async () => {
    const pages: Array<[string, string, string]> = [
      ['/correspondent/register', '/og/correspondent-register.jpg', 'كن عين سبق في مدينتك'],
      ['/opinion-author/register', '/og/opinion-author-register.jpg', 'اكتب رأيك على منبر سبق'],
      ['/publisher/register', '/og/publisher-register.jpg', 'للجهات والأفراد'],
    ];
    for (const [path, image, title] of pages) {
      const r = await request('/api/edge/seo-meta', {}, {path});
      expect(r.body.status).toBeUndefined();
      expect(r.body.image).toBe(`https://sabq.org${image}`);
      expect(r.body.imageWidth).toBe(1200); expect(r.body.imageHeight).toBe(630);
      expect(r.body.title).toContain(title); expect(r.body.description).toBeTruthy();
      expect(r.body.canonical).toBe(`https://sabq.org${path}`);
      // The publisher page stays out of search (private /publisher area) but keeps its share card.
      expect(r.body.robots).toBe(path === '/publisher/register' ? 'noindex, follow' : 'index,follow');
    }
  });
  it('gives each leader page its official-photo share card', async () => {
    for (const slug of ['king-salman', 'crown-prince']) {
      const r = await request('/api/edge/seo-meta', {}, {path:`/leaders/${slug}`});
      expect(r.body.image).toBe(`https://sabq.org/og/leader-${slug}.jpg`);
      expect(r.body.imageWidth).toBe(1200); expect(r.body.imageHeight).toBe(630);
      expect(r.body.title).toContain('آل سعود'); expect(r.body.description).toContain('سعوديبيديا');
    }
  });
  it('renders reporter bio and recent articles for crawlers', async () => {
    f.rows = [[{slug:'yasr',userId:'u1',nameAr:'ياسر',titleAr:'مراسل',bioAr:'نبذة المراسل'}], [{slug:'a1',englishSlug:'x1',title:'خبر المراسل'}]];
    const r = await request('/api/edge/seo-meta', {}, {path:'/reporter/yasr'});
    expect(r.body.title).toBe('ياسر — سبق');
    expect(r.body.semanticHtml).toContain('نبذة المراسل'); expect(r.body.semanticHtml).toContain('/article/x1');
  });
  it('redirects bare legacy roots and old AMP URLs to their canonical page', async () => {
    f.rows = [[{englishSlug:'CWtMvGT'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/saudia'})).body.redirect).toBe('/category/CWtMvGT');
    expect((await request('/api/edge/slug-redirect', {}, {path:'/collection/latest-news'})).body.redirect).toBe('/');
    expect((await request('/api/edge/slug-redirect', {}, {path:'/amp/article/x1'})).body.redirect).toBe('/article/x1');
    f.rows = [[{englishSlug:'x2', slug:'s2'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/amp/story/news/k27fxz'})).body.redirect).toBe('/article/x2');
    expect((await request('/api/edge/slug-redirect', {}, {path:'/amp/amp/article/x1'})).body.redirect).toBeNull();
  });
  it('passes the request host to exact archive redirects', async () => {
    f.knownPath.mockReturnValue(true);
    f.known.mockImplementation(async (_path: string, host: string) => host === 'sabq.org' ? '/article/_VitNn4' : null);
    const canonical = await request('/api/edge/slug-redirect', {}, {path:'/archive-title', host:'sabq.org'});
    expect(canonical.body.redirect).toBe('/article/_VitNn4');
    expect(canonical.body.noStore).toBe(true);
    expect(canonical.headers['Cache-Control']).toBe('no-store');
    expect(canonical.headers['CDN-Cache-Control']).toBe('no-store');
    expect((await request('/api/edge/slug-redirect', {}, {path:'/archive-title', host:'preview.sabq.org'})).body.redirect).toBeNull();
    expect(f.known).toHaveBeenCalledWith('/archive-title', 'sabq.org');
    expect(f.known).toHaveBeenCalledWith('/archive-title', 'preview.sabq.org');
  });
  it('does not retain a confirmed archive redirect after its target is withdrawn', async () => {
    f.knownPath.mockReturnValue(true);
    f.known.mockResolvedValueOnce('/article/_VitNn4').mockResolvedValueOnce(null);
    const first = await request('/api/edge/slug-redirect', {}, {path:'/archive-title-withdrawn', host:'sabq.org'});
    const second = await request('/api/edge/slug-redirect', {}, {path:'/archive-title-withdrawn', host:'sabq.org'});
    expect(first.body).toEqual({ redirect: '/article/_VitNn4', gone: false, noStore: true });
    expect(second.body).toEqual({ redirect: null, gone: false, noStore: true });
    expect(f.known).toHaveBeenCalledTimes(2);
  });
  it('sends old /en/article links of Arabic articles to the translation or the Arabic article', async () => {
    f.rows = [[], [{id:'a1', englishSlug:'1ehZR8x', slug:'s1'}], []];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/en/article/1ehZR8x'})).body.redirect).toBe('/article/1ehZR8x');
    f.rows = [[], [{id:'a2', englishSlug:'tgZusyi', slug:'s2'}], [{slug:'en-s', englishSlug:'enX'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/en/article/tgZusyi'})).body.redirect).toBe('/en/article/enX');
    f.rows = [[{id:'e1'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/en/article/realEn'})).body.redirect).toBeNull();
    f.rows = [[], []];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/ur/article/missing'})).body.redirect).toBeNull();
  });
  it('redirects non-Arabic duplicate slugs to canonical englishSlug across articles, localized articles, and categories', async () => {
    f.rows = [[{id:'e2', englishSlug:'HfVI3WU', status:'published'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/en/article/air-defense-ras-tanura'})).body.redirect).toBe('/en/article/HfVI3WU');
    f.rows = [[{id:'e2', englishSlug:'HfVI3WU', status:'published'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/en/article/HfVI3WU'})).body.redirect).toBeNull();
    f.rows = [[{id:'e3', englishSlug:'HfVI3WU', status:'archived'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/en/article/archived-slug'})).body.redirect).toBeNull();
    f.rows = [[{englishSlug:'mzza5x9', status:'published'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/article/saudi-tariff-2027'})).body.redirect).toBe('/article/mzza5x9');
    f.rows = [[{englishSlug:'mzza5x9', status:'published'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/article/mzza5x9'})).body.redirect).toBeNull();
    f.rows = [[{englishSlug:'local'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/category/saudi'})).body.redirect).toBe('/category/local');
    f.rows = [[{englishSlug:'local'}]];
    expect((await request('/api/edge/slug-redirect', {}, {path:'/category/local'})).body.redirect).toBeNull();
  });
  it('returns real 404 meta for missing dynamic entities while keeping /omq/stats at 200', async () => {
    f.rows = [[]];
    const missing = await request('/api/edge/seo-meta', {}, {path:'/article/does-not-exist-xyz'});
    expect(missing.body.status).toBe(404);
    expect(missing.body.robots).toBe('noindex, follow');
    expect(missing.body.canonical).toBe('');
    const stats = await request('/api/edge/seo-meta', {}, {path:'/omq/stats'});
    expect(stats.body.status).toBeUndefined();
    expect(stats.body.robots).toBe('index,follow');
  });
  it('exposes /mawaeed and all five /services/* links in homepage semanticHtml', async () => {
    f.rows = [[], [], []];
    const home = await request('/api/edge/seo-meta', {}, {path:'/'});
    expect(home.body.semanticHtml).toContain('href="/mawaeed"');
    expect(home.body.semanticHtml).toContain('href="/services/guide"');
    expect(home.body.semanticHtml).toContain('href="/services/school-calendar-date"');
    expect(home.body.semanticHtml).toContain('href="/services/citizen-account-date"');
    expect(home.body.semanticHtml).toContain('href="/services/government-salaries-date"');
    expect(home.body.semanticHtml).toContain('href="/services/social-security-date"');
    expect(home.body.semanticHtml).toContain('href="/services/pensions-date"');
    expect(home.body.semanticHtml).toContain('href="/sports"');
    expect(home.body.semanticHtml).toContain('href="/roshn"');
  });
  it('gives /sports and /roshn search-focused titles, descriptions, and crawlable hub links', async () => {
    const sports = await request('/api/edge/seo-meta', {}, {path:'/sports'});
    expect(sports.body.title).toContain('مباريات اليوم');
    expect(sports.body.title).toContain('دوري روشن');
    expect(sports.body.semanticHtml).toContain('href="/roshn"');
    expect(sports.body.semanticHtml).toContain('href="/sports/matches"');
    const roshn = await request('/api/edge/seo-meta', {}, {path:'/roshn'});
    expect(roshn.body.title).toContain('دوري روشن السعودي');
    expect(roshn.body.title).toContain('جدول المباريات');
    expect(roshn.body.description).toContain('الدوري السعودي');
    expect(roshn.body.semanticHtml).toContain('href="/sports"');
    expect(roshn.body.semanticHtml).toContain('href="/sports/matches"');
  });
  it('recomputes seo-meta under the new generation when content is published mid-request', async () => {
    const before = {name:'قبل التعديل',bio:'نبذة قديمة'};
    const after = {name:'بعد التعديل',bio:'نبذة جديدة'};
    let calls = 0;
    f.author.mockImplementation(async () => {
      calls += 1;
      // An editor publishes while the first computation is still in flight.
      if (calls === 1) bumpSeoCacheGeneration('test-mid-request');
      const author = calls === 1 ? before : after;
      return { author, stats:{articleCount:5}, recentArticles:[{title:'خبر',slug:'a'}], pagination:{hasMore:false} };
    });
    const r = await request('/api/edge/seo-meta', {}, {path:'/author/race-one'});
    expect(r.status).toBe(200);
    expect(calls).toBe(2);
    expect(r.body.semanticHtml).toContain('نبذة جديدة');
    expect(JSON.stringify(r.body)).not.toContain('نبذة قديمة');
  });
  it('answers 503 with Retry-After only when every recompute is invalidated', async () => {
    let calls = 0;
    f.author.mockImplementation(async () => {
      calls += 1;
      bumpSeoCacheGeneration('test-publish-storm');
      return { author:{name:'كاتب',bio:'نبذة'}, stats:{articleCount:5}, recentArticles:[{title:'خبر',slug:'a'}], pagination:{hasMore:false} };
    });
    const r = await request('/api/edge/seo-meta', {}, {path:'/author/race-storm'});
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ error: 'content_changed_retry' });
    expect(r.headers['Retry-After']).toBe('1');
    expect(r.headers['Cache-Control']).toBe('no-store');
    expect(calls).toBe(3);
  });
});

describe('English and Urdu discovery', () => {
  const section = {id:'c', name:'World', slug:'world'};
  const stories = Array.from({length:41},(_,i)=>({
    id:String(i), slug:'legacy-'+i, englishSlug:'story-'+i, title:'News <'+i+'>', publishedAt:'2026-09-01',
  }));
  it.each(['en','ur'])('shares the %s page boundary across metadata and rendered lists', async lang => {
    const path = '/' + lang + '/category/world';
    f.rows = [[section], stories, [section], stories];
    const r = await request('/api/edge/edition-bundle', {}, {lang, category:'world', page:'2'});
    expect(r.status).toBe(200);
    expect(f.offsets).toEqual([40]);
    expect(f.limits).toEqual([1,41]);
    expect(r.body.articles).toHaveLength(40);
    expect(r.body.pagination).toMatchObject({previousHref:path, nextHref:path+'?page=3'});
    expect(r.body.canonical).toBe('https://sabq.org'+path+'?page=2');
    const meta = (await request('/api/edge/seo-meta', {}, {path:path+'?page=2&utm_medium=qa'})).body;
    expect(meta.canonical).toBe(r.body.canonical);
    expect(meta.semanticHtml).toContain(path+'?page=3');
    expect(meta.semanticHtml).toContain('/'+lang+'/article/story-39');
    expect(meta.semanticHtml).not.toContain('story-40');
    expect(meta.semanticHtml).toContain('News &lt;0&gt;');
  });
  it('distinguishes empty sections from out-of-range pages', async () => {
    f.rows = [[section], [], [section], []];
    const r = await request('/api/edge/seo-meta', {}, {path:'/ur/category/world'});
    expect(r.body.robots).toContain('noindex');
    const missing = await request('/api/edge/edition-bundle', {}, {lang:'ur',category:'world',page:'2'});
    expect(missing.status).toBe(404);
    expect(missing.headers['Cache-Control']).toBe('no-store');
  });
  it('rejects invalid edition requests before a database lookup', async () => {
    for (const query of [{lang:'ar'}, {lang:'en',page:'2'}, {lang:'ur',category:'../x'}, {lang:'ur',category:'x',page:''}]) {
      expect((await request('/api/edge/edition-bundle',{},query)).status).toBe(400);
    }
    expect(f.limits).toEqual([]);
  });
  it('links the active Urdu section and falls back to other Urdu news if it has no siblings', async () => {
    f.rows = [[{id:'a',slug:'current',status:'published',title:'خبر',content:'<p>خبر</p>',publishedAt:'2026-09-01',
      categoryName:'دنیا',categorySlug:'world',categoryId:'w'}], [], [stories[0]]];
    const r = await request('/api/articles/:slug/seo-bundle',{slug:'current'},{lang:'ur'});
    expect(r.body.categoryHref).toBe('/ur/category/world');
    expect(r.body.categoryLatest).toMatchObject([{href:'/ur/article/story-0'}]);
    expect(f.limits.slice(-2)).toEqual([8,8]);
  });
  it('only redirects legacy topics to the exact populated keyword', async () => {
    f.rows = [[{id:'t',nameAr:'خبر'}], [{id:'thin',nameAr:'رقيق'}]];
    f.exec = [[{n:3}], [{n:1}]];
    f.byKeyword.mockResolvedValue({ articles: [stories[0]], muqtarabTopics: [] });
    const r = await request('/api/edge/slug-redirect',{}, {path:'/topic/populated'});
    expect(r.body).toMatchObject({redirect:'/keyword/populated', noStore:true});
    for (const path of ['/topic/thin','/topic/missing','/topic/a%2Fb']) {
      expect((await request('/api/edge/slug-redirect',{}, {path})).body.redirect).toBeNull();
    }
  });
  it('counts a tag stories from article keywords too, so a curated tag without article_tags rows is indexable', async () => {
    f.rows = [[{id:'t',nameAr:'إيران',nameEn:'Iran'}]];
    f.exec = [[{n:12}]];
    f.byKeyword.mockResolvedValue({ articles: [stories[0]], muqtarabTopics: [] });
    const r = await request('/api/edge/seo-meta',{}, {path:'/keyword/%D8%A5%D9%8A%D8%B1%D8%A7%D9%86'});
    expect(r.body.robots).toBe('index,follow');
    expect(f.byKeyword).toHaveBeenCalledWith('إيران');
    f.rows = [[]];
    const missing = await request('/api/edge/seo-meta',{}, {path:'/keyword/free-word'});
    expect(missing.body.robots).toBe('noindex, follow');
  });
});

describe('commercial landing pages and home discovery', () => {
  it('distinguishes the public landing from the application form and preserves all actions', async () => {
    const { body } = await request('/api/edge/seo-meta', {}, { path: '/publishers' });
    expect(body.canonical).toBe('https://sabq.org/publishers');
    expect(body.robots).not.toContain('noindex');
    expect(body.jsonLd).toMatchObject({ '@type': 'Service', name: 'ناشرو سبق' });
    for (const text of ['باقة برصيد أخبار', 'باقة مفتوحة لمدة محددة', '/publisher/register', '/contact?service=publishers', '/advertise']) {
      expect(body.semanticHtml).toContain(text);
    }
    for (const path of ['/about', '/contact']) {
      const result = await request('/api/edge/seo-meta', {}, { path });
      expect(result.body.semanticHtml).toContain('href="/publishers"');
      expect(result.body.semanticHtml).toContain('href="/advertise"');
    }
  });

  it('never projects package names or prices to crawlers (prices are for signed-in advertisers only)', async () => {
    f.rows = [[{ nameAr: 'باقة سرية', priceHalalas: 12345, impressions: 2500, bonusImpressions: 100 }]];
    const { body } = await request('/api/edge/seo-meta', {}, { path: '/advertise' });
    expect(body.semanticHtml).not.toContain('باقة سرية');
    expect(body.semanticHtml).not.toContain('123.45');
    expect(body.semanticHtml).not.toMatch(/ريال|ر\.س/);
    expect(body.semanticHtml).toContain('/advertise/register');
  });

  it('returns the reciprocal language set and preloads the displayed infographic cover', async () => {
    f.rows = [[], [], [{ articleType: 'infographic', imageUrl: '/tall.png', infographicBannerUrl: '/wide.png' }]];
    const { body } = await request('/api/edge/seo-meta', {}, { path: '/' });
    expect(body.hreflang.map((link: {lang: string}) => link.lang)).toEqual(['ar', 'en', 'ur', 'x-default']);
    expect(body.heroPreload.href).toContain('wide.png');
    expect(body.semanticHtml).toContain('href="/ur"');
    expect(body.semanticHtml).toContain('href="/en"');
  });
});

it("keeps only real guides indexable in the standalone SPA fallback", async () => {
  const { GUIDE_ENTRIES } = await import("@shared/servicePages/guideEntries");
  const published = { ...GUIDE_ENTRIES[0], slug: "published-guide", title: "دليل منشور من سجل الإصدارات" };
  for (const id of ["guide", "guide-citizen", "etimad-salary-inquiry", published.slug, "unknown-page"]) {
    f.rows = [[{ entry: published }]];
    let html = "";
    const res = { setHeader: vi.fn(), end: (body: string) => { html = body; } };
    await seoInjectorMiddleware({ method: "GET", headers: {}, query: {}, path: "/services/" + id } as never,
      res as never, () => res.end('<html><head><title>سبق</title></head><body><div id="root"></div></body></html>'));
    if (id === "unknown-page") {
      expect(html).toContain('content="noindex, follow"');
    } else {
      expect(html).toContain('content="index, follow, max-image-preview:large"');
      expect(html).toContain(`href="https://sabq.org/services/${id}"`);
      if (id === published.slug) expect(html).toContain(published.title);
      if (id === "guide-citizen") {
        expect(html).toContain("الدفعة ناقصة أو صفر");
        expect(html).toContain("ما الفرق بين اعتراض الأهلية والشكوى المالية؟");
        expect(html).toContain('/article/citizen-latest');
      }
      expect(html).toContain("BreadcrumbList");
    }
  }
});
