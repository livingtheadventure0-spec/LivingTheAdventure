// Runs in CloudFront for every page address of www.livingtheadventure.in, before the page
// is looked up. It replaces the "routes" list that Vercel used (Frontend/myapp/vercel.json).
// CloudFront allows 10 KB here, and only its own small version of JavaScript.
import cf from 'cloudfront';

var SITE = 'www.livingtheadventure.in';
var CRAWLER = /Googlebot|Google-InspectionTool|Storebot-Google|GoogleOther|bingbot|DuckDuckBot|YandexBot|Baiduspider|Applebot|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|WhatsApp|TelegramBot|Slackbot|Discordbot|Pinterest/;

// Old addresses -> where they live now. The first match wins, so the order matters.
var MOVED = [
  [/^\/park-development-design\/?$/, '/development'],
  [/^\/index\.html$/, '/'],
  [/^\/[^/]*kokan?kada[^/]*\.html$/, '/eventDetails/13'],
  [/^\/va[jz]i+r[^/]*\.html$/, '/eventDetails/26'],
  [/^\/lingana[^/]*\.html$/, '/eventDetails/16'],
  [/^\/(trekpreparations|trekkingtips|thingtocarry[ms])\.html$/, '/help'],
  [/^\/rulesandregulations\.html$/, '/terms-conditions'],
  [/^\/([Ss]wargarohini|[Gg]upt_khal|[Kk]ang|[Hh]anuman_tibba|[Bb]andarpunch)\.html$/, '/peak-expedition'],
  [/^\/trips\/[^/]*devkund[^/]*\/?$/, '/eventDetails/22'],
  [/^\/trips\/[^/]*kalu-waterfall-trek[^/]*\/?$/, '/eventDetails/23'],
  [/^\/trips\/[^/]*gorakhgad[^/]*\/?$/, '/eventDetails/7'],
  [/^\/trips\/[^/]*bhairavgad[^/]*\/?$/, '/eventDetails/8'],
  [/^\/trips\/[^/]*lingya-ghat-waterfall[^/]*\/?$/, '/eventDetails/9'],
  [/^\/trips\/[^/]*nanemachi[^/]*\/?$/, '/eventDetails/24'],
  [/^\/trips\/[^/]*ratangad[^/]*\/?$/, '/eventDetails/19'],
  [/^\/trips\/rajgad-fort[^/]*\/?$/, '/eventDetails/11'],
  [/^\/trips\/[^/]*kalsubai[^/]*\/?$/, '/eventDetails/17'],
  [/^\/trips\/[^/]*harishchandragad[^/]*\/?$/, '/eventDetails/18'],
  [/^\/trips\/[^/]*harihar[^/]*\/?$/, '/eventDetails/20'],
  [/^\/trips\/[^/]*vasota[^/]*\/?$/, '/eventDetails/21'],
  [/^\/trips\/[^/]*jivdhan[^/]*\/?$/, '/eventDetails/25'],
  [/^\/trips\/[^/]*kalavantin[^/]*\/?$/, '/eventDetails/28'],
  [/^\/trips\/[^/]*korigad[^/]*\/?$/, '/eventDetails/31'],
  [/^\/trips\/[^/]*(rappelling|climbing|valley-crossing)[^/]*\/?$/, '/adventure-activity'],
  [/^\/trips\/[^/]*(trek|fort|jungle|summit|fireflies|torna|kamalgad|pavankhind)[^/]*\/?$/, '/treks'],
  [/^\/trips\/(pawna[^/]*|punebhimashanka|bhandardara-stargazing)\/?$/, '/trips'],
  [/^\/blog\/trek-packing-checklist\/?$/, '/help'],
  [/^\/blog(\/.*)?$/, '/treks'],
  [/^\/contact\/?$/, '/contact-us'],
  [/^\/gallery(\.html|\/)?$/, '/about'],
  [/^\/adventureevents[^/]*\.html$/, '/adventure-activity'],
  [/^\/policies\/?$/, '/terms-conditions'],
  [/^\/(trip|trek|adventure|peek|special_event|best_of_the_year)\/launched(?: |%20)now(?:!|%21)$/, '/$1/launched'],
];

