// Runs in CloudFront for admin.livingtheadventure.in. Every admin page is the same app.
function handler(event) {
  var request = event.request;
  // Always the visitor's real address; whatever they sent themselves is replaced.
  request.headers['x-viewer-ip'] = { value: event.viewer.ip };
  if (request.uri.indexOf('/api/') === 0) return request;
  if (!/\.[A-Za-z0-9]+$/.test(request.uri)) request.uri = '/index.html';
  return request;
}
