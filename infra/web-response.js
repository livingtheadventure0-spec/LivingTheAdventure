// Runs in CloudFront just before a page goes to the visitor (see web-router.js).
function handler(event) {
  var response = event.response;
  if (event.request.uri === '/404.html') {
    response.statusCode = 404;
    response.statusDescription = 'Not Found';
  }
  if (event.request.uri === '/private.html') response.headers['x-robots-tag'] = { value: 'noindex' };
  return response;
}