// Search engines and link previews (WhatsApp, Facebook...) get a page with its text already in it.
var FOR_CRAWLERS = [
  [/^\/$/, '/seo/page/home'],
  [/^\/(treks|trips|adventure-activity|peak-expedition|events|about|contact-us|help)\/?$/, '/seo/page/$1'],
  [/^\/trek(\/[a-z]+)?\/?$/, '/seo/page/treks'],
  [/^\/trip(\/[a-z]+)?\/?$/, '/seo/page/trips'],
  [/^\/adventure(\/[a-z]+)?\/?$/, '/seo/page/adventure-activity'],
  [/^\/pe[ea]k(\/[a-z]+)?\/?$/, '/seo/page/peak-expedition'],
  [/^\/explore\/([a-z0-9-]+)(\/[a-z]+)?\/?$/, '/seo/tab/$1'], // tabs added in the admin, e.g. Camping
  [/^\/development\/?$/, '/services/page'],
  [/^\/development\/([a-z0-9-]+)\/?$/, '/services/page/$1'],
  [/^\/eventDetails\/(\d+)\/?$/, '/events/page/$1'],
];

// Addresses the website really has. Anything else shows the site's own "not found" page.
var PAGES = [
  /^\/(treks|trips|adventure-activity|peak-expedition|development|auth|signup|events|event|profile|partner|about|contact-us|privacy-policy|terms-conditions|refund-policy|help)?\/?$/,
  /^\/(development|eventDetails|rate)\/[^/]+\/?$/,
  /^\/explore\/[a-z0-9-]+(\/(all|upcoming|launched|completed|inprogress|launch))?\/?$/,
  /^\/(adventure|trip|trek|peak|peek|special_event|best_of_the_year)(\/(upcoming|launched|completed|inprogress|launch))?\/?$/,
];
var PRIVATE = /^\/(auth|signup|profile|partner|rate)(\/.*)?$/;

function query(qs) {
  var parts = [];
  for (var key in qs) {
    var all = qs[key].multiValue || [qs[key]];
    for (var i = 0; i < all.length; i++) parts.push(all[i].value === '' ? key : key + '=' + all[i].value);
  }
  return parts.length ? '?' + parts.join('&') : '';
}

function redirect(to) {
  return { statusCode: 308, statusDescription: 'Permanent Redirect', headers: { location: { value: to } } };
}

function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var host = request.headers.host ? request.headers.host.value : '';

  // Always the visitor's real address; whatever they sent themselves is replaced.
  request.headers['x-viewer-ip'] = { value: event.viewer.ip };

  if (host === 'livingtheadventure.in') return redirect('https://' + SITE + uri + query(request.querystring));
  if (uri.indexOf('/api/') === 0) return request;

  var i, match;
  for (i = 0; i < MOVED.length; i++) {
    match = uri.match(MOVED[i][0]);
    if (match) return redirect(MOVED[i][1].replace('$1', match[1]) + query(request.querystring));
  }

  if (uri === '/sitemap.xml') {
    request.uri = '/api/sitemap.xml';
    cf.selectRequestOriginById('api');
    return request;
  }

  var agent = request.headers['user-agent'] ? request.headers['user-agent'].value : '';
  if (CRAWLER.test(agent)) {
    for (i = 0; i < FOR_CRAWLERS.length; i++) {
      match = uri.match(FOR_CRAWLERS[i][0]);
      if (match) {
        request.uri = '/api' + FOR_CRAWLERS[i][1].replace('$1', match[1]);
        cf.selectRequestOriginById('api');
        return request;
      }
    }
  }

  for (i = 0; i < PAGES.length; i++) {
    if (PAGES[i].test(uri)) {
      // private.html and 404.html are copies of index.html; web-response.js marks them.
      request.uri = PRIVATE.test(uri) ? '/private.html' : '/index.html';
      return request;
    }
  }

  // Real files (photos, scripts, robots.txt, Google's check file) pass through.
  if (/\.[A-Za-z0-9]+$/.test(uri) && (!/\.html$/.test(uri) || /^\/google[0-9a-f]+\.html$/.test(uri))) return request;
  request.uri = '/404.html';
  return request;
}
